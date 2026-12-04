/**
 * Config route tests.
 *
 * These routes WRITE `config.yaml`, so every test points `LT_CONFIG_YAML` at a temp
 * file. Without that override the suite would rewrite the user's real config.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, normalize } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { createApp } from '../src/app.js';
import {
  initLibraryDb,
  setLibraryMeta,
} from '../src/db/library/bootstrap.js';
import { CATALOG_PATH_META_KEY, generateCatalogFolderName, resetCatalogLibraryModuleStateForTests } from '../src/catalog-library.js';
import { libraryWrite } from '../src/db/library/write.js';
import { createJob, initJobsDb } from '../src/db/jobs/jobs.js';
import { makeFakeCatalog } from './helpers/fake-catalog.js';
import * as walkModule from '../src/folder/walk.js';

let dir: string;
let cfgPath: string;
let libraryPath: string;
let visualizerDb: string;
const app = createApp();
const json = async <T>(res: Response): Promise<T> => (await res.json()) as T;

const put = (path: string, body: unknown) =>
  app.request(path, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const putCatalog = (catalogPath: string, change: 'update_path' | 'switch') =>
  put('/api/config/catalog', { catalog_path: catalogPath, change });

const postChangePreview = (catalogPath: string) =>
  app.request('/api/config/catalog/change-preview', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ catalog_path: catalogPath }),
  });

const readCfg = (): Record<string, unknown> =>
  parseYaml(readFileSync(cfgPath, 'utf8')) as Record<string, unknown>;

const onMac = process.platform === 'darwin';

/** A library.db whose library_meta records `catalogPath`. */
const seedLibrary = (catalogPath?: string): void => {
  const db = initLibraryDb(libraryPath);
  if (catalogPath) {
    libraryWrite(db, () => setLibraryMeta(db, CATALOG_PATH_META_KEY, catalogPath));
  }
  db.close();
};

const ENV_KEYS = ['LT_CONFIG_YAML', 'LIBRARY_DB', 'LT_DATA_DIR', 'DATABASE_PATH'] as const;
const setupDataDir = process.env.LT_DATA_DIR;
let savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>>;

beforeEach(() => {
  savedEnv = {};
  for (const key of ENV_KEYS) {
    if (process.env[key] !== undefined) savedEnv[key] = process.env[key];
  }
  dir = mkdtempSync(join(tmpdir(), 'lt-cfg-'));
  cfgPath = join(dir, 'config.yaml');
  libraryPath = join(dir, 'library.db');
  visualizerDb = join(dir, 'visualizer.db');
  process.env.LT_CONFIG_YAML = cfgPath;
  process.env.LT_DATA_DIR = dir;
  process.env.DATABASE_PATH = visualizerDb;
  delete process.env.LIBRARY_DB;
  resetCatalogLibraryModuleStateForTests();
});

afterEach(() => {
  // The test setup's isolated LT_DATA_DIR must outlive this file's overrides.
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  rmSync(dir, { recursive: true, force: true });
});

afterAll(() => {
  expect(process.env.LT_DATA_DIR).toBe(setupDataDir);
});

function seedCatalogLibrary(catalogPath: string): void {
  const folderName = generateCatalogFolderName(catalogPath);
  const catalogFolder = join(dir, 'catalogs', folderName);
  mkdirSync(catalogFolder, { recursive: true });
  const dbPath = join(catalogFolder, 'library.db');
  const db = initLibraryDb(dbPath);
  libraryWrite(db, () => setLibraryMeta(db, CATALOG_PATH_META_KEY, catalogPath));
  db.close();
}

describe('GET /api/config/catalog', () => {
  it('reports the raw path, the expanded path, and whether it exists', async () => {
    const lrcat = join(dir, 'My Catalog.lrcat');
    makeFakeCatalog(lrcat, [
      { id: 1, baseName: 'a' },
      { id: 2, baseName: 'b' },
    ]);
    writeFileSync(cfgPath, `catalog_path: ${JSON.stringify(lrcat)}\nworkers: 4\n`);

    const res = await app.request('/api/config/catalog');
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({
      catalog_path: lrcat,
      resolved_path: lrcat,
      exists: true,
      catalog_kind: 'lightroom',
      photo_count: 2,
      folder_count: null,
      unreadable_directories: [],
      picker_available: onMac,
    });
  });

  it('reports exists: false for a configured but missing file', async () => {
    writeFileSync(cfgPath, 'catalog_path: /nope/missing.lrcat\n');
    const body = await json<{ exists: boolean; catalog_path: string }>(
      await app.request('/api/config/catalog'),
    );
    expect(body.exists).toBe(false);
    expect(body.catalog_path).toBe('/nope/missing.lrcat');
  });

  it('returns empty strings when nothing is configured', async () => {
    writeFileSync(cfgPath, 'workers: 4\n');
    expect(await json(await app.request('/api/config/catalog'))).toEqual({
      catalog_path: '',
      resolved_path: '',
      exists: false,
      catalog_kind: 'lightroom',
      photo_count: null,
      folder_count: null,
      unreadable_directories: [],
      picker_available: onMac,
    });
  });

  it('echoes the raw value, keeping ~ unexpanded, and resolves it separately', async () => {
    // The UI edits what the user typed; resolved_path is shown alongside.
    writeFileSync(cfgPath, 'catalog_path: ~/Pictures/Cat.lrcat\n');
    const body = await json<{ catalog_path: string; resolved_path: string }>(
      await app.request('/api/config/catalog'),
    );
    expect(body.catalog_path).toBe('~/Pictures/Cat.lrcat');
    expect(body.resolved_path).not.toContain('~');
    expect(normalize(body.resolved_path)).toBe(normalize(join(homedir(), 'Pictures', 'Cat.lrcat')));
  });

  it('reuses cached folder stats on repeated GET requests', async () => {
    const root = join(dir, 'photos-cache');
    mkdirSync(join(root, '2024'), { recursive: true });
    writeFileSync(join(root, '2024', 'a.jpg'), 'jpg');
    writeFileSync(cfgPath, `catalog_path: ${JSON.stringify(root)}\n`);
    walkModule.invalidateFolderCatalogWalkCache();

    const first = await json<{ photo_count: number }>(await app.request('/api/config/catalog'));
    expect(first.photo_count).toBe(1);

    writeFileSync(join(root, '2024', 'b.jpg'), 'jpg');
    const second = await json<{ photo_count: number }>(await app.request('/api/config/catalog'));
    expect(second.photo_count).toBe(1);

    walkModule.invalidateFolderCatalogWalkCache();
    const third = await json<{ photo_count: number }>(await app.request('/api/config/catalog'));
    expect(third.photo_count).toBe(2);
  });
});

describe('PUT /api/config/catalog', () => {
  it('writes the value and preserves unrelated keys and their order', async () => {
    writeFileSync(cfgPath, 'workers: 7\nvision_model: gemma\ncatalog_path: /old.lrcat\n');
    const lrcat = join(dir, 'new.lrcat');
    writeFileSync(lrcat, 'x');

    const res = await putCatalog(lrcat, 'switch');
    expect(res.status).toBe(200);
    const body = await json<{ catalog_path: string; ok: boolean; change: string }>(res);
    expect(body.catalog_path).toBe(lrcat);
    expect(body.ok).toBe(true);
    expect(body.change).toBe('switch');

    const cfg = readCfg();
    expect(cfg.catalog_path).toBe(lrcat);
    // A rewrite must not drop keys the backend does not understand.
    expect(cfg.workers).toBe(7);
    expect(cfg.vision_model).toBe('gemma');
    expect(Object.keys(cfg)).toEqual(['workers', 'vision_model', 'catalog_path']);
  });

  it('trims surrounding spaces on save', async () => {
    writeFileSync(cfgPath, 'catalog_path: /old.lrcat\n');
    const lrcat = join(dir, 'spaced.lrcat');
    writeFileSync(lrcat, 'x');

    const res = await put('/api/config/catalog', { catalog_path: `  ${lrcat}  `, change: 'switch' });
    expect(res.status).toBe(200);
    expect(readCfg().catalog_path).toBe(lrcat);
  });

  it.each([
    [{ catalog_path: '/nope/missing.lrcat', change: 'switch' }, "Fixer can't find the Lightroom catalog /nope/missing.lrcat. Check the path, or that the drive it is on is connected."],
  ])('rejects %j with a 400', async (body, message) => {
    const res = await put('/api/config/catalog', body);
    expect(res.status).toBe(400);
    expect(await json(res)).toEqual({ error: message });
  });

  it.each([
    [{}, 'a missing field'],
    [{ catalog_path: 5 }, 'a non-string'],
    [{ catalog_path: '/nope/missing.lrcat', extra: 1, change: 'switch' }, 'an unexpected field'],
  ])('answers 422 for %o (%s)', async (body, _why) => {
    // Schema violations return 422, not 400.
    const res = await put('/api/config/catalog', body);
    expect(res.status).toBe(422);
  });

  it('accepts a .LRCAT extension case-insensitively', async () => {
    const lrcat = join(dir, 'Shouty.LRCAT');
    writeFileSync(lrcat, 'x');
    expect((await putCatalog(lrcat, 'switch')).status).toBe(200);
  });

  it('does not write the file when validation fails', async () => {
    writeFileSync(cfgPath, 'catalog_path: /original.lrcat\n');
    await putCatalog('/nope/missing.lrcat', 'switch');
    expect(readCfg().catalog_path).toBe('/original.lrcat');
  });

  it('refuses a different catalog while LIBRARY_DB is pinned', async () => {
    const first = join(dir, 'first.lrcat');
    const second = join(dir, 'second.lrcat');
    writeFileSync(first, 'x');
    writeFileSync(second, 'x');
    seedLibrary(first);
    process.env.LIBRARY_DB = libraryPath;
    writeFileSync(cfgPath, `catalog_path: ${JSON.stringify(first)}\n`);

    const res = await putCatalog(second, 'switch');
    expect(res.status).toBe(400);
    expect(await json(res)).toEqual({ error: 'library pinned by LIBRARY_DB' });
  });

  it('allows the same catalog at a new path while LIBRARY_DB is pinned', async () => {
    const oldPath = join(dir, 'old-name.lrcat');
    const newPath = join(dir, 'moved', 'old-name.lrcat');
    writeFileSync(oldPath, 'x');
    mkdirSync(join(dir, 'moved'), { recursive: true });
    writeFileSync(newPath, 'x');
    seedLibrary(oldPath);
    process.env.LIBRARY_DB = libraryPath;
    writeFileSync(cfgPath, `catalog_path: ${JSON.stringify(oldPath)}\n`);

    const res = await putCatalog(newPath, 'update_path');
    expect(res.status).toBe(200);
    expect(readCfg().catalog_path).toBe(newPath);
  });
});

describe('POST /api/config/catalog/change-preview', () => {
  it('returns unchanged when the resolved path matches the current catalog', async () => {
    const lrcat = join(dir, 'Same.lrcat');
    writeFileSync(lrcat, 'x');
    writeFileSync(cfgPath, `catalog_path: ${JSON.stringify(lrcat)}\n`);
    seedCatalogLibrary(lrcat);

    const res = await postChangePreview(lrcat);
    expect(res.status).toBe(200);
    const body = await json<{ unchanged: boolean; ask_same_or_different: boolean }>(res);
    expect(body.unchanged).toBe(true);
    expect(body.ask_same_or_different).toBe(false);
  });

  it('asks same or different for a new .lrcat with no library yet', async () => {
    const current = join(dir, 'Final-v13.lrcat');
    const next = join(dir, 'Final-v14.lrcat');
    writeFileSync(current, 'x');
    writeFileSync(next, 'x');
    writeFileSync(cfgPath, `catalog_path: ${JSON.stringify(current)}\n`);
    seedCatalogLibrary(current);

    const res = await postChangePreview(next);
    expect(res.status).toBe(200);
    const body = await json<{ ask_same_or_different: boolean; next: { display_name: string } }>(res);
    expect(body.ask_same_or_different).toBe(true);
    expect(body.next.display_name).toBe('Final-v14');
  });

  it('lists active catalog jobs that switching would cancel', async () => {
    const current = join(dir, 'Current.lrcat');
    const next = join(dir, 'Other.lrcat');
    writeFileSync(current, 'x');
    writeFileSync(next, 'x');
    writeFileSync(cfgPath, `catalog_path: ${JSON.stringify(current)}\n`);
    seedCatalogLibrary(current);

    const jobsDb = initJobsDb(visualizerDb);
    const jobId = createJob(jobsDb, 'batch_describe', {});
    jobsDb.close();

    const res = await postChangePreview(next);
    expect(res.status).toBe(200);
    const body = await json<{ jobs_to_cancel: { id: string; type: string; status: string }[] }>(res);
    expect(body.jobs_to_cancel).toEqual([
      { id: jobId, type: 'batch_describe', status: 'pending' },
    ]);
  });

  it('returns 400 when the path does not exist', async () => {
    writeFileSync(cfgPath, 'catalog_path: /old.lrcat\n');
    const res = await postChangePreview('/nope/missing.lrcat');
    expect(res.status).toBe(400);
    expect(await json(res)).toEqual({ error: "Fixer can't find the Lightroom catalog /nope/missing.lrcat. Check the path, or that the drive it is on is connected." });
  });

  it('returns 400 when the folder path does not exist', async () => {
    writeFileSync(cfgPath, 'catalog_path: /old.lrcat\n');
    const res = await postChangePreview('/nope/missing-folder');
    expect(res.status).toBe(400);
    expect(await json(res)).toEqual({ error: "Fixer can't find the folder /nope/missing-folder. Check the path, or that the drive it is on is connected." });
  });
});

// Opening the dialog for real would block the suite on a human, so the only
// branch testable here is the one where there is no dialog to open.
describe('POST /api/config/catalog/pick', () => {
  it('answers 501 on a platform without a native dialog', async () => {
    const real = process.platform;
    Object.defineProperty(process, 'platform', { value: 'linux', configurable: true });
    try {
      const res = await app.request('/api/config/catalog/pick', { method: 'POST' });
      expect(res.status).toBe(501);
      expect(await json(res)).toEqual({
        error: 'Native file dialog is only available on macOS',
      });
    } finally {
      Object.defineProperty(process, 'platform', { value: real, configurable: true });
    }
  });
});

describe('POST /api/config/catalog/pick-folder', () => {
  it('answers 501 on a platform without a native dialog', async () => {
    const real = process.platform;
    Object.defineProperty(process, 'platform', { value: 'linux', configurable: true });
    try {
      const res = await app.request('/api/config/catalog/pick-folder', { method: 'POST' });
      expect(res.status).toBe(501);
      expect(await json(res)).toEqual({
        error: 'Native file dialog is only available on macOS',
      });
    } finally {
      Object.defineProperty(process, 'platform', { value: real, configurable: true });
    }
  });
});

describe('GET /api/config/stack-detection', () => {
  it('returns the configured value', async () => {
    writeFileSync(cfgPath, 'stack_burst_delta_ms: 1500\n');
    expect(await json(await app.request('/api/config/stack-detection'))).toEqual({
      stack_burst_delta_ms: 1500,
    });
  });

  it('falls back to the 2000ms default', async () => {
    writeFileSync(cfgPath, 'workers: 4\n');
    expect(await json(await app.request('/api/config/stack-detection'))).toEqual({
      stack_burst_delta_ms: 2000,
    });
  });
});

describe('PUT /api/config/stack-detection', () => {
  it('writes the value and preserves other keys', async () => {
    writeFileSync(cfgPath, 'workers: 4\n');
    const res = await put('/api/config/stack-detection', { stack_burst_delta_ms: 750 });
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ stack_burst_delta_ms: 750, ok: true });
    expect(readCfg()).toEqual({ workers: 4, stack_burst_delta_ms: 750 });
  });

  it.each([
    [{ stack_burst_delta_ms: 0 }, 'stack_burst_delta_ms must be at least 1'],
    [{ stack_burst_delta_ms: -5 }, 'stack_burst_delta_ms must be at least 1'],
  ])('rejects %j with a 400', async (body, message) => {
    const res = await put('/api/config/stack-detection', body);
    expect(res.status).toBe(400);
    expect(await json(res)).toEqual({ error: message });
  });

  it.each([
    [{}, 'a missing field'],
    [{ stack_burst_delta_ms: 12.5 }, 'a fractional number'],
    [{ stack_burst_delta_ms: '900' }, 'a numeric string'],
    [{ stack_burst_delta_ms: true }, 'a boolean'],
  ])('answers 422 for %o (%s)', async (body, _why) => {
    // Numeric strings and booleans are rejected at schema validation (422); Zod does not
    // coerce them to integers the way the old backend did before its handler-level 400s.
    const res = await put('/api/config/stack-detection', body);
    expect(res.status).toBe(422);
    // Nothing reached the writer: the file is not even created.
    expect(existsSync(cfgPath)).toBe(false);
  });

  it('accepts the minimum of 1', async () => {
    writeFileSync(cfgPath, '');
    const res = await put('/api/config/stack-detection', { stack_burst_delta_ms: 1 });
    expect(res.status).toBe(200);
    expect(readCfg().stack_burst_delta_ms).toBe(1);
  });

  it('creates config.yaml when it does not exist yet', async () => {
    const res = await put('/api/config/stack-detection', { stack_burst_delta_ms: 1234 });
    expect(res.status).toBe(200);
    expect(readCfg().stack_burst_delta_ms).toBe(1234);
  });
});
