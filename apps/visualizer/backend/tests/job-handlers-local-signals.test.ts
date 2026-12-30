/**
 * `batch_cull_local_signals` — the Cull module's run: measures the enabled filter signals over the
 * selected photos, then decides them from those fresh rows and their stored stage answers. No System
 * One model, no endpoint; the culling profile and Score forecast stay off, sharpness decides alone.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { LibraryFixture } from './helpers/library-fixture.js';
import { openLibraryDb } from '../src/db/connection.js';
import { createJob, getJob, initJobsDb } from '../src/db/jobs/jobs.js';
import { JobRunner } from '../src/jobs/runner.js';
import { tick } from '../src/jobs/processor.js';
import { createPipelineSettingVersion, getCurrentPipelineSetting } from '../src/db/library/cull-pipeline.js';
import { BATCH_CULL_LOCAL_SIGNALS_JOB_TYPE } from '../src/jobs/handlers/local-signals.js';
import { JOB_TYPES_BY_NAME } from '../src/jobs/registry.js';

let fx: LibraryFixture;
let dir: string;
let jobsDbPath: string;

/** A 64x64 flat grey JPEG: a featureless frame whose `lap_var` is 0, below the blurred cut. */
async function writeFlatJpeg(name: string): Promise<string> {
  const side = 64;
  const data = Buffer.alloc(side * side, 128);
  const path = join(dir, 'vision', name);
  await sharp(data, { raw: { width: side, height: side, channels: 1 } })
    .jpeg({ quality: 100 })
    .toFile(path);
  return path;
}

function seedImage(key: string, compressedPath: string): void {
  fx.addImage({ key });
  fx.addVisionCache(key, compressedPath);
}

async function withJobsDb<T>(fn: (db: import('../src/db/connection.js').Db) => Promise<T>): Promise<T> {
  const db = initJobsDb(jobsDbPath);
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}

async function runLocalSignals(imageKeys: string[]) {
  return runLocalSignalsWithMetadata({ image_keys: imageKeys });
}

async function runLocalSignalsWithMetadata(metadata: Record<string, unknown>) {
  return withJobsDb(async (db) => {
    const jobId = createJob(db, BATCH_CULL_LOCAL_SIGNALS_JOB_TYPE, metadata);
    await tick(db, new JobRunner(db));
    return getJob(db, jobId)!;
  });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-local-signals-'));
  mkdirSync(join(dir, 'vision'), { recursive: true });
  jobsDbPath = join(dir, 'visualizer.db');
  fx = new LibraryFixture().cullingStagesOn().activate();
  process.env.DATABASE_PATH = jobsDbPath;
});

afterEach(() => {
  delete process.env.DATABASE_PATH;
  fx.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

/** Both System One stages off, sharpness as given: the local signal is the only filter source. */
function setSharpness(enabled: boolean, threshold = 10): void {
  const db = openLibraryDb(fx.dbPath);
  createPipelineSettingVersion(db, {
    ...getCurrentPipelineSetting(db).config,
    culling_profiles_enabled: false,
    score_forecast: { ...getCurrentPipelineSetting(db).config.score_forecast, enabled: false },
    local_signals: [{ id: 'sharpness', enabled, threshold }],
  });
  db.close();
}

describe('batch_cull_local_signals', () => {
  it('measures a flat selection and sets it aside under sharpness, with no System One stage', async () => {
    setSharpness(true);
    await seedImage('flat', await writeFlatJpeg('flat.jpg'));

    const job = await runLocalSignals(['flat']);

    expect(job.status).toBe('completed');
    expect(job.result).toMatchObject({ total: 1, measured: { frame_substance: true } });
    expect(job.result).toMatchObject({ quality: { total: 1, skipped: 0, counts: { blurred: 1 } } });
    expect(fx.query("SELECT verdict, filtered_by_signal FROM cull_verdicts WHERE image_key = 'flat'")[0]).toEqual({
      verdict: 'filtered',
      filtered_by_signal: 'sharpness@v1',
    });
    // The run decided without any model: no culling stage answers were written.
    expect(fx.query('SELECT COUNT(*) AS n FROM cull_stage_answers')[0]?.n).toBe(0);
  });

  it('leaves the photo passing when sharpness is off (default)', async () => {
    setSharpness(false);
    await seedImage('flat', await writeFlatJpeg('flat.jpg'));

    const job = await runLocalSignals(['flat']);

    expect(job.status).toBe('completed');
    expect(fx.query("SELECT verdict, filtered_by_signal FROM cull_verdicts WHERE image_key = 'flat'")[0]).toEqual({
      verdict: 'passed',
      filtered_by_signal: null,
    });
  });

  it('completes with zeros when no photos are selected', async () => {
    setSharpness(true);
    const job = await runLocalSignals([]);
    expect(job.status).toBe('completed');
    expect(job.result).toMatchObject({ total: 0 });
  });

  it('does not ask the processor to build the whole catalog cache before it runs', () => {
    // A selection-scoped run prepares its own photos' previews; the processor must not embed the
    // whole catalog for it.
    expect(JOB_TYPES_BY_NAME.get(BATCH_CULL_LOCAL_SIGNALS_JOB_TYPE)?.needsCatalogCache).toBe(false);
  });

  it('stores the quality pass outcome for the selection and reports it in the result', async () => {
    setSharpness(false);
    await seedImage('flat', await writeFlatJpeg('flat.jpg'));
    const sharpPath = join(dir, 'vision', 'stripes.jpg');
    const width = 64;
    const height = 64;
    const raw = Buffer.alloc(width * height * 3);
    for (let i = 0; i < width * height; i++) {
      const v = i % 2 === 0 ? 30 : 220;
      raw[i * 3] = v;
      raw[i * 3 + 1] = v;
      raw[i * 3 + 2] = v;
    }
    await sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 95 }).toFile(sharpPath);
    fx.addImage({ key: 'stripes' });
    fx.addVisionCache('stripes', sharpPath);

    const job = await runLocalSignals(['stripes', 'flat']);

    expect(job.status).toBe('completed');
    const quality = (job.result as { quality: { total: number; selected_count: number; counts: Record<string, number> } }).quality;
    expect(quality.total).toBe(2);
    expect(quality.counts.blurred).toBe(1);
    const rows = fx.query<{ image_key: string; bucket: string }>(
      'SELECT image_key, bucket FROM cull_quality_results ORDER BY image_key',
    );
    expect(rows).toEqual([
      { image_key: 'flat', bucket: 'blurred' },
      { image_key: 'stripes', bucket: 'selected' },
    ]);
    expect(fx.query('SELECT COUNT(*) AS n FROM cull_quality_runs')[0]?.n).toBe(1);
  });

  it('still completes when a selected photo has no preview to measure', async () => {
    setSharpness(true);
    fx.addImage({ key: 'no-preview' });

    const job = await runLocalSignals(['no-preview']);

    expect(job.status).toBe('completed');
    expect(job.result).toMatchObject({ total: 1 });
  });

  it('runs over every photo a catalog_query names — folder scoped, filters and sort applied', async () => {
    setSharpness(false);
    for (const [key, filepath] of [
      ['in-folder-flat', '/shoots/wedding/first.jpg'],
      ['in-folder-other', '/shoots/wedding/second.jpg'],
      ['elsewhere', '/shoots/other/third.jpg'],
    ] as const) {
      const preview = await writeFlatJpeg(`${key}.jpg`);
      fx.addImage({ key, filepath });
      fx.addVisionCache(key, preview);
    }

    const job = await runLocalSignalsWithMetadata({ catalog_query: { folder: '/shoots/wedding' } });

    expect(job.status).toBe('completed');
    expect(job.result).toMatchObject({ total: 2, quality: { total: 2 } });
    expect(
      fx.query<{ image_key: string }>('SELECT image_key FROM cull_quality_results ORDER BY image_key').map((r) => r.image_key),
    ).toEqual(['in-folder-flat', 'in-folder-other']);
  });

  it('keeps a cull pick filter when the catalog_query names one', async () => {
    setSharpness(false);
    seedImage('sharp', await writeFlatJpeg('sharp.jpg'));
    seedImage('flat', await writeFlatJpeg('flat.jpg'));
    const db = openLibraryDb(fx.dbPath);
    db.prepare(
      "INSERT INTO cull_quality_results (image_key, run_id, bucket, flags_json, sharpness_score, score, rating, keywords_json, reasons_json, computed_at) VALUES ('flat', 1, 'blurred', '{}', 0, 1, 0, '[]', '[]', '2026-01-01T00:00:00+00:00')",
    ).run();
    db.close();

    const job = await runLocalSignalsWithMetadata({ catalog_query: { cull_bucket: 'blurred' } });

    expect(job.status).toBe('completed');
    expect(job.result).toMatchObject({ total: 1, quality: { total: 1 } });
    const rows = fx.query<{ image_key: string }>('SELECT image_key FROM cull_quality_results ORDER BY image_key');
    expect(rows.map((r) => r.image_key)).toEqual(['flat']);
  });

  it('fails with a clear warning when the catalog_query is not understood', async () => {
    const job = await runLocalSignalsWithMetadata({ catalog_query: { sort_by_date: 'sideways' } });

    expect(job.status).toBe('failed');
    expect(job.error).toContain('sort_by_date');
  });
});
