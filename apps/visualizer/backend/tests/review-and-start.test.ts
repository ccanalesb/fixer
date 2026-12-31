/**
 * `/api/review-and-start`: one request with its scope, capabilities and models; its plan before it runs;
 * a draft that outlives the session; and a start that becomes one job and prefills the next request.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { getJob, initJobsDb } from '../src/db/jobs/jobs.js';
import { insertProviderModel } from '../src/db/jobs/provider-models.js';
import { listPerspectives } from '../src/db/library/scores.js';
import { openLibraryDb } from '../src/db/connection.js';
import { recordCullUserAction } from '../src/db/library/cull-user-actions.js';
import { computePromptVersion } from '../src/vision/scoring-service.js';
import { getCurrentPipelineSetting } from '../src/db/library/cull-pipeline.js';
import { currentCriterionVersion, readCriterionContent } from '../src/db/library/criterion-versions.js';
import { applyCriteriaDraft } from '../src/criteria/save.js';
import { DEFAULT_WORK_REQUEST, type WorkRequest } from '../src/review-and-start/request.js';
import type { WorkPlan } from '../src/review-and-start/plan.js';
import { LibraryFixture } from './helpers/library-fixture.js';
import { LOCAL_PROVIDER, writeNewShapeProviders } from './helpers/provider-config.js';
import { registerSystemOneProvider } from './helpers/register-systemone-provider.js';

let fx: LibraryFixture;
let dir: string;
let server: Server | null = null;

const json = async <T>(res: Response): Promise<T> => (await res.json()) as T;
const send = (app: ReturnType<typeof createApp>, method: string, path: string, body?: unknown) =>
  app.request(`/api/review-and-start${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const FOLDER = '/Volumes/Photos/2026/Oct 24 Street';

function folderRequest(over: Partial<WorkRequest> = {}): WorkRequest {
  return {
    ...DEFAULT_WORK_REQUEST,
    scope: { kind: 'folder', folder: FOLDER, date_filter: null, image_keys: null, label: null },
    ...over,
  };
}

/** A provider whose `/models` answers. */
async function answeringProvider(): Promise<string> {
  server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ data: [{ id: 'small' }] }));
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server!.address() as AddressInfo).port}/v1`;
}

function useProvider(baseUrl: string): void {
  const providersPath = join(dir, 'providers.json');
  writeNewShapeProviders(providersPath, {
    providers: { local: { ...LOCAL_PROVIDER, base_url: { from: 'literal', value: baseUrl } } },
    defaults: { description: { provider: 'local', model: 'small' } },
    fallback_order: ['local'],
  });
  process.env.LT_PROVIDERS_JSON = providersPath;
  const db = initJobsDb(join(dir, 'visualizer.db'));
  insertProviderModel(db, {
    providerId: 'local',
    modelId: 'small',
    modelName: 'Small',
    origin: 'config',
    acceptsImages: true,
    refusedReason: null,
  });
  db.close();
}

/** 412 photos in the folder, 100 of them described and 50 scored on every active perspective; 7 elsewhere. */
function seedShoot(): void {
  for (let i = 0; i < 412; i++) fx.addImage({ key: `s${i}`, filepath: `${FOLDER}/IMG_${i}.jpg`, date_taken: '2026-10-24' });
  for (let i = 0; i < 7; i++) fx.addImage({ key: `o${i}`, filepath: `${FOLDER} B/IMG_${i}.jpg` });
  for (let i = 0; i < 100; i++) {
    fx.exec(
      "INSERT INTO image_descriptions (image_key, image_type, summary, model_used, described_at) VALUES (?, 'catalog', 'x', 'small', '2026-10-25')",
      `s${i}`,
    );
  }
  const db = openLibraryDb(fx.dbPath);
  const perspectives = listPerspectives(db, { activeOnly: true });
  db.close();
  for (let i = 0; i < 50; i++) {
    fx.addScores(
      ...perspectives.map((p) => ({
        image_key: `s${i}`,
        perspective_slug: p.slug,
        score: 7,
        prompt_version: computePromptVersion(p),
      })),
    );
  }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-review-start-'));
  const configPath = join(dir, 'config.yaml');
  writeFileSync(configPath, `app_models_dir: ${join(dir, 'models')}\ncatalog_path: /somewhere/catalog.lrcat\n`);
  process.env.LT_CONFIG_YAML = configPath;
  process.env.DATABASE_PATH = join(dir, 'visualizer.db');
  fx = new LibraryFixture().seedFactoryDefaults().activate();
});

afterEach(async () => {
  if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
  server = null;
  delete process.env.LT_CONFIG_YAML;
  delete process.env.LT_PROVIDERS_JSON;
  delete process.env.DATABASE_PATH;
  delete process.env.LIBRARY_DB;
  fx.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

describe('the plan for a folder', () => {
  it('counts the photos, what is already described or scored, what is new, the models and an estimate', async () => {
    useProvider(await answeringProvider());
    seedShoot();
    const app = createApp();
    const res = await send(app, 'POST', '/plan', folderRequest());
    expect(res.status).toBe(200);
    const plan = await json<WorkPlan>(res);
    expect(plan.photos).toBe(412);
    expect(plan.describe).toMatchObject({ chosen: true, reused: 100, new: 312 });
    expect(plan.score).toMatchObject({ chosen: true, reused: 50, new: 362 });
    expect(plan.describe.model).toEqual({ provider_id: 'local', provider_name: 'Local', model: 'small', for_this_run: false });
    expect(plan.score.model.model).toBe('small');
    expect(plan.score.perspectives.length).toBeGreaterThan(0);
    expect(plan.describe.readiness.ready).toBe(true);
    expect(plan.ready).toBe(true);
    expect(plan.estimate.basis).toBe('typical');
    expect(plan.estimate.seconds).toBeGreaterThan(0);
  });

  it('names the model chosen for this run only', async () => {
    useProvider(await answeringProvider());
    seedShoot();
    const plan = await json<WorkPlan>(
      await send(createApp(), 'POST', '/plan', folderRequest({ model: { provider_id: 'local', model: 'other' } })),
    );
    expect(plan.describe.model).toMatchObject({ model: 'other', for_this_run: true });
  });

  it('redoing descriptions counts every photo in the folder as new', async () => {
    useProvider(await answeringProvider());
    seedShoot();
    const plan = await json<WorkPlan>(
      await send(createApp(), 'POST', '/plan', folderRequest({ redo: { cull: false, describe: true, score: false } })),
    );
    expect(plan.describe).toMatchObject({ reused: 0, new: 412 });
  });

  it('a describe model that is not answering says so on its line and blocks the start', async () => {
    useProvider('http://127.0.0.1:1/v1');
    seedShoot();
    const app = createApp();
    const plan = await json<WorkPlan>(await send(app, 'POST', '/plan', folderRequest()));
    expect(plan.describe.readiness).toMatchObject({ ready: false, repair: 'ai_helpers' });
    expect(plan.describe.readiness.message).toBe('Local is not answering: nothing answered at its address.');
    expect(plan.ready).toBe(false);

    const start = await send(app, 'POST', '/start', { request: folderRequest() });
    expect(start.status).toBe(409);
    expect(await json<{ code: string }>(start)).toMatchObject({ code: 'not_ready' });
  });

  it('names the culling models by their server, once when both stages use the same one', async () => {
    writeFileSync(
      join(dir, 'providers.json'),
      JSON.stringify({
        providers: {
          cull_box: {
            name: 'Cull box',
            protocol: 'system_one',
            enabled: true,
            base_url: { from: 'literal', value: 'http://127.0.0.1:1' },
            auth: { mode: 'none' },
          },
        },
        defaults: {},
        fallback_order: [],
      }),
    );
    process.env.LT_PROVIDERS_JSON = join(dir, 'providers.json');
    writeFileSync(
      process.env.LT_CONFIG_YAML!,
      `app_models_dir: ${join(dir, 'models')}\ncatalog_path: /somewhere/catalog.lrcat\n` +
        'culling_models:\n  culling_profile: {endpoint: cull_box, model: cull-small}\n' +
        '  score_forecast: {endpoint: cull_box, model: cull-small}\n',
    );
    fx.cullingStagesOn().addForecastQuestions();
    seedShoot();
    const plan = await json<WorkPlan>(
      await send(createApp(), 'POST', '/plan', folderRequest({ describe: false, score: false })),
    );
    expect(plan.cull.model).toBe('cull-small (Cull box)');
  });

  it('with culling on, says the culling profile has no model yet, and what culling would check', async () => {
    useProvider(await answeringProvider());
    fx.cullingStagesOn().addForecastQuestions();
    seedShoot();
    const plan = await json<WorkPlan>(await send(createApp(), 'POST', '/plan', folderRequest()));
    expect(plan.cull).toMatchObject({ on: true, forecast: true, reused: 0, new: 412, left: 0 });
    expect(plan.cull.profiles.length).toBeGreaterThan(0);
    expect(plan.cull.profiles[0]!.version).toBeGreaterThan(0);
    expect(plan.cull.readiness).toMatchObject({ ready: false, message: 'The Decide profile has no model yet.', repair: 'ai_helpers' });
    expect(plan.ready).toBe(false);
  });

  it('names each culling profile at the version Criteria shows, after a rule change and going back', async () => {
    useProvider(await answeringProvider());
    fx.cullingStagesOn().addForecastQuestions();
    seedShoot();
    const db = openLibraryDb(fx.dbPath);
    const slug = getCurrentPipelineSetting(db).config.culling_profiles[0]!.profile_slug;
    const original = readCriterionContent(db, 'culling_profile', slug)!;
    const level_sets = Object.fromEntries(
      Object.entries(original.rule.level_sets).map(([k, v]) => [k, { ...v, fails_at_most: v.fails_at_most + 1 }]),
    );
    applyCriteriaDraft(db, { kind: 'culling_profile', subject: slug, content: { ...original, rule: { ...original.rule, level_sets } } });
    const afterRule = currentCriterionVersion(db, 'culling_profile', slug)!.version;
    db.close();

    const plan = await json<WorkPlan>(await send(createApp(), 'POST', '/plan', folderRequest()));
    expect(afterRule).toBe(2);
    expect(plan.cull.profiles.find((p) => p.slug === slug)!.version).toBe(2);
    expect(plan.cull.choosable.find((p) => p.slug === slug)!.version).toBe(2);

    const again = openLibraryDb(fx.dbPath);
    applyCriteriaDraft(again, { kind: 'culling_profile', subject: slug, content: original }, { note: 'Went back to v1' });
    again.close();
    const back = await json<WorkPlan>(await send(createApp(), 'POST', '/plan', folderRequest()));
    expect(back.cull.profiles.find((p) => p.slug === slug)!.version).toBe(3);
  });

  it('names the Forecast at the version Criteria shows, and none when the Forecast is off', async () => {
    useProvider(await answeringProvider());
    fx.cullingStagesOn().addForecastQuestions();
    seedShoot();
    const db = openLibraryDb(fx.dbPath);
    const forecast = readCriterionContent(db, 'forecast', 'forecast')!;
    const before = currentCriterionVersion(db, 'forecast', 'forecast')!.version;
    applyCriteriaDraft(db, { kind: 'forecast', content: { ...forecast, threshold: 0.2 } });
    db.close();
    const plan = await json<WorkPlan>(await send(createApp(), 'POST', '/plan', folderRequest()));
    expect(plan.cull).toMatchObject({ forecast: true, forecast_version: before + 1 });

    const off = openLibraryDb(fx.dbPath);
    applyCriteriaDraft(off, { kind: 'forecast', content: { ...forecast, enabled: false } });
    off.close();
    const without = await json<WorkPlan>(await send(createApp(), 'POST', '/plan', folderRequest()));
    expect(without.cull).toMatchObject({ forecast: false, forecast_version: null });
  }, 90_000);

  it('with culling on, counts a photo you kept among the decided ones, so every photo is accounted for', async () => {
    useProvider(await answeringProvider());
    fx.cullingStagesOn().addForecastQuestions();
    seedShoot();
    const db = openLibraryDb(fx.dbPath);
    recordCullUserAction(db, 's0', 'sent_by_hand');
    db.close();
    const plan = await json<WorkPlan>(await send(createApp(), 'POST', '/plan', folderRequest()));
    expect(plan.cull).toMatchObject({ reused: 1, new: 411, left: 0 });
    expect(plan.cull.reused + plan.cull.new + plan.cull.left).toBe(plan.photos);
  }, 90_000);

  it('with culling turned on, photos described, scored and decided while it was off are to check, not decided', async () => {
    useProvider(await answeringProvider());
    fx.cullingStagesOn().addForecastQuestions();
    seedShoot();
    const db = openLibraryDb(fx.dbPath);
    const offVersion = getCurrentPipelineSetting(db).version - 1;
    db.close();
    for (let i = 0; i < 50; i++) {
      fx.exec(
        `INSERT INTO cull_verdicts (image_key, verdict, pipeline_setting_version, decided_at, stage_version_ids)
         VALUES (?, 'passed', ?, '2026-10-25', '[]')`,
        `s${i}`,
        offVersion,
      );
    }
    const plan = await json<WorkPlan>(await send(createApp(), 'POST', '/plan', folderRequest()));
    expect(plan.score.new).toBe(362);
    expect(plan.cull).toMatchObject({ reused: 0, new: 412, left: 0 });
  }, 90_000);

  describe('culling through a System One endpoint', () => {
    const cullOnly = () => folderRequest({ describe: false, score: false });

    function cullThrough(url: string): void {
      const providersPath = join(dir, 'providers.json');
      const id = registerSystemOneProvider({ providersPath, url, name: 'Cull host' });
      process.env.LT_PROVIDERS_JSON = providersPath;
      writeFileSync(
        process.env.LT_CONFIG_YAML!,
        [
          `app_models_dir: ${join(dir, 'models')}`,
          'catalog_path: /somewhere/catalog.lrcat',
          'culling_models:',
          `  culling_profile: { endpoint: ${id}, model: cull-model }`,
          `  score_forecast: { endpoint: ${id}, model: cull-model }`,
          '',
        ].join('\n'),
      );
      fx.cullingStagesOn().addForecastQuestions();
      seedShoot();
    }

    async function listing(models: string[]): Promise<string> {
      server = createServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ data: models.map((id) => ({ id })) }));
      });
      await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
      return `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
    }

    it('that is not answering says so and blocks the start', async () => {
      cullThrough('http://127.0.0.1:1');
      const app = createApp();
      const plan = await json<WorkPlan>(await send(app, 'POST', '/plan', cullOnly()));
      expect(plan.cull.readiness).toMatchObject({
        ready: false,
        message: 'Cull host is not answering, so the decide profile cannot run.',
        repair: 'ai_helpers',
      });
      expect(plan.ready).toBe(false);

      const start = await send(app, 'POST', '/start', { request: cullOnly() });
      expect(start.status).toBe(409);
    });

    it('that does not list the model says so', async () => {
      cullThrough(await listing(['another-model']));
      const plan = await json<WorkPlan>(await send(createApp(), 'POST', '/plan', cullOnly()));
      expect(plan.cull.readiness).toMatchObject({
        ready: false,
        message: 'Cull host does not offer cull-model, so the decide profile cannot run.',
        repair: 'ai_helpers',
      });
    });

    it('that lists the model is ready', async () => {
      cullThrough(await listing(['cull-model']));
      const plan = await json<WorkPlan>(await send(createApp(), 'POST', '/plan', cullOnly()));
      expect(plan.cull.readiness).toMatchObject({ ready: true });
      expect(plan.ready).toBe(true);
    });
  });

  it('a provider that is turned off can be turned back on in place', async () => {
    const providersPath = join(dir, 'providers.json');
    writeNewShapeProviders(providersPath, {
      providers: { local: { ...LOCAL_PROVIDER, enabled: false } },
      defaults: { description: { provider: 'local', model: 'small' } },
      fallback_order: ['local'],
    });
    process.env.LT_PROVIDERS_JSON = providersPath;
    seedShoot();
    const plan = await json<WorkPlan>(await send(createApp(), 'POST', '/plan', folderRequest()));
    expect(plan.describe.readiness).toMatchObject({ ready: false, repair: 'turn_provider_on', provider_id: 'local' });
  });
});

describe('the draft', () => {
  it('is the request as it was left, after leaving and quitting', async () => {
    useProvider(await answeringProvider());
    const edited = folderRequest({ score: false, min_rating: 3, max_workers: 2 });
    expect((await send(createApp(), 'PUT', '/draft', edited)).status).toBe(200);

    // A new app over the same library is Fixer opened again.
    const back = await json<{ request: WorkRequest; source: string }>(await send(createApp(), 'GET', ''));
    expect(back).toEqual({ request: edited, source: 'draft' });
  });

  it('opens with Fixer defaults when nothing was started or left', async () => {
    const res = await json<{ request: WorkRequest; source: string }>(await send(createApp(), 'GET', ''));
    expect(res).toEqual({ request: DEFAULT_WORK_REQUEST, source: 'default' });
  });
});

describe('start', () => {
  it('becomes one job over the folder, clears the draft, and its choices prefill the next request', async () => {
    useProvider(await answeringProvider());
    seedShoot();
    const app = createApp();
    const request = folderRequest({ perspective_slugs: null, max_workers: 3 });
    await send(app, 'PUT', '/draft', request);

    const res = await send(app, 'POST', '/start', { request });
    expect(res.status).toBe(201);
    const { job } = await json<{ job: { id: string; type: string } }>(res);
    expect(job.type).toBe('batch_analyze');
    const db = initJobsDb(join(dir, 'visualizer.db'));
    const stored = getJob(db, job.id);
    db.close();
    expect(stored?.metadata).toMatchObject({ folder: FOLDER, whole_scope: true, max_workers: 3, force_describe: false });

    const next = await json<{ request: WorkRequest; source: string }>(await send(app, 'GET', ''));
    expect(next).toEqual({ request, source: 'last' });
  });

  it('a single stage from Advanced runs only that capability', async () => {
    useProvider(await answeringProvider());
    seedShoot();
    const res = await send(createApp(), 'POST', '/start', { request: folderRequest(), stage: 'describe' });
    expect(res.status).toBe(201);
    expect((await json<{ job: { type: string } }>(res)).job.type).toBe('batch_describe');
  });
});

describe('folders', () => {
  it('lists each folder holding photos with its count', async () => {
    seedShoot();
    const res = await json<{ folders: { path: string; label: string; photos: number }[] }>(
      await send(createApp(), 'GET', '/folders'),
    );
    expect(res.folders).toEqual([
      { path: FOLDER, label: 'Oct 24 Street', photos: 412 },
      { path: `${FOLDER} B`, label: 'Oct 24 Street B', photos: 7 },
    ]);
  });
});

describe('the name a run gets', () => {
  it('is what its photos were chosen as: the folder, the dates, the whole archive, or the selection', async () => {
    const { jobForRequest } = await import('../src/review-and-start/request.js');
    const scope = { folder: null, date_filter: null, image_keys: null, label: null };
    const nameOf = (s: Partial<WorkRequest['scope']> & { kind: WorkRequest['scope']['kind'] }, over: Partial<WorkRequest> = {}) =>
      jobForRequest({ ...DEFAULT_WORK_REQUEST, scope: { ...scope, ...s }, ...over }).metadata['run_name'];

    expect(nameOf({ kind: 'folder', folder: FOLDER })).toBe('Oct 24 Street');
    expect(nameOf({ kind: 'dates', date_filter: '3months' })).toBe('Last 3 months');
    expect(nameOf({ kind: 'dates', date_filter: '1months' })).toBe('Last month');
    expect(nameOf({ kind: 'dates', date_filter: '2024' })).toBe('2024');
    expect(nameOf({ kind: 'all' })).toBe('The whole archive');
    expect(nameOf({ kind: 'selection', image_keys: ['a'], label: '10 new photos from Dec 2' })).toBe('10 new photos from Dec 2');
    expect(nameOf({ kind: 'all' }, { redecide_only: true })).toBe('The whole archive');
    expect(nameOf({ kind: 'dates', date_filter: '3months' }, { describe: false, score: false })).toBe('Last 3 months');
  });
});

describe('a run over a folder', () => {
  it('selects every photo in the folder, described or not, and none from a sibling folder', async () => {
    seedShoot();
    const { selectDescribeCandidates } = await import('../src/jobs/handlers/describe.js');
    const { jobForRequest } = await import('../src/review-and-start/request.js');
    const { metadata } = jobForRequest(folderRequest());
    const db = openLibraryDb(fx.dbPath, { readonly: true });
    const runner = { log: () => undefined } as unknown as Parameters<typeof selectDescribeCandidates>[0];
    const selection = selectDescribeCandidates(runner, 'job', db, metadata, false);
    db.close();
    expect(selection).toHaveLength(412);
    expect(selection.every(([k]) => k.startsWith('s'))).toBe(true);
  });
});
