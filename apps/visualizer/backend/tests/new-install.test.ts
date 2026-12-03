/**
 * Starting on an empty data folder: no config.yaml, no catalog, no library yet.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import {
  ensureLibraryBeforeCatalogChosen,
  invalidateOpenLibraryCache,
  resetCatalogLibraryModuleStateForTests,
} from '../src/catalog-library.js';
import { upgradeLibraryDb } from '../src/api/library-db.js';
import { resolveOpenLibraryPaths } from '../src/open-library.js';

let dataDir: string;
const saved = {
  dataDir: process.env.LT_DATA_DIR,
  config: process.env.LT_CONFIG_YAML,
  library: process.env.LIBRARY_DB,
  jobs: process.env.DATABASE_PATH,
};

function restore(key: string, value: string | undefined): void {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

/** What `server.ts` does before serving: the new-install library, then the upgrade. */
function startServer() {
  ensureLibraryBeforeCatalogChosen();
  upgradeLibraryDb(resolveOpenLibraryPaths().libraryDbPath);
  return createApp();
}

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'lt-new-install-'));
  process.env.LT_DATA_DIR = dataDir;
  process.env.LT_CONFIG_YAML = join(dataDir, 'config.yaml');
  process.env.DATABASE_PATH = join(dataDir, 'visualizer.db');
  delete process.env.LIBRARY_DB;
  resetCatalogLibraryModuleStateForTests();
});

afterEach(() => {
  restore('LT_DATA_DIR', saved.dataDir);
  restore('LT_CONFIG_YAML', saved.config);
  restore('LIBRARY_DB', saved.library);
  restore('DATABASE_PATH', saved.jobs);
  invalidateOpenLibraryCache();
  rmSync(dataDir, { recursive: true, force: true });
});

describe('a new install with no catalog chosen', () => {
  it('reports healthy, so the desktop app opens', async () => {
    const app = startServer();

    const res = await app.request('/api/health');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('loads the setup screen data: no photos and first import not done', async () => {
    const app = startServer();

    const res = await app.request('/api/insights-summary');

    expect(res.status).toBe(200);
    const body = (await res.json()) as { catalog_images: number; first_catalog_import_completed: boolean };
    expect(body.catalog_images).toBe(0);
    expect(body.first_catalog_import_completed).toBe(false);
  });

  it('lets the photographer choose a folder, which then gets its own library', async () => {
    const app = startServer();
    const photos = join(dataDir, 'Photos');
    mkdirSync(photos);

    const res = await app.request('/api/config/catalog', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ catalog_path: photos, change: 'switch' }),
    });

    expect(res.status).toBe(200);
    const opened = resolveOpenLibraryPaths().libraryDbPath;
    expect(opened.startsWith(join(dataDir, 'catalogs'))).toBe(true);
    expect((await app.request('/api/health')).status).toBe(200);
  });

  it('creates nothing when a library is pinned', () => {
    process.env.LIBRARY_DB = join(dataDir, 'pinned.db');

    expect(ensureLibraryBeforeCatalogChosen()).toBeNull();
    expect(existsSync(join(dataDir, 'pinned.db'))).toBe(false);
  });
});
