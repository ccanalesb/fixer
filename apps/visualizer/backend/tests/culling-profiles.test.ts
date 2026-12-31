/**
 * Culling profiles HTTP routes.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { syncCurrentStages } from '../src/cull/stages.js';
import { getJob, getPendingJobs, initJobsDb } from '../src/db/jobs/jobs.js';
import { BATCH_CULL_JOB_TYPE } from '../src/jobs/handlers/cull.js';
import { BATCH_REDECIDE_JOB_TYPE } from '../src/jobs/handlers/redecide.js';
import { getCurrentPipelineSetting } from '../src/db/library/cull-pipeline.js';
import { LibraryFixture } from './helpers/library-fixture.js';

let fx: LibraryFixture;
let jobsDir: string;
let jobsDbPath: string;
const app = createApp();

const json = async <T>(res: Response): Promise<T> => (await res.json()) as T;

function writeMinimalModel(modelsDir: string): void {
  const base = join(modelsDir, 'culling-model');
  mkdirSync(join(base, 'tokenizer'), { recursive: true });
  writeFileSync(join(base, 'tokenizer', 'tokenizer.json'), JSON.stringify({ model: { vocab: { x: 1 } } }));
  writeFileSync(join(base, 'tokenizer', 'tokenizer_config.json'), '{}');
  writeFileSync(
    join(base, 'model.json'),
    JSON.stringify({
      temperature: [1, 1, 1],
      temperature_by_options: {},
      max_len: 512,
      head_max_len: 128,
      image_token_id: 1,
      pad_token_id: 0,
      prefix_ids: [1],
    }),
  );
}

beforeEach(() => {
  jobsDir = mkdtempSync(join(tmpdir(), 'lt-cull-profiles-jobs-'));
  jobsDbPath = join(jobsDir, 'visualizer.db');
  const modelsDir = join(jobsDir, 'models');
  writeMinimalModel(modelsDir);
  writeFileSync(
    join(jobsDir, 'config.yaml'),
    `app_models_dir: ${modelsDir}\nculling_models:\n  culling_profile: {endpoint: this_app, model: culling-model}\n`,
  );
  process.env.DATABASE_PATH = jobsDbPath;
  process.env.LT_CONFIG_YAML = join(jobsDir, 'config.yaml');
  fx = new LibraryFixture().seedFactoryDefaults().activate();
});

afterEach(() => {
  delete process.env.DATABASE_PATH;
  delete process.env.LT_CONFIG_YAML;
  fx.cleanup();
  rmSync(jobsDir, { recursive: true, force: true });
});

describe('GET /api/culling-profiles/pipeline', () => {
  it('returns pipeline setting without matching a profile slug', async () => {
    const res = await app.request('/api/culling-profiles/pipeline');
    expect(res.status).toBe(200);
    const body = await json<{ version: number; config: { score_forecast: { threshold: number } } }>(res);
    expect(body.version).toBeGreaterThan(0);
    expect(body.config.score_forecast.threshold).toBeDefined();
  });
});

describe('GET /api/culling-profiles/', () => {
  it('lists the seeded Default culling profile', async () => {
    const res = await app.request('/api/culling-profiles/');
    expect(res.status).toBe(200);
    const body = await json<{ profiles: { slug: string; in_pipeline: boolean }[] }>(res);
    expect(body.profiles.some((r) => r.slug === 'default' && r.in_pipeline)).toBe(true);
  });
});

describe('PUT /api/culling-profiles/{slug}/rule', () => {
  it('saves the rule as a new pipeline version and queues nothing', async () => {
    const profile = await json<{ rule: Record<string, unknown> }>(
      await app.request('/api/culling-profiles/default'),
    );
    const rule = { ...profile.rule, combine: profile.rule.combine === 'every' ? 'any' : 'every' };
    const res = await app.request('/api/culling-profiles/default/rule', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rule }),
    });
    expect(res.status).toBe(200);
    const body = await json<{ pipeline_setting_version: number | null; redecide_job_id?: unknown }>(res);
    expect(body.pipeline_setting_version).toBeGreaterThan(1);
    expect(body.redecide_job_id).toBeUndefined();
    const jobsDb = initJobsDb(jobsDbPath);
    const pending = getPendingJobs(jobsDb).filter((j) => j.type === BATCH_REDECIDE_JOB_TYPE);
    jobsDb.close();
    expect(pending).toHaveLength(0);
  });
});

type Profile = {
  definition: { dimensions: { slug: string }[]; level_sets: { id: string; levels: Record<string, string[]> }[] };
  rule: { level_sets: Record<string, { fails_at_most: number; strong_at_least: number }> };
};

describe('PUT /api/culling-profiles/{slug}/definition', () => {
  it('save_only returns JSON with hours impact (F16)', async () => {
    const profile = await json<{ definition: Record<string, unknown> }>(
      await app.request('/api/culling-profiles/default'),
    );
    const res = await app.request('/api/culling-profiles/default/definition', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ definition: profile.definition, mode: 'save_only' }),
    });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text.length).toBeGreaterThan(0);
    const body = JSON.parse(text) as { impact: { photos: number; hours_estimate: number } };
    expect(body.impact.photos).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(body.impact.hours_estimate)).toBe(true);
  });

  it('returns validation_errors when the stage model rejects the definition', async () => {
    const baseModel = join(jobsDir, 'models', 'culling-model', 'model.json');
    writeFileSync(
      baseModel,
      JSON.stringify({
        temperature: [1, 1, 1],
        temperature_by_options: {},
        max_len: 20,
        head_max_len: 8,
        image_token_id: 1,
        pad_token_id: 0,
        prefix_ids: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
      }),
    );
    const profile = await json<{ definition: Record<string, unknown> }>(
      await app.request('/api/culling-profiles/default'),
    );
    const bad = structuredClone(profile.definition) as {
      dimensions: { slug: string; name: string; question: string }[];
      level_sets: { id: string; levels: Record<string, string[]> }[];
    };
    bad.dimensions[0]!.question = "This question is too long for the model's row budget.";
    const res = await app.request('/api/culling-profiles/default/definition', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ definition: bad, mode: 'save_only' }),
    });
    expect(res.status).toBe(400);
    const body = await json<{ validation_errors: { field: string; message: string }[] }>(res);
    expect(body.validation_errors.length).toBeGreaterThan(0);
  });

  it('save_and_queue_cull enqueues whole-catalog cull job', async () => {
    const profile = await json<{ definition: Record<string, unknown> }>(
      await app.request('/api/culling-profiles/default'),
    );
    const res = await app.request('/api/culling-profiles/default/definition', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ definition: profile.definition, mode: 'save_and_queue_cull' }),
    });
    expect(res.status).toBe(200);
    const body = await json<{ cull_job_id: string | null }>(res);
    expect(body.cull_job_id).toBeTruthy();
    const jobsDb = initJobsDb(jobsDbPath);
    const job = getJob(jobsDb, body.cull_job_id!);
    jobsDb.close();
    expect(job!.type).toBe(BATCH_CULL_JOB_TYPE);
    expect(job!.metadata).toEqual({});
  });

  const putDefinition = (body: unknown) =>
    app.request('/api/culling-profiles/default/definition', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('refuses an empty level text with its set|dimension|level field', async () => {
    const profile = await json<Profile>(await app.request('/api/culling-profiles/default'));
    const def = structuredClone(profile.definition);
    const dim = def.dimensions[0]!.slug;
    def.level_sets[0]!.levels[dim]![2] = '  ';
    const res = await putDefinition({ definition: def, mode: 'save_only' });
    expect(res.status).toBe(400);
    const body = await json<{ validation_errors: { field: string }[] }>(res);
    expect(body.validation_errors.map((e) => e.field)).toEqual([`${def.level_sets[0]!.id}|${dim}|2`]);
  });

  it('saves a new level set together with its bands and queues nothing on save_only', async () => {
    const profile = await json<Profile>(await app.request('/api/culling-profiles/default'));
    const def = structuredClone(profile.definition);
    const src = def.level_sets[0]!;
    const levels = Object.fromEntries(Object.entries(src.levels).map(([k, v]) => [k, v.slice(0, 5)]));
    def.level_sets.push({ id: '5', levels });
    const rule = { ...profile.rule, level_sets: { ...profile.rule.level_sets, '5': { fails_at_most: 2, strong_at_least: 4 } } };

    const withoutBands = await putDefinition({ definition: def, mode: 'save_only' });
    expect(withoutBands.status).toBe(400);

    const res = await putDefinition({ definition: def, rule, mode: 'save_only' });
    expect(res.status).toBe(200);
    const saved = await json<Profile>(await app.request('/api/culling-profiles/default'));
    expect(saved.definition.level_sets.map((s) => s.id)).toContain('5');
    expect(saved.rule.level_sets['5']).toEqual({ fails_at_most: 2, strong_at_least: 4 });
    const jobsDb = initJobsDb(jobsDbPath);
    const redecide = getPendingJobs(jobsDb).filter((j) => j.type === BATCH_REDECIDE_JOB_TYPE);
    jobsDb.close();
    expect(redecide).toHaveLength(0);
  });

  it('saves a new level set with its bands once a model has answered the culling profile', async () => {
    fx.withDb((db) => syncCurrentStages(db, { culling_profile: 'owner/vision@abc', score_forecast: null }));
    const profile = await json<Profile>(await app.request('/api/culling-profiles/default'));
    const def = structuredClone(profile.definition);
    const src = def.level_sets[0]!;
    def.level_sets.push({ id: '5', levels: Object.fromEntries(Object.entries(src.levels).map(([k, v]) => [k, v.slice(0, 5)])) });
    const rule = { ...profile.rule, level_sets: { ...profile.rule.level_sets, '5': { fails_at_most: 2, strong_at_least: 4 } } };

    const res = await putDefinition({ definition: def, rule, mode: 'save_only' });
    expect(res.status).toBe(200);
    const current = fx.query<{ stage_key: string }>('SELECT stage_key FROM cull_stage_versions WHERE is_current = 1');
    expect(current.map((r) => r.stage_key)).toContain('culling_profile:default:5');
  });
});

describe('PUT /api/culling-profiles/{slug}/rule bands', () => {
  it('refuses strong past the top level of a set', async () => {
    const profile = await json<Profile>(await app.request('/api/culling-profiles/default'));
    const [id, bands] = Object.entries(profile.rule.level_sets)[0]!;
    const rule = { ...profile.rule, level_sets: { ...profile.rule.level_sets, [id]: { ...bands, strong_at_least: 99 } } };
    const res = await app.request('/api/culling-profiles/default/rule', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rule }),
    });
    expect(res.status).toBe(400);
    const body = await json<{ validation_errors: { field: string }[] }>(res);
    expect(body.validation_errors.map((e) => e.field)).toEqual([`bands|${id}`]);
  });
});

describe('PUT /api/culling-profiles/pipeline/score-forecast', () => {
  it('bumps pipeline version and queues nothing', async () => {
    const before = fx.withDb((db) => getCurrentPipelineSetting(db).version);
    const res = await app.request('/api/culling-profiles/pipeline/score-forecast', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ threshold: 0.12 }),
    });
    expect(res.status).toBe(200);
    const body = await json<{ version: number; redecide_job_id?: unknown }>(res);
    expect(body.version).toBeGreaterThan(before);
    expect(body.redecide_job_id).toBeUndefined();
    const jobsDb = initJobsDb(jobsDbPath);
    const pending = getPendingJobs(jobsDb).filter((j) => j.type === BATCH_REDECIDE_JOB_TYPE);
    jobsDb.close();
    expect(pending).toHaveLength(0);
  });

  it('switches the Score forecast or changes its level without a threshold', async () => {
    const res = await app.request('/api/culling-profiles/pipeline/score-forecast', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: false, high_from_level: 7 }),
    });
    expect(res.status).toBe(200);
    expect(fx.withDb((db) => getCurrentPipelineSetting(db).config.score_forecast)).toMatchObject({
      enabled: false,
      high_from_level: 7,
      threshold: 0.45,
    });
  });

  it('no longer takes run_after_filtered', async () => {
    const res = await app.request('/api/culling-profiles/pipeline/score-forecast', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ threshold: 0.2, run_after_filtered: false }),
    });
    expect(res.status).toBe(422);
  });
});

describe('PUT /api/culling-profiles/pipeline/culling-profiles', () => {
  const put = (body: unknown) =>
    app.request('/api/culling-profiles/pipeline/culling-profiles', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('switches the culling profiles and their filter, as a new version that queues nothing', async () => {
    const before = fx.withDb((db) => getCurrentPipelineSetting(db).version);
    const res = await put({ enabled: true, filter_enabled: false });
    expect(res.status).toBe(200);
    const body = await json<{ version: number; redecide_job_id?: unknown }>(res);
    expect(body.version).toBeGreaterThan(before);
    expect(body.redecide_job_id).toBeUndefined();
    const jobsDb = initJobsDb(jobsDbPath);
    const pending = getPendingJobs(jobsDb).filter((j) => j.type === BATCH_REDECIDE_JOB_TYPE);
    jobsDb.close();
    expect(pending).toHaveLength(0);
    expect(fx.withDb((db) => getCurrentPipelineSetting(db).config)).toMatchObject({
      culling_profiles_enabled: true,
      culling_profiles_filter_enabled: false,
    });
  });

  it('changes only what it is given', async () => {
    expect((await put({ enabled: false })).status).toBe(200);
    expect(fx.withDb((db) => getCurrentPipelineSetting(db).config)).toMatchObject({
      culling_profiles_enabled: false,
      culling_profiles_filter_enabled: true,
    });
  });

  it('refuses an empty body and unknown keys', async () => {
    expect((await put({})).status).toBe(422);
    expect((await put({ enabled: true, run_after_filtered: true })).status).toBe(422);
  });
});

describe('PUT /api/culling-profiles/pipeline/local-signals', () => {
  const put = (body: unknown) =>
    app.request('/api/culling-profiles/pipeline/local-signals', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('turns a signal on and sets its threshold, as a new version that does not run on its own', async () => {
    const before = fx.withDb((db) => getCurrentPipelineSetting(db).version);
    const res = await put({ id: 'sharpness', enabled: true, threshold: 20 });
    expect(res.status).toBe(200);
    const body = await json<{ version: number; redecide_job_id?: unknown }>(res);
    expect(body.version).toBeGreaterThan(before);
    expect(body.redecide_job_id).toBeUndefined();
    expect(fx.withDb((db) => getCurrentPipelineSetting(db).config.local_signals)).toEqual([
      { id: 'sharpness', enabled: true, threshold: 20 },
      { id: 'faces+pose', enabled: false, threshold: 30 },
      { id: 'eye state', enabled: false, threshold: 0.5 },
      { id: 'cull-not-selected', enabled: false },
    ]);
  });

  it('changes only what it is given', async () => {
    expect((await put({ id: 'sharpness', threshold: 30 })).status).toBe(200);
    expect(fx.withDb((db) => getCurrentPipelineSetting(db).config.local_signals)).toEqual([
      { id: 'sharpness', enabled: false, threshold: 30 },
      { id: 'faces+pose', enabled: false, threshold: 30 },
      { id: 'eye state', enabled: false, threshold: 0.5 },
      { id: 'cull-not-selected', enabled: false },
    ]);
  });

  it('turns the Cull pick signal on by id', async () => {
    expect((await put({ id: 'cull-not-selected', enabled: true })).status).toBe(200);
    expect(
      fx.withDb((db) => getCurrentPipelineSetting(db).config.local_signals?.find((b) => b.id === 'cull-not-selected')),
    ).toEqual({ id: 'cull-not-selected', enabled: true });
  });

  it('refuses an empty body and unknown keys', async () => {
    expect((await put({})).status).toBe(422);
    expect((await put({ id: 'sharpness', enabled: true, nope: true })).status).toBe(422);
  });
});

describe('PATCH /api/culling-profiles/{slug}', () => {
  const patchProfile = (body: object) =>
    app.request('/api/culling-profiles/default', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('deactivate makes a new pipeline version and queues nothing', async () => {
    const res = await patchProfile({ active: false });
    expect(res.status).toBe(200);
    const body = await json<{ profile: { slug: string }; pipeline_setting_version: number | null; redecide_job_id?: unknown }>(res);
    expect(body.profile.slug).toBe('default');
    expect(body.pipeline_setting_version).toEqual(expect.any(Number));
    expect(body.redecide_job_id).toBeUndefined();
    const jobsDb = initJobsDb(jobsDbPath);
    const pending = getPendingJobs(jobsDb).filter((j) => j.type === BATCH_REDECIDE_JOB_TYPE);
    jobsDb.close();
    expect(pending).toHaveLength(0);
  });

  it('a change that leaves the pipeline as it is queues nothing', async () => {
    await patchProfile({ active: false });
    const body = await json<{ pipeline_setting_version: number | null; redecide_job_id?: unknown }>(
      await patchProfile({ name: 'Renamed' }),
    );
    expect(body).toMatchObject({ pipeline_setting_version: null });
    expect(body.redecide_job_id).toBeUndefined();
  });
});

describe('POST /api/culling-profiles/', () => {
  it('creates F19 minimal profile with empty texts', async () => {
    const res = await app.request('/api/culling-profiles/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        slug: 'new-minimal',
        name: 'New profile',
        definition: {
          dimensions: [{ slug: 'dimension-1', name: 'Dimension 1', question: '' }],
          level_sets: [{ id: '5', levels: { 'dimension-1': ['', '', '', '', ''] } }],
        },
        rule: {
          level_sets: { '5': { fails_at_most: 2, strong_at_least: 4 } },
          combine: 'any',
          filter_rule: { type: 'all_fail', dimensions: ['dimension-1'] },
        },
        active: false,
      }),
    });
    expect(res.status).toBe(201);
    const text = await res.text();
    expect(text.length).toBeGreaterThan(0);
    expect(JSON.parse(text)).toMatchObject({ slug: 'new-minimal' });
  });

  it('creates a minimal profile (F19)', async () => {
    const res = await app.request('/api/culling-profiles/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        slug: 'my-profile',
        name: 'My profile',
        definition: {
          dimensions: [{ slug: 'dimension-1', name: 'Dimension 1', question: 'Q?' }],
          level_sets: [{ id: '5', levels: { 'dimension-1': ['', '', '', '', ''] } }],
        },
        rule: {
          level_sets: { '5': { fails_at_most: 2, strong_at_least: 4 } },
          combine: 'any',
          filter_rule: { type: 'all_fail', dimensions: ['dimension-1'] },
        },
        active: false,
      }),
    });
    expect(res.status).toBe(201);
  });
});
