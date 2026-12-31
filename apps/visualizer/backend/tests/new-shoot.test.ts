/**
 * A new shoot: photos a sync finds after the first import are recorded as new since the last run,
 * offered as a shoot, turned into a Review and start draft with the last run's choices, and no
 * longer new once a run starts. Fixer syncs on its own when nothing else is running.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { openLibraryDb } from '../src/db/connection.js';
import { createJob, getActiveJobs, getJob, initJobsDb, updateJobStatus } from '../src/db/jobs/jobs.js';
import { handleCatalogSync } from '../src/jobs/handlers/catalog.js';
import { JobRunner } from '../src/jobs/runner.js';
import { insertProviderModel } from '../src/db/jobs/provider-models.js';
import { markFirstCatalogImportCompleted } from '../src/db/library/bootstrap.js';
import { readNewPhotos, recordNewPhotos } from '../src/db/library/new-photos.js';
import { libraryWrite } from '../src/db/library/write.js';
import { syncFolderCatalog } from '../src/folder/sync.js';
import { enqueueAutoSyncIfIdle } from '../src/jobs/auto-sync.js';
import { recordStarted, type RequestSource } from '../src/review-and-start/store.js';
import { shootDays, type NewShoot } from '../src/review-and-start/new-shoot.js';
import { DEFAULT_WORK_REQUEST, type WorkRequest } from '../src/review-and-start/request.js';
import { LibraryFixture } from './helpers/library-fixture.js';
import { LOCAL_PROVIDER, writeNewShapeProviders } from './helpers/provider-config.js';

type WorkRequestResponse = { request: WorkRequest; source: RequestSource };

let fx: LibraryFixture;
let dir: string;
let photos: string;
let server: Server | null = null;

const YEAR = new Date().getFullYear();
const SHOOT_DAY = `${YEAR}-10-24`;
const SHOOT_FOLDER = '/Volumes/Photos/Street 4';

const json = async <T>(res: Response): Promise<T> => (await res.json()) as T;
const send = (app: ReturnType<typeof createApp>, method: string, path: string, body?: unknown) =>
  app.request(`/api/review-and-start${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

function withLibrary<T>(fn: (db: ReturnType<typeof openLibraryDb>) => T): T {
  const db = openLibraryDb(fx.dbPath);
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

async function syncFolder(): Promise<void> {
  const db = openLibraryDb(fx.dbPath);
  try {
    await syncFolderCatalog(photos, db, {});
  } finally {
    db.close();
  }
}

function finishFirstImport(): void {
  withLibrary((db) => libraryWrite(db, () => markFirstCatalogImportCompleted(db)));
}

/** 412 photos from Oct 24 found by a sync after the first import, and 30 older ones that were already there. */
function seedNewShoot(): string[] {
  for (let i = 0; i < 30; i++) fx.addImage({ key: `old${i}`, filepath: `/Volumes/Photos/Street 3/IMG_${i}.jpg`, date_taken: `${YEAR}-09-02` });
  const keys: string[] = [];
  for (let i = 0; i < 412; i++) {
    const key = `new${i}`;
    keys.push(key);
    fx.addImage({ key, filepath: `${SHOOT_FOLDER}/IMG_${i}.jpg`, date_taken: `${SHOOT_DAY}T18:${String(i % 60).padStart(2, '0')}:00` });
  }
  finishFirstImport();
  withLibrary((db) => libraryWrite(db, () => recordNewPhotos(db, keys)));
  return keys;
}

async function answeringProvider(): Promise<void> {
  server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ data: [{ id: 'small' }] }));
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const providersPath = join(dir, 'providers.json');
  writeNewShapeProviders(providersPath, {
    providers: {
      local: {
        ...LOCAL_PROVIDER,
        base_url: { from: 'literal', value: `http://127.0.0.1:${(server!.address() as AddressInfo).port}/v1` },
      },
    },
    defaults: { description: { provider: 'local', model: 'small' } },
    fallback_order: ['local'],
  });
  process.env.LT_PROVIDERS_JSON = providersPath;
  const db = initJobsDb(join(dir, 'visualizer.db'));
  insertProviderModel(db, { providerId: 'local', modelId: 'small', modelName: 'Small', origin: 'config', acceptsImages: true, refusedReason: null });
  db.close();
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-new-shoot-'));
  photos = join(dir, 'photos');
  mkdirSync(photos, { recursive: true });
  const configPath = join(dir, 'config.yaml');
  writeFileSync(configPath, `app_models_dir: ${join(dir, 'models')}\ncatalog_path: ${photos}\n`);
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

describe('photos found on sync', () => {
  function addPhoto(name: string): void {
    const path = join(photos, name);
    writeFileSync(path, `bytes-${name}`);
    const taken = new Date(YEAR, 9, 24, 12, 0, 0);
    utimesSync(path, taken, taken);
  }

  it('are not new during the first import, and are new when a later sync adds them', async () => {
    addPhoto('a.jpg');
    addPhoto('b.jpg');
    await syncFolder();
    expect(withLibrary((db) => readNewPhotos(db))).toBeNull();

    finishFirstImport();
    addPhoto('c.jpg');
    addPhoto('d.jpg');
    addPhoto('e.jpg');
    await syncFolder();
    expect(withLibrary((db) => readNewPhotos(db))?.keys).toHaveLength(3);

    const res = await send(createApp(), 'GET', '/new-shoot');
    const { shoot } = await json<{ shoot: NewShoot }>(res);
    expect(shoot).toMatchObject({ count: 3, when: 'Oct 24', folder_name: 'photos' });
  });
});

describe('Home offers the new shoot', () => {
  it('412 photos added since the last run are offered as 412 new photos from Oct 24', async () => {
    seedNewShoot();
    const res = await send(createApp(), 'GET', '/new-shoot');
    expect(res.status).toBe(200);
    const { shoot } = await json<{ shoot: NewShoot }>(res);
    expect(shoot).toMatchObject({
      count: 412,
      when: 'Oct 24',
      first_date: SHOOT_DAY,
      last_date: SHOOT_DAY,
      folder: SHOOT_FOLDER,
      folder_name: 'Street 4',
      label: 'Street 4 · 412 new photos',
    });
  });

  it('offers nothing when no photo was found since the last run', async () => {
    finishFirstImport();
    const { shoot } = await json<{ shoot: NewShoot | null }>(await send(createApp(), 'GET', '/new-shoot'));
    expect(shoot).toBeNull();
    expect((await send(createApp(), 'POST', '/new-shoot')).status).toBe(404);
  });

  it('says the days a shoot spans', () => {
    expect(shootDays('2026-10-24', '2026-10-24', 2026)).toBe('Oct 24');
    expect(shootDays('2026-10-22', '2026-10-24', 2026)).toBe('Oct 22–24');
    expect(shootDays('2026-10-30', '2026-11-02', 2026)).toBe('Oct 30 – Nov 2');
    expect(shootDays('2025-10-24', '2025-10-24', 2026)).toBe('Oct 24, 2025');
    expect(shootDays('2025-12-30', '2026-01-02', 2026)).toBe('Dec 30, 2025 – Jan 2, 2026');
  });
});

describe('accepting the new shoot', () => {
  it('opens Review and start with the shoot as the scope and the last run’s capabilities, criteria and models', async () => {
    await answeringProvider();
    const app = createApp();
    const last: WorkRequest = {
      ...DEFAULT_WORK_REQUEST,
      scope: { kind: 'folder', folder: '/Volumes/Photos/Street 3', date_filter: null, image_keys: null, label: null },
      describe: false,
      score: true,
      perspective_slugs: ['street'],
      model: { provider_id: 'local', model: 'small' },
      max_workers: 2,
    };
    withLibrary((db) => recordStarted(db, last));
    const keys = seedNewShoot();

    const res = await send(app, 'POST', '/new-shoot');
    expect(res.status).toBe(200);
    const body = await json<WorkRequestResponse>(res);
    expect(body.source).toBe('same_as_last');
    expect(body.request.scope).toMatchObject({ kind: 'selection', label: 'Street 4 · 412 new photos' });
    expect(new Set(body.request.scope.image_keys)).toEqual(new Set(keys));
    expect(body.request).toMatchObject({
      describe: false,
      score: true,
      perspective_slugs: ['street'],
      model: { provider_id: 'local', model: 'small' },
      max_workers: 2,
    });

    // Review and start opens with it, and every choice stays changeable.
    const current = await json<WorkRequestResponse>(await send(app, 'GET', ''));
    expect(current.request.scope.image_keys).toHaveLength(412);
    expect(current.source).toBe('same_as_last');
    const changed = { ...current.request, describe: true };
    const saved = await json<WorkRequestResponse>(await send(app, 'PUT', '/draft', changed));
    expect(saved.request.describe).toBe(true);
    expect(saved.request.scope.image_keys).toHaveLength(412);
    expect(saved.source).toBe('draft');
  });

  it('does not redo work or only decide again because the last run did', async () => {
    withLibrary((db) =>
      recordStarted(db, { ...DEFAULT_WORK_REQUEST, redo: { cull: true, describe: false, score: true }, redecide_only: true }),
    );
    seedNewShoot();

    const { request } = await json<WorkRequestResponse>(await send(createApp(), 'POST', '/new-shoot'));
    expect(request.redo).toEqual({ cull: false, describe: false, score: false });
    expect(request.redecide_only).toBe(false);
  });
});

describe('the rest of the archive', () => {
  const lastRun: WorkRequest = {
    ...DEFAULT_WORK_REQUEST,
    scope: { kind: 'selection', folder: null, date_filter: null, image_keys: ['old0'], label: 'The last week' },
    describe: true,
    score: false,
    redo: { cull: false, describe: false, score: true },
    max_workers: 2,
  };

  it('is the last run’s choices on the whole archive, without redoing what is already done', async () => {
    seedNewShoot();
    withLibrary((db) => recordStarted(db, lastRun));

    const res = await send(createApp(), 'POST', '/archive-rest/plan');
    expect(res.status).toBe(200);
    const { request, plan } = await json<{ request: WorkRequest; plan: { photos: number } }>(res);
    expect(request).toMatchObject({ describe: true, score: false, max_workers: 2, scope: { kind: 'all' } });
    expect(request.redo).toEqual({ cull: false, describe: false, score: false });
    expect(plan.photos).toBe(442);
  });

  it('opens Review and start with the same choices as last time until one is changed', async () => {
    seedNewShoot();
    withLibrary((db) => recordStarted(db, lastRun));
    const app = createApp();

    const kept = await json<WorkRequestResponse>(await send(app, 'POST', '/archive-rest'));
    expect(kept.source).toBe('same_as_last');
    expect(kept.request).toMatchObject({ describe: true, max_workers: 2, scope: { kind: 'all' } });
    expect(kept.request.redo.score).toBe(false);

    const saved = await json<WorkRequestResponse>(await send(app, 'PUT', '/draft', { ...kept.request, score: true }));
    expect(saved.source).toBe('draft');
    expect((await json<WorkRequestResponse>(await send(app, 'DELETE', '/draft'))).source).toBe('last');
  });

  it('starting a run means those photos are no longer new', async () => {
    await answeringProvider();
    seedNewShoot();
    const app = createApp();
    const { request } = await json<WorkRequestResponse>(await send(app, 'POST', '/new-shoot'));
    const start = await send(app, 'POST', '/start', { request: { ...request, score: false } });
    expect(start.status).toBe(201);
    const { shoot } = await json<{ shoot: NewShoot | null }>(await send(app, 'GET', '/new-shoot'));
    expect(shoot).toBeNull();
  });
});

describe('sync on its own', () => {
  it('waits for the first import', () => {
    expect(enqueueAutoSyncIfIdle()).toBeNull();
  });

  it('queues a sync of the archive when nothing else is running', () => {
    finishFirstImport();
    const job = enqueueAutoSyncIfIdle();
    expect(job).toMatchObject({ type: 'catalog_sync', metadata: { automatic: true } });
  });

  it('does not queue one while another job is pending or running', () => {
    finishFirstImport();
    const db = initJobsDb(join(dir, 'visualizer.db'));
    const id = createJob(db, 'batch_describe', {});
    updateJobStatus(db, id, 'running');
    expect(getActiveJobs(db)).toHaveLength(1);
    db.close();
    expect(enqueueAutoSyncIfIdle()).toBeNull();
  });

  it('does not queue one when the archive is not there', () => {
    finishFirstImport();
    rmSync(photos, { recursive: true, force: true });
    expect(enqueueAutoSyncIfIdle()).toBeNull();
  });

  it('one that cannot find the archive ends quietly, saying why, rather than failing', async () => {
    finishFirstImport();
    rmSync(photos, { recursive: true, force: true });
    const db = initJobsDb(join(dir, 'visualizer.db'));
    try {
      const automatic = createJob(db, 'catalog_sync', { automatic: true });
      const byHand = createJob(db, 'catalog_sync', {});
      const runner = new JobRunner(db);
      runner.startJob(automatic, 'catalog_sync');
      runner.startJob(byHand, 'catalog_sync');
      await handleCatalogSync(runner, automatic, { automatic: true });
      await handleCatalogSync(runner, byHand, {});
      expect(getJob(db, automatic)).toMatchObject({ status: 'completed', result: { skipped: true } });
      expect(getJob(db, byHand)?.status).toBe('failed');
    } finally {
      db.close();
    }
  });

  // chmod cannot take read access away on Windows, nor from root.
  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'one that cannot read the archive ends quietly, saying why, and leaves its photos present',
    async () => {
      writeFileSync(join(photos, 'IMG_1.jpg'), 'bytes');
      await syncFolder();
      finishFirstImport();
      chmodSync(photos, 0o000);
      const db = initJobsDb(join(dir, 'visualizer.db'));
      try {
        const automatic = createJob(db, 'catalog_sync', { automatic: true });
        const runner = new JobRunner(db);
        runner.startJob(automatic, 'catalog_sync');
        await handleCatalogSync(runner, automatic, { automatic: true });
        const job = getJob(db, automatic);
        expect(job).toMatchObject({ status: 'completed', result: { skipped: true } });
        expect(String((job?.result as { error?: unknown }).error)).toContain(photos);
      } finally {
        chmodSync(photos, 0o755);
        db.close();
      }
      const missing = withLibrary(
        (lib) =>
          lib.prepare('SELECT COUNT(*) AS c FROM images WHERE catalog_missing_since IS NOT NULL').get() as {
            c: number;
          },
      );
      expect(missing.c).toBe(0);
    },
  );
});
