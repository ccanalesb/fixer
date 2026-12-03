/**
 * Several culling profiles: Criteria combines the active ones in words ("any" or "all") with the effect
 * of switching known before saving, and a run can choose its own profiles, which it is decided under and
 * named by, while Criteria's default set stays as it was.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LibraryFixture } from './helpers/library-fixture.js';
import { fakeModelRuntimeModule, fakeModelState, THIS_APP_MODELS_YAML, writeFakeAppModels, writeFakePhoto } from './helpers/fake-app-models.js';
import { closeAppModels } from '../src/app-models/app-models.js';
import { createJob, getJob, initJobsDb } from '../src/db/jobs/jobs.js';
import { openLibraryDb, type Db } from '../src/db/connection.js';
import { JobRunner } from '../src/jobs/runner.js';
import { tick } from '../src/jobs/processor.js';
import { getCurrentPipelineSetting } from '../src/db/library/cull-pipeline.js';
import { duplicateCullProfile } from '../src/db/library/cull-profiles-mutations.js';
import { readCriterionContent } from '../src/db/library/criterion-versions.js';
import type { ProfileContent } from '../src/criteria/content.js';
import { criteriaEffect } from '../src/criteria/effect.js';
import { criteriaMadeUnder, latestCheckedScope } from '../src/criteria/made-under.js';
import { criteriaOverview } from '../src/criteria/overview.js';
import { applyCriteriaDraft, type CriteriaDraft, type CullingSetup } from '../src/criteria/save.js';
import { planWorkRequest } from '../src/review-and-start/plan.js';
import { DEFAULT_WORK_REQUEST, jobForRequest, type WorkRequest } from '../src/review-and-start/request.js';
import { recordStarted, currentWorkRequest } from '../src/review-and-start/store.js';
import { buildRunView } from '../src/runs/run-view.js';
import { draftForCriteria } from '../src/review-and-start/criteria-draft.js';
import { REDECIDE_JOB_TYPE } from '../src/review-and-start/request.js';
import { NO_RUN_CHOICE, readRunProfileChoice, type RunProfileChoice } from '../src/cull/run-pipeline.js';

const fakeModels = vi.hoisted(() => ({}) as import('./helpers/fake-app-models.js').FakeModelState);

vi.mock('../src/app-models/runtime.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/app-models/runtime.js')>();
  return fakeModelRuntimeModule(actual, fakeModels);
});

let fx: LibraryFixture;
let dir: string;
let jobsDbPath: string;

function withLib<T>(fn: (db: Db) => T): T {
  const db = openLibraryDb(fx.dbPath);
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

async function addPhoto(key: string): Promise<void> {
  const path = join(dir, 'vision', `${key}.jpg`);
  await writeFakePhoto(path, key);
  fx.addImage({ key, filepath: `/missing/${key}.NEF` }).addVisionCache(key, path);
  fakeModels.scripts.set(key, { levels: [5, 5, 6, 6], p8: 0.5 });
}

async function runJob(type: string, metadata: Record<string, unknown> = {}): Promise<string> {
  const db = initJobsDb(jobsDbPath);
  try {
    const jobId = createJob(db, type, metadata);
    await tick(db, new JobRunner(db));
    expect(getJob(db, jobId)!.status).toBe('completed');
    return jobId;
  } finally {
    db.close();
  }
}

function runProfiles(jobId: string | null): RunProfileChoice {
  if (jobId === null) return NO_RUN_CHOICE;
  const jobs = initJobsDb(jobsDbPath);
  try {
    return readRunProfileChoice(getJob(jobs, jobId)?.metadata ?? {});
  } finally {
    jobs.close();
  }
}

/** Street keeps the photos the fake model answers for; Weddings, with every level failing, sets them aside. */
function streetAndWeddings(db: Db): void {
  const from = getCurrentPipelineSetting(db).config.culling_profiles[0]!.profile_slug;
  duplicateCullProfile(db, from, 'street', 'Street');
  duplicateCullProfile(db, from, 'weddings', 'Weddings');
  const content = readCriterionContent(db, 'culling_profile', 'weddings')!;
  const level_sets = Object.fromEntries(
    Object.keys(content.rule.level_sets).map((n) => [n, { fails_at_most: Number(n) - 1, strong_at_least: Number(n) }]),
  );
  applyCriteriaDraft(db, { kind: 'culling_profile', subject: 'weddings', content: { ...content, rule: { ...content.rule, level_sets } } });
  applyCriteriaDraft(db, setupDraft(db, { active_profiles: ['street', 'weddings'] }));
}

function setupDraft(db: Db, patch: Partial<CullingSetup>): CriteriaDraft {
  return { kind: 'setup', ...criteriaOverview(db).setup, ...patch };
}

function verdicts(): { image_key: string; verdict: string; pipeline_setting_version: number }[] {
  return fx.query('SELECT image_key, verdict, pipeline_setting_version FROM cull_verdicts ORDER BY image_key') as never;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-profiles-per-run-'));
  mkdirSync(join(dir, 'vision'), { recursive: true });
  jobsDbPath = join(dir, 'visualizer.db');
  const modelsDir = join(dir, 'models');
  writeFakeAppModels(modelsDir);
  fx = new LibraryFixture().cullingStagesOn().addForecastQuestions().activate();
  process.env.DATABASE_PATH = jobsDbPath;
  writeFileSync(
    join(dir, 'config.yaml'),
    `vision_cache_dir: ${join(dir, 'vision')}\napp_models_dir: ${modelsDir}\n${THIS_APP_MODELS_YAML}`,
  );
  process.env.LT_CONFIG_YAML = join(dir, 'config.yaml');
  Object.assign(fakeModels, fakeModelState());
  withLib(streetAndWeddings);
});

afterEach(async () => {
  await closeAppModels();
  delete process.env.DATABASE_PATH;
  delete process.env.LT_CONFIG_YAML;
  fx.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

describe('several active culling profiles on Criteria', () => {
  it('combine with "any" until changed; switching to "all" counts the photos that change, with no AI', async () => {
    await addPhoto('a');
    await addPhoto('b');
    await runJob('batch_cull_photos_before_scoring');
    expect(verdicts().map((v) => v.verdict)).toEqual(['filtered', 'filtered']);
    fakeModels.calls.length = 0;

    expect(withLib((db) => criteriaOverview(db).setup)).toMatchObject({
      active_profiles: ['street', 'weddings'],
      profiles_combine: 'any',
    });
    const effect = withLib((db) =>
      criteriaEffect(db, setupDraft(db, { profiles_combine: 'all' }), latestCheckedScope(db).keys),
    );
    expect(effect).toMatchObject({ photos: 2, instant: { to_kept: 2, to_set_aside: 0 }, answers_needed: 0 });
    expect(fakeModels.calls).toHaveLength(0);

    const before = verdicts();
    withLib((db) => applyCriteriaDraft(db, setupDraft(db, { profiles_combine: 'all' })));
    expect(verdicts()).toEqual(before);
    expect(withLib((db) => criteriaOverview(db).setup.profiles_combine)).toBe('all');

    await runJob('batch_cull_photos_before_scoring');
    expect(verdicts().map((v) => v.verdict)).toEqual(['passed', 'passed']);
  });
});

describe('planning a run after photos are set aside', () => {
  it('leaves the photos culling set aside out of what it describes', async () => {
    await addPhoto('a');
    await addPhoto('b');
    await runJob('batch_cull_photos_before_scoring');
    expect(verdicts().map((v) => v.verdict)).toEqual(['filtered', 'filtered']);
    await addPhoto('c');

    const plan = await withLib((db) => planWorkRequest(db, DEFAULT_WORK_REQUEST));
    expect(plan.cull).toMatchObject({ on: true, new: 1, reused: 2 });
    expect(plan.describe).toMatchObject({ new: 1, reused: 0 });
  });
});

describe('a run that chooses its culling profiles', () => {
  const weddingsOnly: WorkRequest = { ...DEFAULT_WORK_REQUEST, describe: false, score: false, culling_profiles: ['weddings'] };

  it('is planned, decided and named with only the chosen profile; Criteria keeps both active', async () => {
    await addPhoto('a');
    const criteriaVersion = withLib((db) => getCurrentPipelineSetting(db).version);

    const plan = await withLib((db) => planWorkRequest(db, weddingsOnly));
    expect(plan.cull.profiles.map((p) => p.name)).toEqual(['Weddings']);
    expect(plan.cull.for_this_run).toBe(true);
    expect(plan.cull.choosable.filter((p) => p.active).map((p) => p.slug)).toEqual(['street', 'weddings']);

    const { type, metadata } = jobForRequest(weddingsOnly);
    expect(metadata['culling_profiles']).toEqual(['weddings']);
    const jobId = await runJob(type, metadata);

    const [a] = verdicts();
    expect(a!.verdict).toBe('filtered');
    expect(a!.pipeline_setting_version).not.toBe(criteriaVersion);
    withLib((db) => {
      const current = getCurrentPipelineSetting(db);
      expect(current.version).toBe(criteriaVersion);
      expect(current.config.culling_profiles.map((p) => p.profile_slug)).toEqual(['street', 'weddings']);
      expect(criteriaOverview(db).setup.active_profiles).toEqual(['street', 'weddings']);
    });

    const jobs = initJobsDb(jobsDbPath);
    try {
      const view = withLib((db) => buildRunView(getJob(jobs, jobId)!, { libraryDb: db, detail: true }));
      expect(view.culling_profiles).toEqual({ names: ['Weddings'], combine: 'any', chosen_for_run: true });
      expect(view.criteria).toMatchObject({ chosen_for_run: true, outdated: false });
      expect(view.criteria!.made_under.filter((r) => r.kind === 'culling_profile').map((r) => r.name)).toEqual(['Weddings']);
    } finally {
      jobs.close();
    }
  });

  it('a second run with the same choice reuses its setting; the next visit starts from the active profiles', async () => {
    await addPhoto('a');
    const { type, metadata } = jobForRequest(weddingsOnly);
    await runJob(type, metadata);
    const first = verdicts()[0]!.pipeline_setting_version;
    await runJob(type, { ...metadata, force_cull: true });
    expect(verdicts()[0]!.pipeline_setting_version).toBe(first);

    withLib((db) => recordStarted(db, weddingsOnly));
    expect(withLib((db) => currentWorkRequest(db).request.culling_profiles)).toBeNull();
  });

  it('a run with Criteria’s profiles decides under Criteria’s setting', async () => {
    await addPhoto('a');
    const { type, metadata } = jobForRequest({ ...weddingsOnly, culling_profiles: ['weddings', 'street'] });
    await runJob(type, metadata);
    expect(verdicts()[0]!.pipeline_setting_version).toBe(withLib((db) => getCurrentPipelineSetting(db).version));
    expect(withLib((db) => criteriaMadeUnder(db, ['a'])!.chosen_for_run)).toBe(false);
  });

  it('editing a profile only a run chose separates the decisions made before the edit', async () => {
    await addPhoto('a');
    withLib((db) => applyCriteriaDraft(db, setupDraft(db, { active_profiles: ['street'] })));
    const { type, metadata } = jobForRequest(weddingsOnly);
    await runJob(type, metadata);
    const before = withLib((db) => getCurrentPipelineSetting(db).version);
    withLib((db) => {
      const content = readCriterionContent(db, 'culling_profile', 'weddings')!;
      const dimensions = content.definition.dimensions.map((d, i) => (i === 0 ? { ...d, question: `${d.question} Edited.` } : d));
      applyCriteriaDraft(db, {
        kind: 'culling_profile',
        subject: 'weddings',
        content: { ...content, definition: { ...content.definition, dimensions } },
      });
    });
    expect(withLib((db) => getCurrentPipelineSetting(db).version)).toBeGreaterThan(before);
    const made = withLib((db) => criteriaMadeUnder(db, ['a']))!;
    expect(made.outdated).toBe(true);
  });

  it('on Criteria, its photos are compared with every active profile, and applying uses them', async () => {
    await addPhoto('a');
    const { type, metadata } = jobForRequest(weddingsOnly);
    await runJob(type, metadata);

    const checked = withLib((db) => criteriaOverview(db).checked);
    expect(checked.made_under!.made_under.filter((r) => r.kind === 'culling_profile').map((r) => r.name)).toEqual(['Weddings']);
    expect(checked.made_under!.current.filter((r) => r.kind === 'culling_profile').map((r) => r.name)).toEqual(['Street', 'Weddings']);
    expect(checked.made_under!.outdated).toBe(true);

    withLib((db) => {
      expect(draftForCriteria(db, { run_id: null, redecide_only: true, perspective_slug: null }, () => null, runProfiles)).toBe(true);
      expect(currentWorkRequest(db).request).toMatchObject({ culling_profiles: null, profiles_combine: null });
    });
    await runJob(REDECIDE_JOB_TYPE, jobForRequest(withLib((db) => currentWorkRequest(db).request)).metadata);
    expect(withLib((db) => criteriaOverview(db).checked.made_under!.outdated)).toBe(false);
  });

  it('its results page offers deciding again from stored answers only while its profile’s questions are unchanged', async () => {
    await addPhoto('a');
    const { type, metadata } = jobForRequest(weddingsOnly);
    const jobId = await runJob(type, metadata);
    const view = () => {
      const jobs = initJobsDb(jobsDbPath);
      try {
        return withLib((db) => buildRunView(getJob(jobs, jobId)!, { libraryDb: db, detail: true }).criteria!);
      } finally {
        jobs.close();
      }
    };
    const edit = (patch: (c: ProfileContent) => ProfileContent) =>
      withLib((db) => {
        const content = readCriterionContent(db, 'culling_profile', 'weddings')!;
        applyCriteriaDraft(db, { kind: 'culling_profile', subject: 'weddings', content: patch(content) });
      });

    edit((c) => ({ ...c, rule: { ...c.rule, level_sets: Object.fromEntries(Object.entries(c.rule.level_sets).map(([n, v]) => [n, { ...v, fails_at_most: 1 }])) } }));
    expect(view()).toMatchObject({ outdated: true, redecidable: 1 });

    edit((c) => ({
      ...c,
      definition: { ...c.definition, dimensions: c.definition.dimensions.map((d, i) => (i === 0 ? { ...d, question: `${d.question} Edited.` } : d)) },
    }));
    expect(view()).toMatchObject({ outdated: true, redecidable: 0 });
  });

  it('its results page keeps naming the criteria it ran under after its photos are decided again', async () => {
    await addPhoto('a');
    const { type, metadata } = jobForRequest(weddingsOnly);
    const jobId = await runJob(type, metadata);
    withLib((db) => {
      const content = readCriterionContent(db, 'culling_profile', 'weddings')!;
      const level_sets = Object.fromEntries(Object.entries(content.rule.level_sets).map(([n, v]) => [n, { ...v, fails_at_most: 1 }]));
      applyCriteriaDraft(db, { kind: 'culling_profile', subject: 'weddings', content: { ...content, rule: { ...content.rule, level_sets } } });
      expect(draftForCriteria(db, { run_id: jobId, redecide_only: true, perspective_slug: null }, () => null, runProfiles)).toBe(true);
    });
    await runJob(REDECIDE_JOB_TYPE, jobForRequest(withLib((db) => currentWorkRequest(db).request)).metadata);

    const jobs = initJobsDb(jobsDbPath);
    try {
      const view = withLib((db) => buildRunView(getJob(jobs, jobId)!, { libraryDb: db, detail: true }));
      expect(view.criteria!.made_under.find((r) => r.kind === 'culling_profile')).toMatchObject({ subject: 'weddings', version: 2 });
      expect(view.criteria!.current.find((r) => r.kind === 'culling_profile')).toMatchObject({ subject: 'weddings', version: 3 });
      expect(view.criteria!.outdated).toBe(true);
    } finally {
      jobs.close();
    }
  });
});
