/**
 * `/api/onboarding`: setup on Home keeps its step and choices in the library, offers laya-base with its
 * size, source and licence before anything downloads (or says Fixer has no culling model to offer),
 * offers small starting scopes, and starts the first run the way Review and start does.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { openLibraryDb } from '../src/db/connection.js';
import { getJob, initJobsDb } from '../src/db/jobs/jobs.js';
import { insertProviderModel } from '../src/db/jobs/provider-models.js';
import { getCurrentPipelineSetting } from '../src/db/library/cull-pipeline.js';
import { APP_MODEL_INSTALL_JOB_TYPE } from '../src/app-models/install.js';
import { LibraryFixture } from './helpers/library-fixture.js';
import { LOCAL_PROVIDER, writeNewShapeProviders } from './helpers/provider-config.js';

type View = {
  state: {
    step: string;
    capabilities: { cull: boolean; describe: boolean; score: boolean; rediscover: boolean };
    scope_choice: string | null;
    first_run_id: string | null;
    reopened: boolean;
  } | null;
  active: boolean;
  laya_base: {
    offered: boolean;
    status: string;
    job_id: string | null;
    repository: string;
    licence: string;
    download_mb: number;
    tools: string;
  };
  changes: Record<string, boolean> | null;
};

let fx: LibraryFixture;
let dir: string;
let configPath: string;
let server: Server | null = null;

const json = async <T>(res: Response): Promise<T> => (await res.json()) as T;
const send = (method: string, path = '', body?: unknown) =>
  createApp().request(`/api/onboarding${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

function installJobs() {
  const db = initJobsDb(join(dir, 'visualizer.db'));
  try {
    return (db.prepare('SELECT id FROM jobs WHERE type = ?').all(APP_MODEL_INSTALL_JOB_TYPE) as { id: string }[]).map(
      (r) => getJob(db, r.id)!,
    );
  } finally {
    db.close();
  }
}

function offerLayaBase(): void {
  writeFileSync(configPath, `${readFileSync(configPath, 'utf8')}offer_laya_base: true\n`);
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 19);

/** A provider whose `/models` answers, set as the describe model. */
async function useAnsweringProvider(): Promise<void> {
  server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ data: [{ id: 'small' }] }));
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server!.address() as AddressInfo).port}/v1`;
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

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-onboarding-'));
  configPath = join(dir, 'config.yaml');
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

describe('where setup stands', () => {
  it('a new library is in setup, on the step after the archive, with every capability chosen', async () => {
    const view = await json<View>(await send('GET'));
    expect(view.active).toBe(true);
    expect(view.state).toMatchObject({
      step: 'capabilities',
      capabilities: { cull: true, describe: true, score: true, rediscover: true },
      reopened: false,
    });
  });

  it('a library that existed before setup is not in setup', async () => {
    fx.exec("DELETE FROM library_meta WHERE key = 'onboarding'");
    const view = await json<View>(await send('GET'));
    expect(view.state).toBeNull();
    expect(view.active).toBe(false);
  });

  it('quitting during the criteria step keeps the step and the choices for the next start', async () => {
    const capabilities = { cull: true, describe: true, score: false, rediscover: false };
    expect((await send('PUT', '', { step: 'criteria', capabilities })).status).toBe(200);
    // A new app instance reads the library again, as reopening Fixer does.
    const view = await json<View>(await send('GET'));
    expect(view.state).toMatchObject({ step: 'criteria', capabilities });
    expect(view.active).toBe(true);
  });

  it('rediscovering needs scoring, so it is off without it', async () => {
    const view = await json<View>(
      await send('PUT', '', { capabilities: { cull: false, describe: true, score: false, rediscover: true } }),
    );
    expect(view.state?.capabilities.rediscover).toBe(false);
  });
});

describe('laya-base', () => {
  it('shows its size, source and licence before anything is downloaded', async () => {
    offerLayaBase();
    const view = await json<View>(await send('GET'));
    expect(view.laya_base).toMatchObject({
      offered: true,
      status: 'not_added',
      job_id: null,
      repository: 'thaitea/laya-vision',
      licence: 'CC BY-NC-SA 4.0',
      download_mb: 800,
    });
    expect(view.laya_base.tools).toMatch(/several GB/);
    expect(installJobs()).toHaveLength(0);
  });

  it('is not offered unless the switch is on', async () => {
    const view = await json<View>(await send('GET'));
    expect(view.laya_base.offered).toBe(false);
    const res = await send('POST', '/laya-base');
    expect(res.status).toBe(409);
    expect(await json<{ code: string }>(res)).toMatchObject({ code: 'not_offered' });
    expect(installJobs()).toHaveLength(0);
  });

  it('accepted, it is prepared in the background and answers both culling and the Forecast', async () => {
    offerLayaBase();
    const view = await json<View>(await send('POST', '/laya-base'));
    const jobs = installJobs();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.status).toBe('pending');
    expect(jobs[0]!.metadata).toMatchObject({ name: 'laya-base', source: 'thaitea/laya-vision@8b318c9' });
    expect(view.laya_base).toMatchObject({ status: 'preparing', job_id: jobs[0]!.id });

    const yaml = readFileSync(configPath, 'utf8');
    expect(yaml).toMatch(/culling_profile:\s+endpoint: this_app\s+model: laya-base/);
    expect(yaml).toMatch(/score_forecast:\s+endpoint: this_app\s+model: laya-base/);
    const db = openLibraryDb(fx.dbPath);
    const pipe = getCurrentPipelineSetting(db).config;
    db.close();
    expect(pipe.culling_profiles_enabled).toBe(true);
    expect(pipe.score_forecast.enabled).toBe(true);

    // Accepting again does not download it twice.
    await send('POST', '/laya-base');
    expect(installJobs()).toHaveLength(1);
  });

  it('leaving Set aside frames out turns culling and the Forecast off', async () => {
    offerLayaBase();
    await send('POST', '/laya-base');
    await send('PUT', '', { capabilities: { cull: false, describe: true, score: true, rediscover: true } });
    const db = openLibraryDb(fx.dbPath);
    const pipe = getCurrentPipelineSetting(db).config;
    db.close();
    expect(pipe.culling_profiles_enabled).toBe(false);
    expect(pipe.score_forecast.enabled).toBe(false);
  });
});

describe('the starting scope', () => {
  it('offers the last week with how many photos it holds, and the choice becomes the run scope', async () => {
    for (let i = 0; i < 5; i++) fx.addImage({ key: `w${i}`, filepath: `/P/Street/IMG_${i}.jpg`, date_taken: daysAgo(2) });
    for (let i = 0; i < 3; i++) fx.addImage({ key: `o${i}`, filepath: `/P/Old/IMG_${i}.jpg`, date_taken: '2019-05-01T10:00:00' });
    const { scopes } = await json<{ scopes: { id: string; photos: number; label: string }[] }>(await send('GET', '/scopes'));
    expect(scopes.find((s) => s.id === 'last_week')).toMatchObject({ photos: 5, label: 'The last week' });
    expect(scopes.find((s) => s.id === 'newest_folder')).toMatchObject({ photos: 5, label: 'Street' });

    await send('PUT', '', { step: 'review', scope_choice: 'last_week' });
    const draft = await json<{ request: { scope: { kind: string; image_keys: string[]; last_days?: number } } }>(
      await createApp().request('/api/review-and-start'),
    );
    expect(draft.request.scope.kind).toBe('selection');
    expect([...draft.request.scope.image_keys].sort()).toEqual(['w0', 'w1', 'w2', 'w3', 'w4']);
    expect(draft.request.scope.last_days).toBe(7);
  });
});

describe('starting and reopening', () => {
  it('starts the first run on the chosen photos and leaves setup', async () => {
    await useAnsweringProvider();
    for (let i = 0; i < 4; i++) fx.addImage({ key: `w${i}`, filepath: `/P/Street/IMG_${i}.jpg`, date_taken: daysAgo(1) });
    fx.addImage({ key: 'old', filepath: '/P/Old/IMG.jpg', date_taken: '2019-05-01T10:00:00' });
    await send('PUT', '', {
      step: 'review',
      capabilities: { cull: false, describe: true, score: false, rediscover: false },
      scope_choice: 'last_week',
    });
    const res = await send('POST', '/start');
    expect(res.status).toBe(201);
    const { job } = await json<{ job: { id: string; type: string; metadata: Record<string, unknown> } }>(res);
    expect(job.type).toBe('batch_describe');
    expect([...(job.metadata['image_keys'] as string[])].sort()).toEqual(['w0', 'w1', 'w2', 'w3']);
    expect(job.metadata['taken_in_last_days']).toBe(7);

    const view = await json<View>(await send('GET'));
    expect(view.active).toBe(false);
    expect(view.state).toMatchObject({ step: 'done', first_run_id: job.id });
  });

  it('reopened, it skips the archive and marks what changed since it opened', async () => {
    await send('POST', '/close');
    const opened = await json<View>(await send('POST', '/reopen', { at: 'capabilities' }));
    expect(opened.active).toBe(true);
    expect(opened.state).toMatchObject({ step: 'capabilities', reopened: true });
    expect(opened.changes).toEqual({ capabilities: false, ai: false, criteria: false, scope: false });

    const changed = await json<View>(
      await send('PUT', '', { capabilities: { cull: true, describe: false, score: true, rediscover: true } }),
    );
    expect(changed.changes).toMatchObject({ capabilities: true, criteria: false });

    const closed = await json<View>(await send('POST', '/close'));
    expect(closed.active).toBe(false);
    expect(closed.state?.reopened).toBe(false);
  });

  it('reopened after a run, the same starting photos chosen again are not marked as changed', async () => {
    await useAnsweringProvider();
    for (let i = 0; i < 4; i++) fx.addImage({ key: `w${i}`, filepath: `/P/Street/IMG_${i}.jpg`, date_taken: daysAgo(1) });
    await send('PUT', '', {
      step: 'review',
      capabilities: { cull: false, describe: true, score: false, rediscover: false },
      scope_choice: 'last_week',
    });
    expect((await send('POST', '/start')).status).toBe(201);

    await send('POST', '/reopen', { at: 'capabilities' });
    await send('PUT', '', { capabilities: { cull: false, describe: true, score: true, rediscover: true }, step: 'ai' });
    const review = await json<View>(await send('PUT', '', { scope_choice: 'last_week', step: 'review' }));
    expect(review.changes).toEqual({ capabilities: true, ai: false, criteria: false, scope: false });

    const other = await json<View>(await send('PUT', '', { scope_choice: 'last_month', step: 'review' }));
    expect(other.changes?.scope).toBe(true);
  });

  it('a library that never went through setup can reopen it with what is set up now', async () => {
    fx.exec("DELETE FROM library_meta WHERE key = 'onboarding'");
    const view = await json<View>(await send('POST', '/reopen', { at: 'ai' }));
    expect(view.state).toMatchObject({ step: 'ai', reopened: true, capabilities: { cull: false } });
  });
});
