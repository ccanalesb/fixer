/**
 * The quality pass over a selection: analysis reuse from the cache, the run and result rows, the
 * bucket counts, the summary route and the catalog list's quality attachment, filter and sort.
 */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { LibraryFixture } from './helpers/library-fixture.js';
import { openLibraryDb } from '../src/db/connection.js';
import { runQualityCullOverKeys } from '../src/cull/quality/run.js';
import { countQualityByBucket, getLatestQualityRun, loadQualityResults } from '../src/db/library/cull-quality.js';
import { LIBRARY_SCHEMA_VERSION, upgradeLibrarySchema } from '../src/db/library/bootstrap.js';

let fx: LibraryFixture;
let dir: string;
const app = createApp();
const json = async <T>(res: Response): Promise<T> => (await res.json()) as T;

/** A sharp-ish frame: vertical stripes of alternating tone on a mid-grey base. */
async function writeStripedJpeg(name: string, dark = 40, light = 200, width = 128, height = 96): Promise<string> {
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = x % 2 === 0 ? dark : light;
      const i = (y * width + x) * 3;
      raw[i] = v;
      raw[i + 1] = v;
      raw[i + 2] = v;
    }
  }
  const path = join(dir, 'vision', name);
  await sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 95 }).toFile(path);
  return path;
}

async function writeFlatJpeg(name: string): Promise<string> {
  const path = join(dir, 'vision', name);
  await sharp(Buffer.alloc(96 * 96 * 3, 128), { raw: { width: 96, height: 96, channels: 3 } })
    .jpeg({ quality: 95 })
    .toFile(path);
  return path;
}

function seedImage(key: string, previewPath: string, dateTaken: string | null = null): void {
  fx.addImage({ key, date_taken: dateTaken });
  fx.addVisionCache(key, previewPath);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-quality-run-'));
  mkdirSync(join(dir, 'vision'), { recursive: true });
  fx = new LibraryFixture().activate();
});

afterEach(() => {
  fx.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

describe('runQualityCullOverKeys', () => {
  it('analyses the selection, stores outcomes and a run summary, and reports the counts', async () => {
    seedImage('a', await writeStripedJpeg('a.jpg'));
    seedImage('b', await writeFlatJpeg('b.jpg'));
    const db = openLibraryDb(fx.dbPath);
    try {
      const result = await runQualityCullOverKeys(db, ['a', 'b']);
      expect(result).not.toBeNull();
      expect(result!.total).toBe(2);
      expect(result!.skipped).toBe(0);
      expect(result!.counts.blurred).toBe(1);
      // No photo may be blurred and selected at once: the sharp frame takes the one selection.
      expect(result!.selected_count).toBe(1);
      const byKey = new Map(result!.outcomes.map((o) => [o.key, o]));
      expect(byKey.get('a')!.bucket).toBe('selected');
      expect(byKey.get('b')!.bucket).toBe('blurred');

      const run = getLatestQualityRun(db);
      expect(run).toMatchObject({ total: 2, selected_count: 1, skipped: 0 });
      expect(run!.finished_at).not.toBeNull();
      expect(run!.blur_cut).not.toBeNull();
      expect(run!.soft_cut).not.toBeNull();
      expect(countQualityByBucket(db)).toMatchObject({ selected: 1, blurred: 1, unrated: 0 });
      const stored = loadQualityResults(db, ['a', 'b']);
      expect(stored.get('a')!.bucket).toBe('selected');
      expect(JSON.parse(stored.get('b')!.reasons_json)).toContain('bucket: blurred');
      // The cached analyses are kept for the next run.
      expect(db.prepare('SELECT COUNT(*) AS n FROM cull_quality_analyses').get()).toEqual({ n: 2 });
    } finally {
      db.close();
    }
  });

  it('skips a photo with no preview and reports it in skipped', async () => {
    seedImage('a', await writeStripedJpeg('a.jpg'));
    fx.addImage({ key: 'no-preview' });
    const db = openLibraryDb(fx.dbPath);
    try {
      const result = await runQualityCullOverKeys(db, ['a', 'no-preview']);
      expect(result!.total).toBe(1);
      expect(result!.skipped).toBe(1);
    } finally {
      db.close();
    }
  });

  it('reuses the cached analysis on an unchanged preview and re-measures a changed one', async () => {
    seedImage('a', await writeStripedJpeg('a.jpg'));
    const db = openLibraryDb(fx.dbPath);
    try {
      await runQualityCullOverKeys(db, ['a']);
      const read = () =>
        db.prepare('SELECT judged_at, preview_mtime, analysis_json FROM cull_quality_analyses WHERE image_key = ?').get('a') as {
          judged_at: string;
          preview_mtime: number;
          analysis_json: string;
        };
      const first = read();
      await runQualityCullOverKeys(db, ['a']);
      expect(read()).toEqual(first);

      // Replace the preview with a flat frame at a new mtime: the cached analysis is not reused.
      await new Promise((r) => setTimeout(r, 20));
      await writeFlatJpeg('a.jpg');
      const again = await runQualityCullOverKeys(db, ['a']);
      expect(again!.outcomes[0]!.sharpnessScore).toBe(1);
      expect(JSON.parse(read().analysis_json).laplacian).toBe(0);
      expect(read().preview_mtime).not.toBe(first.preview_mtime);
      expect(read().judged_at).not.toBe(first.judged_at);
    } finally {
      db.close();
    }
  });

  it('falls back to the catalog capture time when the preview has no EXIF', async () => {
    seedImage('older', await writeStripedJpeg('older.jpg', 40, 200), '2024-05-06T07:08:09');
    const db = openLibraryDb(fx.dbPath);
    try {
      const result = await runQualityCullOverKeys(db, ['older']);
      expect(result!.outcomes[0]!.duplicateGroupId).toBeNull();
      const row = db.prepare('SELECT date_time_original FROM cull_quality_analyses WHERE image_key = ?').get('older') as {
        date_time_original: string | null;
      };
      // Previews have no EXIF: the capture-time fallback is applied when the album is assembled.
      expect(row.date_time_original).toBeNull();
    } finally {
      db.close();
    }
  });
});

describe('GET /api/cull/quality', () => {
  it('reports no run and zero counts on a fresh library', async () => {
    fx.addImages('a');
    const body = await json<{ last_run: unknown; prefs: Record<string, unknown>; counts: Record<string, number> }>(
      await app.request('/api/cull/quality'),
    );
    expect(body.last_run).toBeNull();
    expect(body.counts).toEqual({ selected: 0, highlights: 0, duplicates: 0, blurred: 0, closed_eyes: 0, maybe: 0, unrated: 0 });
    expect(body.prefs).toEqual({ cull_type: 'auto', category: 'none', ai_threshold: 'standard', ai_threshold_c2t: 25 });
  });

  it('reports the latest run and the bucket counts after a run', async () => {
    seedImage('a', await writeStripedJpeg('a.jpg'));
    seedImage('b', await writeFlatJpeg('b.jpg'));
    const db = openLibraryDb(fx.dbPath);
    try {
      await runQualityCullOverKeys(db, ['a', 'b']);
    } finally {
      db.close();
    }
    const body = await json<{
      last_run: { total: number; selected_count: number; blur_cut: number; soft_cut: number; duplicate_groups: number };
      counts: Record<string, number>;
    }>(await app.request('/api/cull/quality'));
    expect(body.last_run).toMatchObject({
      total: 2,
      selected_count: 1,
      duplicate_groups: 0,
      cull_type: 'auto',
      category: 'none',
    });
    expect(body.counts.selected).toBe(1);
    expect(body.counts.blurred).toBe(1);
  });
});

describe('cull preferences', () => {
  it('reports the defaults and persists a merged patch', async () => {
    fx.addImages('a');
    const initial = await json<{ prefs: Record<string, unknown> }>(
      await app.request('/api/cull/quality/preferences'),
    );
    expect(initial.prefs).toEqual({ cull_type: 'auto', category: 'none', ai_threshold: 'standard', ai_threshold_c2t: 25 });

    const put = await app.request('/api/cull/quality/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cull_type: 'assisted', category: 'weddings' }),
    });
    expect(put.status).toBe(200);
    expect(await json<{ prefs: Record<string, unknown> }>(put)).toEqual({
      prefs: { cull_type: 'assisted', category: 'weddings', ai_threshold: 'standard', ai_threshold_c2t: 25 },
    });

    await app.request('/api/cull/quality/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ai_threshold: 'extreme', ai_threshold_c2t: 40 }),
    });
    const after = await json<{ prefs: Record<string, unknown> }>(await app.request('/api/cull/quality/preferences'));
    expect(after.prefs).toEqual({ cull_type: 'assisted', category: 'weddings', ai_threshold: 'extreme', ai_threshold_c2t: 40 });
    const summary = await json<{ prefs: Record<string, unknown> }>(await app.request('/api/cull/quality'));
    expect(summary.prefs).toEqual(after.prefs);
  });

  it('clamps the target share and rejects unknown choices', async () => {
    fx.addImages('a');
    const low = await app.request('/api/cull/quality/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ai_threshold_c2t: 0 }),
    });
    // A zero target is not a target: it falls back to the default share.
    expect((await json<{ prefs: Record<string, unknown> }>(low)).prefs.ai_threshold_c2t).toBe(25);
    const negative = await app.request('/api/cull/quality/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ai_threshold_c2t: -3 }),
    });
    expect((await json<{ prefs: Record<string, unknown> }>(negative)).prefs.ai_threshold_c2t).toBe(1);
    const high = await app.request('/api/cull/quality/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ai_threshold_c2t: 500 }),
    });
    expect((await json<{ prefs: Record<string, unknown> }>(high)).prefs.ai_threshold_c2t).toBe(99);
    const bad = await app.request('/api/cull/quality/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cull_type: 'turbo' }),
    });
    expect(bad.status).toBe(422);
    const empty = await app.request('/api/cull/quality/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(empty.status).toBe(422);
  });

  it('a run uses the stored mode: manual makes no picks, assisted flags only', async () => {
    seedImage('sharp', await writeStripedJpeg('sharp.jpg'));
    seedImage('flat', await writeFlatJpeg('flat.jpg'));
    const setPrefs = (body: Record<string, unknown>) =>
      app.request('/api/cull/quality/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

    await setPrefs({ cull_type: 'manual' });
    const db = openLibraryDb(fx.dbPath);
    try {
      const manual = await runQualityCullOverKeys(db, ['sharp', 'flat']);
      expect(manual!.selected_count).toBe(0);
      expect(manual!.thresholds.blur).toBeGreaterThan(0);
      expect(manual!.outcomes.every((o) => o.bucket === null && o.rating === 0 && o.keywords.length === 0)).toBe(true);
      expect(countQualityByBucket(db)).toMatchObject({ selected: 0, blurred: 0, unrated: 0 });
      const run = getLatestQualityRun(db);
      expect(JSON.parse(run!.prefs_json).cull_type).toBe('manual');
    } finally {
      db.close();
    }

    await setPrefs({ cull_type: 'assisted' });
    const db2 = openLibraryDb(fx.dbPath);
    try {
      const assisted = await runQualityCullOverKeys(db2, ['sharp', 'flat']);
      expect(assisted!.selected_count).toBe(0);
      const byKey = new Map(assisted!.outcomes.map((o) => [o.key, o]));
      expect(byKey.get('flat')!.bucket).toBe('blurred');
      expect(byKey.get('flat')!.rating).toBe(2);
      expect(byKey.get('sharp')!.bucket).toBeNull();
      expect(byKey.get('sharp')!.selected).toBe(false);
      expect(countQualityByBucket(db2)).toMatchObject({ selected: 0, blurred: 1, unrated: 0 });
    } finally {
      db2.close();
    }

    const summary = await json<{
      last_run: { cull_type: string; selected_count: number };
      counts: Record<string, number>;
    }>(await app.request('/api/cull/quality'));
    expect(summary.last_run).toMatchObject({ cull_type: 'assisted', selected_count: 0 });
    expect(summary.counts.blurred).toBe(1);
  });
});

describe('catalog list quality fields', () => {
  async function runFor(keys: string[]): Promise<void> {
    const db = openLibraryDb(fx.dbPath);
    try {
      await runQualityCullOverKeys(db, keys);
    } finally {
      db.close();
    }
  }

  interface ListBody {
    total: number;
    images: { key: string; quality?: Record<string, unknown> | null }[];
  }

  beforeEach(async () => {
    seedImage('sharp', await writeStripedJpeg('sharp.jpg'));
    seedImage('flat', await writeFlatJpeg('flat.jpg'));
    await runFor(['sharp', 'flat']);
  });

  it('omits quality unless include_quality=true', async () => {
    const plain = await json<ListBody>(await app.request('/api/images/catalog'));
    expect(plain.images.every((i) => i.quality === undefined)).toBe(true);
    const withQuality = await json<ListBody>(await app.request('/api/images/catalog?include_quality=true'));
    const sharpRow = withQuality.images.find((i) => i.key === 'sharp')!;
    expect(sharpRow.quality).toMatchObject({ bucket: 'selected', sharpness: 'sharp' });
    expect(sharpRow.quality).toHaveProperty('score');
    expect(sharpRow.quality).toHaveProperty('reasons');
  });

  it('filters by cull_bucket', async () => {
    const blurred = await json<ListBody>(await app.request('/api/images/catalog?cull_bucket=blurred'));
    expect(blurred.images.map((i) => i.key)).toEqual(['flat']);
    const selected = await json<ListBody>(await app.request('/api/images/catalog?cull_bucket=selected'));
    expect(selected.images.map((i) => i.key)).toEqual(['sharp']);
    const none = await json<ListBody>(await app.request('/api/images/catalog?cull_bucket=highlights'));
    expect(none.total).toBe(0);
  });

  it('sorts by quality score, highest first, with unscored photos last', async () => {
    fx.addImage({ key: 'unscored' });
    const body = await json<ListBody>(await app.request('/api/images/catalog?sort_by_quality=true'));
    expect(body.images.map((i) => i.key)).toEqual(['sharp', 'flat', 'unscored']);
  });
});

describe('schema upgrade to the quality tables', () => {
  it('adds the quality tables to a version 27 library, idempotently', () => {
    fx.addImages('a');
    fx.withDb((db) => {
      db.exec('DROP TABLE cull_quality_results; DROP TABLE cull_quality_runs; DROP TABLE cull_quality_analyses;');
      db.pragma('user_version = 27');
    });
    const db = openLibraryDb(fx.dbPath);
    try {
      upgradeLibrarySchema(db);
      expect(db.pragma('user_version', { simple: true })).toBe(LIBRARY_SCHEMA_VERSION);
      const tables = (
        db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'cull_quality_%' ORDER BY name").all() as {
          name: string;
        }[]
      ).map((r) => r.name);
      expect(tables).toEqual(['cull_quality_analyses', 'cull_quality_results', 'cull_quality_runs']);
      upgradeLibrarySchema(db);
      expect(db.pragma('user_version', { simple: true })).toBe(LIBRARY_SCHEMA_VERSION);
    } finally {
      db.close();
    }
  });

  it('rebuilds the results table so a version 28 library accepts a null pick, keeping its rows', () => {
    fx.addImages('a', 'b');
    fx.withDb((db) => {
      db.exec(`
        DROP TABLE cull_quality_results;
        CREATE TABLE cull_quality_results (
          image_key TEXT PRIMARY KEY,
          run_id INTEGER NOT NULL,
          bucket TEXT NOT NULL
              CHECK (bucket IN ('selected','highlights','duplicates','blurred','closed_eyes','maybe','unrated')),
          flags_json TEXT NOT NULL,
          sharpness_score INTEGER NOT NULL,
          score REAL NOT NULL,
          duplicate_group_id TEXT,
          duplicate_rank INTEGER,
          duplicate_best INTEGER NOT NULL DEFAULT 0,
          duplicate_group_size INTEGER,
          rating INTEGER NOT NULL DEFAULT 0,
          label TEXT,
          keywords_json TEXT NOT NULL DEFAULT '[]',
          reasons_json TEXT NOT NULL DEFAULT '[]',
          computed_at TEXT NOT NULL
        );
        INSERT INTO cull_quality_results
          (image_key, run_id, bucket, flags_json, sharpness_score, score, computed_at)
        VALUES ('a', 1, 'selected', '{}', 3, 80.5, '2026-01-01T00:00:00Z');
      `);
      db.pragma('user_version = 28');
    });
    const db = openLibraryDb(fx.dbPath);
    try {
      upgradeLibrarySchema(db);
      expect(db.pragma('user_version', { simple: true })).toBe(LIBRARY_SCHEMA_VERSION);
      const row = db.prepare('SELECT image_key, bucket, score FROM cull_quality_results').get();
      expect(row).toEqual({ image_key: 'a', bucket: 'selected', score: 80.5 });
      db.prepare(
        "INSERT INTO cull_quality_results (image_key, run_id, bucket, flags_json, sharpness_score, score, computed_at) VALUES ('b', 1, NULL, '{}', 3, 50, '2026-01-01T00:00:00Z')",
      ).run();
      expect(countQualityByBucket(db)).toMatchObject({ selected: 1, unrated: 0 });
    } finally {
      db.close();
    }
  });
});
