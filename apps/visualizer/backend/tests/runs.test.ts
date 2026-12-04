/**
 * Runs as Activity and the results page read them: a culling run over one folder,
 * its summary, each number as a catalog filter, Stop keeping what is done and
 * Resume finishing the rest with the same request. The model worker is faked as in
 * job-handlers-cull.test.ts; library.db, visualizer.db and the routes are real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LibraryFixture } from './helpers/library-fixture.js';
import {
  fakeModelRuntimeModule,
  fakeModelState,
  writeFakeAppModels,
  writeFakePhoto,
  type FakeModelScript,
} from './helpers/fake-app-models.js';
import { createJob, getJob, initJobsDb } from '../src/db/jobs/jobs.js';
import type { Db } from '../src/db/connection.js';
import { openLibraryDb } from '../src/db/connection.js';
import { recordCullUserAction } from '../src/db/library/cull-user-actions.js';
import { createPipelineSettingVersion, getCurrentPipelineSetting } from '../src/db/library/cull-pipeline.js';
import { JobRunner } from '../src/jobs/runner.js';
import { noteRunPhotos } from '../src/jobs/handlers/run-scope.js';
import { enqueueRedecideCullVerdicts } from '../src/jobs/handlers/redecide.js';
import { tick } from '../src/jobs/processor.js';
import { closeAppModels } from '../src/app-models/app-models.js';
import { createApp } from '../src/app.js';

const fakeModels = vi.hoisted(() => ({}) as import('./helpers/fake-app-models.js').FakeModelState);

vi.mock('../src/app-models/runtime.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/app-models/runtime.js')>();
  return fakeModelRuntimeModule(actual, fakeModels);
});

const PASS: FakeModelScript = { levels: [5, 5, 6, 6], p8: 0.5 };
const PROFILE_CUT: FakeModelScript = { levels: [5, 5, 2, 3], p8: 0.5 };

let fx: LibraryFixture;
let dir: string;
let jobsDbPath: string;
const app = createApp();

async function withJobsDb<T>(fn: (db: Db) => Promise<T> | T): Promise<T> {
  const db = initJobsDb(jobsDbPath);
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}

/** A photo in the `Street 4` folder, its vision-cache JPEG, and what the fake model answers for it. */
async function addPhoto(key: string, script: FakeModelScript): Promise<void> {
  const path = join(dir, 'vision', `${key}.jpg`);
  await writeFakePhoto(path, key);
  fx.addImage({ key, filepath: `/shoots/Street 4/${key}.NEF`, date_taken: '2024-01-01' }).addVisionCache(key, path);
  fakeModels.scripts.set(key, script);
}

const photosAsked = () => [...new Set(fakeModels.calls.map((c) => c.file.slice(1, -4)))];

interface RunBody {
  id: string;
  name: string | null;
  status: string;
  photo_run: boolean;
  decides: boolean;
  summary: { photos: number; checked: number | null; kept: number; set_aside: number; to_do: number | null } | null;
  follow_ups: { id: string; type: string; status: string }[];
}

const getRun = async (id: string) => (await (await app.request(`/api/runs/${id}`)).json()) as RunBody;
const listRuns = async (state: 'active' | 'past') =>
  (await (await app.request(`/api/runs/?state=${state}`)).json()) as { total: number; data: RunBody[] };
const gridKeys = async (query: string) => {
  const res = await app.request(`/api/images/catalog?${query}`);
  expect(res.status).toBe(200);
  const body = (await res.json()) as { total: number; images: { key: string }[] };
  return { total: body.total, keys: body.images.map((i) => i.key).sort() };
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-runs-'));
  jobsDbPath = join(dir, 'visualizer.db');
  const modelsDir = join(dir, 'models');
  fx = new LibraryFixture().cullingStagesOn().addForecastQuestions().activate();
  Object.assign(fakeModels, fakeModelState());
  process.env.DATABASE_PATH = jobsDbPath;
  writeFileSync(
    join(dir, 'config.yaml'),
    `vision_cache_dir: ${join(dir, 'vision')}\napp_models_dir: ${modelsDir}\n` +
      'culling_models:\n  culling_profile: {endpoint: this_app, model: culling-model}\n' +
      '  score_forecast: {endpoint: this_app, model: forecast-model}\n',
  );
  process.env.LT_CONFIG_YAML = join(dir, 'config.yaml');
  writeFakeAppModels(modelsDir);
});

afterEach(async () => {
  await closeAppModels();
  delete process.env.DATABASE_PATH;
  delete process.env.LT_CONFIG_YAML;
  fx.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

describe('a finished culling run', () => {
  it('is named after its folder, and each number of its summary lists exactly those photos', async () => {
    await addPhoto('a', PASS);
    await addPhoto('b', PROFILE_CUT);
    await addPhoto('c', PROFILE_CUT);
    await addPhoto('other', PASS);
    // b and c are one burst: the result still lists both.
    fx.addStack(['b', 'c']);

    const jobId = await withJobsDb(async (db) => {
      const id = createJob(db, 'batch_cull_photos_before_scoring', { image_keys: ['a', 'b', 'c'] });
      await tick(db, new JobRunner(db));
      return id;
    });

    const run = await getRun(jobId);
    expect(run).toMatchObject({
      name: 'Street 4',
      status: 'finished',
      photo_run: true,
      summary: { photos: 3, kept: 1, set_aside: 2, to_do: 0 },
    });
    expect((await listRuns('past')).data.map((r) => r.id)).toEqual([jobId]);
    expect((await listRuns('active')).total).toBe(0);

    expect(await gridKeys(`run=${jobId}&run_decision=set_aside`)).toEqual({ total: 2, keys: ['b', 'c'] });
    expect(await gridKeys(`run=${jobId}&run_decision=kept`)).toEqual({ total: 1, keys: ['a'] });
    expect(await gridKeys(`run=${jobId}`)).toEqual({ total: 3, keys: ['a', 'b', 'c'] });
    expect(await gridKeys(`run=${jobId}&run_decision=to_do`)).toEqual({ total: 0, keys: [] });
  });

  it("counts the photographer's own latest Keep or Set aside over culling's verdict", async () => {
    await addPhoto('a', PASS);
    await addPhoto('b', PROFILE_CUT);
    await addPhoto('c', PROFILE_CUT);

    const jobId = await withJobsDb(async (db) => {
      const id = createJob(db, 'batch_cull_photos_before_scoring', { image_keys: ['a', 'b', 'c'] });
      await tick(db, new JobRunner(db));
      return id;
    });

    const lib = openLibraryDb(fx.dbPath);
    recordCullUserAction(lib, 'a', 'set_aside_by_hand');
    recordCullUserAction(lib, 'b', 'set_aside_by_hand');
    recordCullUserAction(lib, 'b', 'sent_by_hand');
    lib.close();

    expect((await getRun(jobId)).summary).toEqual({ photos: 3, checked: 3, kept: 1, set_aside: 2, to_do: 0, kept_to_do: 0 });
    expect(await gridKeys(`run=${jobId}&run_decision=kept`)).toEqual({ total: 1, keys: ['b'] });
    expect(await gridKeys(`run=${jobId}&run_decision=set_aside`)).toEqual({ total: 2, keys: ['a', 'c'] });
  });

  it('is about every photo in its scope, and records that it checked only the ones not decided yet', async () => {
    await addPhoto('a', PASS);
    await addPhoto('b', PROFILE_CUT);
    await addPhoto('c', PASS);
    await withJobsDb(async (db) => {
      createJob(db, 'batch_cull_photos_before_scoring', { image_keys: ['a', 'b'] });
      await tick(db, new JobRunner(db));
    });
    fakeModels.calls.length = 0;

    const jobId = await withJobsDb(async (db) => {
      const id = createJob(db, 'batch_cull_photos_before_scoring', { whole_scope: true });
      await tick(db, new JobRunner(db));
      return id;
    });

    expect(photosAsked()).toEqual(['c']);
    expect((await getRun(jobId)).summary).toEqual({ photos: 3, checked: 1, kept: 2, set_aside: 1, to_do: 0, kept_to_do: 0 });
    expect(await gridKeys(`run=${jobId}`)).toEqual({ total: 3, keys: ['a', 'b', 'c'] });
  });

  it('refuses a filter on a run that does not exist, or a decision without a run', async () => {
    expect((await app.request('/api/images/catalog?run=nope')).status).toBe(404);
    expect((await app.request('/api/images/catalog?run_decision=kept')).status).toBe(400);
  });
});

describe('which runs decide their photos', () => {
  it('a describe run decides while culling stages are on; a describe-and-score run does not once they are off', async () => {
    const describeId = await withJobsDb((db) => createJob(db, 'batch_describe', { whole_scope: true }));
    expect((await getRun(describeId)).decides).toBe(true);

    const lib = openLibraryDb(fx.dbPath);
    const cfg = getCurrentPipelineSetting(lib).config;
    createPipelineSettingVersion(lib, {
      ...cfg,
      culling_profiles_enabled: false,
      score_forecast: { ...cfg.score_forecast, enabled: false },
    });
    lib.close();
    const analyzeId = await withJobsDb((db) => createJob(db, 'batch_analyze', { whole_scope: true }));
    expect((await getRun(analyzeId)).decides).toBe(false);
  });

  it('a describe run that chose its photos with culling stages off still does not decide once they are turned on', async () => {
    await addPhoto('a', PASS);
    const lib = openLibraryDb(fx.dbPath);
    const on = getCurrentPipelineSetting(lib).config;
    createPipelineSettingVersion(lib, {
      ...on,
      culling_profiles_enabled: false,
      score_forecast: { ...on.score_forecast, enabled: false },
    });
    const describeId = await withJobsDb((db) => {
      const id = createJob(db, 'batch_describe', { whole_scope: true });
      noteRunPhotos(new JobRunner(db), id, lib, ['a']);
      db.prepare("UPDATE jobs SET status = 'completed' WHERE id = ?").run(id);
      return id;
    });
    createPipelineSettingVersion(lib, on);
    lib.close();

    expect((await getRun(describeId)).decides).toBe(false);
  });

  it('a re-decide from Review and start is about the photos in its scope, with what it kept and set aside', async () => {
    await addPhoto('a', PASS);
    await addPhoto('b', PROFILE_CUT);
    await addPhoto('c', PASS);
    await withJobsDb(async (db) => {
      createJob(db, 'batch_cull_photos_before_scoring', { image_keys: ['a', 'b', 'c'] });
      await tick(db, new JobRunner(db));
    });

    const jobId = await withJobsDb(async (db) => {
      const id = createJob(db, 'batch_redecide_cull_verdicts_from_stored_answers', { whole_scope: true });
      await tick(db, new JobRunner(db));
      return id;
    });

    expect(await getRun(jobId)).toMatchObject({
      status: 'finished',
      photo_run: true,
      decides: true,
      summary: { photos: 3, checked: 3, kept: 2, set_aside: 1, to_do: 0 },
    });
    expect(await gridKeys(`run=${jobId}&run_decision=set_aside`)).toEqual({ total: 1, keys: ['b'] });
  });

  it('a re-decide Fixer queues on its own is named after every decided photo, not their folder', async () => {
    await addPhoto('a', PASS);
    await addPhoto('b', PROFILE_CUT);
    await withJobsDb(async (db) => {
      createJob(db, 'batch_cull_photos_before_scoring', { image_keys: ['a', 'b'] });
      await tick(db, new JobRunner(db));
    });

    const jobId = await withJobsDb(async (db) => {
      const id = enqueueRedecideCullVerdicts(db, 'culling turned on')!;
      await tick(db, new JobRunner(db));
      return id;
    });

    expect(await getRun(jobId)).toMatchObject({ name: 'Every decided photo', summary: { photos: 2 } });
    const listed = (await listRuns('past')).data.find((r) => r.id === jobId);
    expect(listed).toMatchObject({ name: 'Every decided photo', summary: { photos: 2, to_do: 0 } });
  });
});

describe('Stop and Resume', () => {
  it('a stopped run keeps what is done and says how many are still to do; Resume finishes them with the same request', async () => {
    await addPhoto('a', PASS);
    await addPhoto('b', PROFILE_CUT);
    await addPhoto('c', PASS);

    const jobId = await withJobsDb(async (db) => {
      const runner = new JobRunner(db);
      const id = createJob(db, 'batch_cull_photos_before_scoring', { image_keys: ['a', 'b', 'c'] });
      fakeModels.cancelAfter = () => runner.signalCancel(id);
      await tick(db, runner);
      return id;
    });
    const firstAsked = photosAsked();
    expect(firstAsked).toHaveLength(1);

    const stopped = await getRun(jobId);
    expect(stopped.status).toBe('stopped');
    expect(stopped.summary).toMatchObject({ photos: 3, to_do: 2 });
    expect(stopped.summary!.kept + stopped.summary!.set_aside).toBe(1);
    expect((await gridKeys(`run=${jobId}&run_decision=to_do`)).total).toBe(2);

    const resumed = await app.request(`/api/jobs/${jobId}/retry`, { method: 'POST' });
    expect(resumed.status).toBe(200);
    Object.assign(fakeModels, { cancelAfter: null, calls: [] });
    await withJobsDb((db) => tick(db, new JobRunner(db)));

    expect(photosAsked()).toHaveLength(2);
    expect(photosAsked()).not.toContain(firstAsked[0]);
    const job = await withJobsDb((db) => getJob(db, jobId)!);
    expect(job.metadata['image_keys']).toEqual(['a', 'b', 'c']);
    expect(await getRun(jobId)).toMatchObject({
      status: 'finished',
      summary: { photos: 3, kept: 2, set_aside: 1, to_do: 0 },
    });
  });
});

describe('a culling run whose model fails at the start', () => {
  it('stops naming the stage and the layer that failed, and Retry clears it', async () => {
    rmSync(join(dir, 'models'), { recursive: true, force: true });
    await addPhoto('a', PASS);
    const id = await withJobsDb((db) => createJob(db, 'batch_cull_photos_before_scoring', {}));
    await withJobsDb((db) => tick(db, new JobRunner(db)));

    const run = (await getRun(id)) as RunBody & { problem: { layer: string; stage: string; message: string } | null };
    expect(run.status).toBe('failed');
    expect(run.problem).toMatchObject({ layer: 'model', stage: 'culling_profile' });
    expect(run.problem!.message).toBe("Culling profile: Fixer doesn't offer culling-model.");

    expect((await app.request(`/api/jobs/${id}/retry`, { method: 'POST' })).status).toBe(200);
    expect(((await getRun(id)) as RunBody & { problem: unknown }).problem).toBeNull();
  });
});

describe('the runs list', () => {
  it('lists a follow-up under the run that queued it, not as a run of its own', async () => {
    const { parent, child, sync } = await withJobsDb((db) => ({
      parent: createJob(db, 'batch_redecide_cull_verdicts_from_stored_answers', {}),
      child: createJob(db, 'lr_writeback', {}),
      sync: createJob(db, 'catalog_sync', {}),
    }));
    await withJobsDb((db) =>
      db.prepare('UPDATE jobs SET metadata = ? WHERE id = ?').run(JSON.stringify({ part_of_run: parent }), child),
    );

    const active = await listRuns('active');
    expect(active.data.map((r) => r.id).sort()).toEqual([parent, sync].sort());
    const listed = active.data.find((r) => r.id === parent)!;
    expect(listed.follow_ups).toEqual([{ id: child, type: 'lr_writeback', status: 'queued' }]);
    expect(active.data.find((r) => r.id === sync)).toMatchObject({ status: 'queued', photo_run: false, summary: null });
  });

  it('leaves out a sync Fixer started on its own, running or finished', async () => {
    const { manual, automatic, finishedAutomatic } = await withJobsDb((db) => {
      const ids = {
        manual: createJob(db, 'catalog_sync', {}),
        automatic: createJob(db, 'catalog_sync', { automatic: true }),
        finishedAutomatic: createJob(db, 'catalog_sync', { automatic: true }),
      };
      db.prepare("UPDATE jobs SET status = 'completed' WHERE id = ?").run(ids.finishedAutomatic);
      return ids;
    });

    const active = await listRuns('active');
    expect(active.data.map((r) => r.id)).toEqual([manual]);
    expect(active.total).toBe(1);
    const past = await listRuns('past');
    expect(past.data.map((r) => r.id)).not.toContain(finishedAutomatic);
    expect((await app.request(`/api/runs/${automatic}`)).status).toBe(200);
  });

  it('answers 404 for an unknown run', async () => {
    expect((await app.request('/api/runs/nope')).status).toBe(404);
  });
});
