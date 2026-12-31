/**
 * `/api/app-models`: the models installed in this app with their conversion jobs, adding one, and the
 * folder dialog. Jobs go to a temp `visualizer.db`; nothing is converted here (see app-model-install.test.ts).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';
import { createApp } from '../src/app.js';
import { getJob, initJobsDb } from '../src/db/jobs/jobs.js';
import { THIS_APP_MODELS_YAML, writeFakeAppModels } from './helpers/fake-app-models.js';

let dir: string;
let modelsDir: string;
const app = createApp();
const json = async <T>(res: Response): Promise<T> => (await res.json()) as T;
const add = (source: unknown) =>
  app.request('/api/app-models', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source }),
  });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-app-models-'));
  modelsDir = join(dir, 'models');
  writeFileSync(join(dir, 'config.yaml'), `app_models_dir: ${modelsDir}\n`);
  process.env.LT_CONFIG_YAML = join(dir, 'config.yaml');
  process.env.DATABASE_PATH = join(dir, 'visualizer.db');
});

afterEach(() => {
  delete process.env.LT_CONFIG_YAML;
  delete process.env.DATABASE_PATH;
  rmSync(dir, { recursive: true, force: true });
});

type Listed = { models: Record<string, unknown>[] };

describe('GET /api/app-models', () => {
  it('lists nothing on a new install, and says whether the backend can open a folder dialog', async () => {
    const res = await app.request('/api/app-models');
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ models: [], picker_available: process.platform === 'darwin' });
  });

  it('lists the installed models with their source and revision, and what removing each would do', async () => {
    writeFakeAppModels(modelsDir);
    const body = await json<Listed>(await app.request('/api/app-models'));
    expect(body.models).toEqual([
      {
        name: 'culling-model',
        source: 'owner/vision-model',
        revision: '8b318c99d7ad3ce19c24369263463882eada9d1e',
        status: 'ready',
        job_id: null,
        vision_from: null,
        kind: 'onnx',
        size_bytes: expect.any(Number),
        dependents: ['forecast-model'],
      },
      {
        name: 'forecast-model',
        source: '/somewhere/best',
        revision: null,
        status: 'ready',
        job_id: null,
        vision_from: 'culling-model',
        kind: 'onnx',
        size_bytes: expect.any(Number),
        dependents: [],
      },
    ]);
  });
});

describe('POST /api/app-models', () => {
  it('queues the conversion job and lists the model as converting', async () => {
    const res = await add('owner/vision-model');
    expect(res.status).toBe(200);
    const { name, job_id } = await json<{ name: string; job_id: string }>(res);
    expect(name).toBe('vision-model');
    const db = initJobsDb(join(dir, 'visualizer.db'));
    try {
      expect(getJob(db, job_id)).toMatchObject({ type: 'app_model_install', status: 'pending' });
    } finally {
      db.close();
    }
    const body = await json<Listed>(await app.request('/api/app-models'));
    expect(body.models).toEqual([
      {
        name: 'vision-model',
        source: 'owner/vision-model',
        revision: null,
        status: 'converting',
        job_id,
        vision_from: null,
        kind: null,
        size_bytes: 0,
        dependents: [],
      },
    ]);
  });

  it('names a folder after it, and a name taken by an installed model gets -2', async () => {
    writeFakeAppModels(modelsDir);
    const best = join(dir, 'my-run', 'best');
    mkdirSync(best, { recursive: true });
    expect(await json(await add(best))).toMatchObject({ name: 'my-run-best' });
    expect(await json(await add('owner/culling-model@8b318c9'))).toMatchObject({ name: 'culling-model-2' });
  });

  it('refuses what is not a folder or a Hugging Face id (400), and a source already converting (409)', async () => {
    let res = await add(join(dir, 'nowhere'));
    expect(res.status).toBe(400);
    expect(await json(res)).toEqual({ error: `No folder at ${join(dir, 'nowhere')}` });
    expect((await add('vision')).status).toBe(400);
    expect((await add(42)).status).toBe(422);
    expect((await add('owner/vision-model')).status).toBe(200);
    res = await add('owner/vision-model');
    expect(res.status).toBe(409);
    expect(await json(res)).toEqual({ error: 'Already converting as vision-model' });
  });
});

// Opening the dialog for real would block the suite on a human, so the only
// branch testable here is the one where there is no dialog to open.
describe('POST /api/app-models/pick', () => {
  it('answers 501 on a platform without a native dialog', async () => {
    const real = process.platform;
    Object.defineProperty(process, 'platform', { value: 'linux', configurable: true });
    try {
      const res = await app.request('/api/app-models/pick', { method: 'POST' });
      expect(res.status).toBe(501);
    } finally {
      Object.defineProperty(process, 'platform', { value: real, configurable: true });
    }
  });
});

describe('DELETE /api/app-models/{name}', () => {
  const remove = (name: string) => app.request(`/api/app-models/${encodeURIComponent(name)}`, { method: 'DELETE' });
  const config = (body: string) => writeFileSync(join(dir, 'config.yaml'), `app_models_dir: ${modelsDir}\n${body}`);

  it('removes an installed model’s folder and clears it from the stages that used it', async () => {
    writeFakeAppModels(modelsDir);
    config(THIS_APP_MODELS_YAML);
    const res = await remove('forecast-model');
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ deleted: true, cancelled_job: null, stages_cleared: ['Score forecast'] });
    expect(existsSync(join(modelsDir, 'forecast-model'))).toBe(false);
    const yaml = parse(readFileSync(join(dir, 'config.yaml'), 'utf8')) as {
      culling_models: Record<string, { endpoint: string; model: string }>;
    };
    expect(yaml.culling_models.culling_profile).toEqual({ endpoint: 'this_app', model: 'culling-model' });
    expect(yaml.culling_models.score_forecast).toEqual({ endpoint: 'this_app', model: '' });
    const body = await json<Listed>(await app.request('/api/app-models'));
    expect(body.models.map((m) => m.name)).toEqual(['culling-model']);
  });

  it('refuses while another installed model reads its vision tower, and leaves it in place', async () => {
    writeFakeAppModels(modelsDir);
    const res = await remove('culling-model');
    expect(res.status).toBe(409);
    expect(await json(res)).toEqual({
      error: 'culling-model cannot be removed while forecast-model reads its vision tower from it. Remove forecast-model first.',
    });
    expect(existsSync(join(modelsDir, 'culling-model'))).toBe(true);
  });

  it('answers 404 for an unknown model or a dot directory', async () => {
    writeFakeAppModels(modelsDir);
    mkdirSync(join(modelsDir, '.install-slow'), { recursive: true });
    for (const name of ['nope', '.install-slow']) {
      const res = await remove(name);
      expect(res.status, name).toBe(404);
      expect(await json(res)).toEqual({ error: `${name} is not a model in this app` });
    }
    expect(readdirSync(modelsDir).sort()).toEqual(['.install-slow', 'culling-model', 'forecast-model']);
  });

  it('removing a model that is still converting cancels its job and removes the partial install', async () => {
    const res = await add('owner/vision-model');
    const { name, job_id } = await json<{ name: string; job_id: string }>(res);
    mkdirSync(join(modelsDir, '.install-vision-model'), { recursive: true });
    const del = await remove(name);
    expect(del.status).toBe(200);
    expect(await json(del)).toEqual({ deleted: true, cancelled_job: job_id, stages_cleared: [] });
    const db = initJobsDb(join(dir, 'visualizer.db'));
    try {
      expect(getJob(db, job_id)?.status).toBe('cancelled');
    } finally {
      db.close();
    }
    expect(existsSync(join(modelsDir, '.install-vision-model'))).toBe(false);
    const body = await json<Listed>(await app.request('/api/app-models'));
    expect(body.models).toEqual([]);
  });
});
