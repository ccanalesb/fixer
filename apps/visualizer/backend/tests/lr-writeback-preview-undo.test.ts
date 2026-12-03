/**
 * Lightroom marks only after a preview: a finished run writes nothing, its preview
 * says what would change and who is protected, the confirmed write is recorded
 * under the run, and undoing the run puts back the earlier marks except where the
 * photographer changed them since. Real library.db, visualizer.db, `.lrcat` and routes.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stringify as stringifyYaml } from 'yaml';
import { createApp } from '../src/app.js';
import { openLibraryDb, type Db } from '../src/db/connection.js';
import { patchLrWritebackSettings } from '../src/db/library/lr-writeback-settings.js';
import { upsertCullVerdict } from '../src/db/library/cull-verdicts.js';
import { recordCullUserAction } from '../src/db/library/cull-user-actions.js';
import { getCurrentPipelineSetting } from '../src/db/library/cull-pipeline.js';
import { seedCullingDefaults } from '../src/db/library/cull-profiles.js';
import { upsertStageAnswer } from '../src/db/library/cull-stages.js';
import { syncCurrentStages } from '../src/cull/stages.js';
import { createJob, getActiveJobs, initJobsDb } from '../src/db/jobs/jobs.js';
import { LR_WRITEBACK_JOB_TYPE } from '../src/jobs/handlers/lr-writeback.js';
import { BATCH_REDECIDE_JOB_TYPE } from '../src/jobs/handlers/redecide.js';
import { JobRunner } from '../src/jobs/runner.js';
import { tick } from '../src/jobs/processor.js';
import {
  AUTO_REJECT_KEYWORD,
  AUTO_STARS_KEYWORD,
  connectCatalog,
  imageHasKeywordByKey,
} from '../src/lightroom/writer.js';
import { LibraryFixture } from './helpers/library-fixture.js';
import { makeFakeCatalog } from './helpers/fake-catalog.js';

const app = createApp();
const MODEL_IDS = { culling_profile: 'test-culling-model', score_forecast: 'test-forecast-model' };
const STAR_DIMS = ['immediate-impact', 'visual-structure', 'point-of-tension', 'connotation'] as const;

const FILTERED = '2024-06-01_filtered';
const FLAGGED_BY_YOU = '2024-06-01_flagged';
const SET_ASIDE_BY_YOU = '2024-06-01_aside';
const STRONG = '2024-06-01_strong';

let fx: LibraryFixture;
let dir: string;
let lrcatPath: string;
let jobsDbPath: string;
let runId: string;

function oneHot(levelSet: '7' | '10', dim: string, index: number): Record<string, number[]> {
  const v = Array<number>(levelSet === '7' ? 7 : 10).fill(0);
  v[index] = 1;
  return { [`${levelSet}|${dim}`]: v };
}

/** Stage answers that make one dimension strong: one star. */
function seedOneStrongDimension(db: Db, imageKey: string): void {
  const pipe = getCurrentPipelineSetting(db);
  const stages = syncCurrentStages(db, MODEL_IDS);
  for (const [stageKey, set, strong] of [
    ['culling_profile:default:7', '7', 5],
    ['culling_profile:default:10', '10', 7],
  ] as const) {
    const stage = stages.find((s) => s.stageKey === stageKey)!;
    const answers: Record<string, number[]> = {};
    STAR_DIMS.forEach((dim, i) => Object.assign(answers, oneHot(set, dim, i === 0 ? strong : 0)));
    upsertStageAnswer(db, {
      imageKey,
      stageVersionId: stage.versionId,
      answers,
      verdict: 'passed',
      decision: {},
      pipelineSettingVersion: pipe.version,
      source: 'job',
      runId: 1,
    });
  }
}

function verdict(db: Db, imageKey: string, filtered: boolean): void {
  upsertCullVerdict(db, {
    imageKey,
    verdict: filtered ? 'filtered' : 'passed',
    filteredBy: filtered ? 'culling_profile' : null,
    filteredByStageKey: filtered ? 'culling_profile:default:7' : null,
    cullingProfileVerdict: filtered ? 'filtered' : null,
    sentByHand: false,
    pendingStages: [],
    pendingReason: '',
    scoreForecastOff: false,
    scoreForecastP8: null,
    pipelineSettingVersion: getCurrentPipelineSetting(db).version,
    stageVersionIds: [],
    runId: null,
  });
}

function live(baseName: string): { pick: number; rating: number | null } {
  const cat = connectCatalog(lrcatPath);
  const row = cat
    .prepare(
      `SELECT ai.pick, ai.rating FROM Adobe_images ai JOIN AgLibraryFile f ON f.id_local = ai.rootFile WHERE f.baseName = ?`,
    )
    .get(baseName) as { pick: number; rating: number | null };
  cat.close();
  return { pick: Number(row.pick), rating: row.rating === null ? null : Number(row.rating) };
}

function hasKeyword(imageKey: string, keyword: string): boolean {
  const cat = connectCatalog(lrcatPath);
  const has = imageHasKeywordByKey(cat, imageKey, keyword);
  cat.close();
  return has;
}

function editCatalog(sql: string): void {
  const cat = connectCatalog(lrcatPath);
  cat.exec(sql);
  cat.close();
}

const post = (path: string, body: unknown) =>
  app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

async function drainJobs(): Promise<void> {
  const jobsDb = initJobsDb(jobsDbPath);
  const runner = new JobRunner(jobsDb);
  for (let i = 0; i < 5; i += 1) await tick(jobsDb, runner);
  jobsDb.close();
}

const activeWrites = () => {
  const jobsDb = initJobsDb(jobsDbPath);
  const n = getActiveJobs(jobsDb).filter((j) => j.type === LR_WRITEBACK_JOB_TYPE).length;
  jobsDb.close();
  return n;
};

beforeEach(async () => {
  fx = new LibraryFixture()
    .addImage({ key: FILTERED, id: '1' })
    .addImage({ key: FLAGGED_BY_YOU, id: '2' })
    .addImage({ key: SET_ASIDE_BY_YOU, id: '3' })
    .addImage({ key: STRONG, id: '4' })
    .cullingStagesOn()
    .activate();
  dir = mkdtempSync(join(tmpdir(), 'lt-lrw-preview-'));
  lrcatPath = join(dir, 'Test.lrcat');
  jobsDbPath = join(dir, 'visualizer.db');
  process.env.LT_CONFIG_YAML = join(dir, 'config.yaml');
  process.env.DATABASE_PATH = jobsDbPath;
  writeFileSync(process.env.LT_CONFIG_YAML, stringifyYaml({ workers: 4, catalog_path: lrcatPath }));
  makeFakeCatalog(lrcatPath, [
    { id: 1, baseName: 'filtered', pick: 0, rating: null },
    { id: 2, baseName: 'flagged', pick: 1, rating: null },
    { id: 3, baseName: 'aside', pick: 0, rating: null },
    { id: 4, baseName: 'strong', pick: 0, rating: null },
  ]);
  const db = openLibraryDb(fx.dbPath);
  seedCullingDefaults(db);
  verdict(db, FILTERED, true);
  verdict(db, FLAGGED_BY_YOU, true);
  verdict(db, SET_ASIDE_BY_YOU, false);
  verdict(db, STRONG, false);
  recordCullUserAction(db, SET_ASIDE_BY_YOU, 'set_aside_by_hand');
  seedOneStrongDimension(db, STRONG);
  patchLrWritebackSettings(db, { write_stars: true, write_reject: true });
  db.close();

  // A re-decide that finished with write-back authorized (that its handler queues no
  // write is covered with the handlers); its verdicts are the ones seeded above.
  const jobsDb = initJobsDb(jobsDbPath);
  runId = createJob(jobsDb, BATCH_REDECIDE_JOB_TYPE, {});
  jobsDb.prepare("UPDATE jobs SET status = 'completed' WHERE id = ?").run(runId);
  jobsDb.close();
});

afterEach(() => {
  fx.cleanup();
  delete process.env.LT_CONFIG_YAML;
  delete process.env.DATABASE_PATH;
  rmSync(dir, { recursive: true, force: true });
});

describe('a finished run with write-back authorized', () => {
  it('writes nothing to Lightroom', async () => {
    expect(activeWrites()).toBe(0);
    expect(live('filtered')).toEqual({ pick: 0, rating: null });
    expect(live('strong')).toEqual({ pick: 0, rating: null });
    const writes = await (await app.request(`/api/cull/lightroom-writeback/runs/${runId}`)).json();
    expect(writes).toMatchObject({ wrote_photos: 0, current_photos: 0, writing: false });
  });

  it('previews how many photos get stars, how many get reject, and which are protected, writing nothing', async () => {
    const res = await post('/api/cull/lightroom-writeback/preview', { run_id: runId });
    expect(res.status).toBe(200);
    const preview = (await res.json()) as { sample: { image_key: string }[] };
    expect(preview).toMatchObject({
      catalog_kind: 'lightroom',
      kinds: ['stars', 'reject'],
      photos: 4,
      changed: 3,
      stars: 1,
      reject: 2,
      protected_count: 1,
      protected: [{ image_key: FLAGGED_BY_YOU, kind: 'reject' }],
      live_read_error: null,
    });
    expect(preview.sample.map((p: { image_key: string }) => p.image_key).sort()).toEqual(
      [FILTERED, SET_ASIDE_BY_YOU, STRONG].sort(),
    );

    expect(live('filtered')).toEqual({ pick: 0, rating: null });
    expect(live('aside')).toEqual({ pick: 0, rating: null });
    expect(live('strong')).toEqual({ pick: 0, rating: null });
    expect(fx.query('SELECT 1 FROM lr_writeback_state')).toHaveLength(0);
  });

  it('says so when Lightroom cannot be read, and counts nothing', async () => {
    writeFileSync(`${lrcatPath}-lock`, '');
    const preview = (await (await post('/api/cull/lightroom-writeback/preview', { run_id: runId })).json()) as {
      live_read_error: string | null;
    };
    expect(preview.live_read_error).toMatch(/\S/);
    expect(preview).toMatchObject({ changed: 0, stars: 0, reject: 0, protected_count: 0 });
  });

  it('writes after the confirm, under the run, and undoes the run except what was changed by hand since', async () => {
    expect((await post('/api/cull/lightroom-writeback/write', { run_id: runId })).status).toBe(200);
    await drainJobs();
    expect(live('filtered').pick).toBe(-1);
    expect(live('aside').pick).toBe(-1);
    expect(live('flagged').pick).toBe(1);
    expect(live('strong').rating).toBe(1);

    const writes = await (await app.request(`/api/cull/lightroom-writeback/runs/${runId}`)).json();
    expect(writes).toMatchObject({ wrote_photos: 3, current_photos: 3 });
    const detail = (await (await app.request(`/api/cull/lightroom-writeback/photos/${STRONG}`)).json()) as {
      written_by: unknown;
    };
    expect(detail.written_by).toEqual({
      stars: { id: runId, name: null, type: BATCH_REDECIDE_JOB_TYPE },
      reject: null,
    });

    // The photographer picks the set-aside photo in Lightroom after Fixer rejected it.
    editCatalog(
      `UPDATE Adobe_images SET pick = 1 WHERE rootFile = (SELECT id_local FROM AgLibraryFile WHERE baseName = 'aside')`,
    );

    const undoPreview = await (await app.request(`/api/cull/lightroom-writeback/runs/${runId}/undo-preview`)).json();
    expect(undoPreview).toMatchObject({ photos: 3, restored: 2, stars: 1, reject: 1, changed_since: 1, failed: 0 });
    expect(live('filtered').pick).toBe(-1);

    const undone = await (await post(`/api/cull/lightroom-writeback/runs/${runId}/undo`, {})).json();
    expect(undone).toMatchObject({ photos: 3, restored: 2, changed_since: 1 });
    expect(live('filtered')).toEqual({ pick: 0, rating: null });
    expect(live('strong')).toEqual({ pick: 0, rating: null });
    expect(live('aside').pick).toBe(1);

    const after = await (await app.request(`/api/cull/lightroom-writeback/runs/${runId}`)).json();
    expect(after).toMatchObject({ wrote_photos: 3, current_photos: 0 });
  });

  it('after undoing the run, writing again offers the photos it put back, and still not the one changed by hand', async () => {
    await post('/api/cull/lightroom-writeback/write', { run_id: runId });
    await drainJobs();
    editCatalog(
      `UPDATE Adobe_images SET pick = 1 WHERE rootFile = (SELECT id_local FROM AgLibraryFile WHERE baseName = 'aside')`,
    );
    await post(`/api/cull/lightroom-writeback/runs/${runId}/undo`, {});

    const again = (await (await post('/api/cull/lightroom-writeback/preview', { run_id: runId })).json()) as {
      sample: { image_key: string }[];
    };
    expect(again).toMatchObject({ changed: 2, stars: 1, reject: 1 });
    expect(again.sample.map((p) => p.image_key).sort()).toEqual([FILTERED, STRONG].sort());
  });

  it('never gives stars to a photo set aside by you, and names it among the rejects', async () => {
    const db = openLibraryDb(fx.dbPath);
    seedOneStrongDimension(db, SET_ASIDE_BY_YOU);
    db.close();
    const preview = await (await post('/api/cull/lightroom-writeback/preview', { run_id: runId })).json();
    expect(preview).toMatchObject({ stars: 1, reject: 2, reject_set_aside_by_you: 1 });
    await post('/api/cull/lightroom-writeback/write', { run_id: runId });
    await drainJobs();
    expect(live('aside')).toEqual({ pick: -1, rating: null });
  });

  it('leaves a photo you rated or flagged by hand alone, and the preview names your own mark', async () => {
    editCatalog(
      `UPDATE Adobe_images SET pick = -1 WHERE rootFile = (SELECT id_local FROM AgLibraryFile WHERE baseName = 'strong');
       UPDATE Adobe_images SET rating = 3 WHERE rootFile = (SELECT id_local FROM AgLibraryFile WHERE baseName = 'filtered');`,
    );
    const preview = (await (await post('/api/cull/lightroom-writeback/preview', { run_id: runId })).json()) as {
      protected: { image_key: string; kind: string }[];
    };
    expect(preview).toMatchObject({ changed: 1, stars: 0, reject: 1, protected_count: 3 });
    const own = Object.fromEntries(preview.protected.map((p) => [p.image_key, p.kind]));
    expect(own).toEqual({ [FILTERED]: 'stars', [FLAGGED_BY_YOU]: 'reject', [STRONG]: 'reject' });

    await post('/api/cull/lightroom-writeback/write', { run_id: runId });
    await drainJobs();
    expect(live('strong')).toEqual({ pick: -1, rating: null });
    expect(live('filtered')).toEqual({ pick: 0, rating: 3 });
    expect(live('aside')).toEqual({ pick: -1, rating: null });
    expect(hasKeyword(STRONG, AUTO_STARS_KEYWORD)).toBe(false);
    expect(hasKeyword(FILTERED, AUTO_REJECT_KEYWORD)).toBe(false);
  });

  it('does not take over stars you gave by hand, even the ones it would give', async () => {
    editCatalog(
      `UPDATE Adobe_images SET rating = 1 WHERE rootFile = (SELECT id_local FROM AgLibraryFile WHERE baseName = 'strong')`,
    );
    const preview = await (await post('/api/cull/lightroom-writeback/preview', { run_id: runId })).json();
    expect(preview).toMatchObject({ stars: 0 });
    await post('/api/cull/lightroom-writeback/write', { run_id: runId });
    await drainJobs();
    expect(live('strong')).toEqual({ pick: 0, rating: 1 });
    expect(hasKeyword(STRONG, AUTO_STARS_KEYWORD)).toBe(false);
    const writes = await (await app.request(`/api/cull/lightroom-writeback/runs/${runId}`)).json();
    expect(writes).toMatchObject({ wrote_photos: 2, current_photos: 2 });
  });

  it('undoing the run takes its keywords off the photos you changed since, and leaves your marks', async () => {
    await post('/api/cull/lightroom-writeback/write', { run_id: runId });
    await drainJobs();
    expect(hasKeyword(STRONG, AUTO_STARS_KEYWORD)).toBe(true);
    editCatalog(
      `UPDATE Adobe_images SET rating = 5 WHERE rootFile = (SELECT id_local FROM AgLibraryFile WHERE baseName = 'strong');
       UPDATE Adobe_images SET pick = 1 WHERE rootFile = (SELECT id_local FROM AgLibraryFile WHERE baseName = 'aside');`,
    );

    const undone = await (await post(`/api/cull/lightroom-writeback/runs/${runId}/undo`, {})).json();
    expect(undone).toMatchObject({ restored: 1, changed_since: 2 });
    expect(live('strong')).toEqual({ pick: 0, rating: 5 });
    expect(live('aside')).toEqual({ pick: 1, rating: null });
    expect(hasKeyword(STRONG, AUTO_STARS_KEYWORD)).toBe(false);
    expect(hasKeyword(SET_ASIDE_BY_YOU, AUTO_REJECT_KEYWORD)).toBe(false);
    const after = await (await app.request(`/api/cull/lightroom-writeback/runs/${runId}`)).json();
    expect(after).toMatchObject({ current_photos: 0 });
  });

  it('writes only the kinds asked for, on the photos asked for', async () => {
    const scope = { image_keys: [FILTERED, STRONG], kinds: ['reject'] };
    const preview = await (await post('/api/cull/lightroom-writeback/preview', scope)).json();
    expect(preview).toMatchObject({ kinds: ['reject'], photos: 2, reject: 1, stars: 0 });
    await post('/api/cull/lightroom-writeback/write', scope);
    await drainJobs();
    expect(live('filtered').pick).toBe(-1);
    expect(live('strong').rating).toBe(null);
    expect(live('aside').pick).toBe(0);
  });
});
