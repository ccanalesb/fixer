/**
 * The Cull pick as a local signal: the stored quality pick read back as a decide readout, the
 * cull-not-selected signal off by default, and the v29→v30 setting upgrade that adds its block to an
 * existing library.
 */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LibraryFixture } from './helpers/library-fixture.js';
import { openLibraryDb, type Db } from '../src/db/connection.js';
import { decideAndStorePhoto, type CullContext } from '../src/cull/persist.js';
import { readCurrentStages } from '../src/cull/stages.js';
import { createPipelineSettingVersion, getCurrentPipelineSetting } from '../src/db/library/cull-pipeline.js';
import { getCullVerdict, insertCullRun } from '../src/db/library/cull-verdicts.js';
import { cullPickReadout } from '../src/db/library/cull-signal.js';
import { upgradeLibrarySchema } from '../src/db/library/bootstrap.js';

let fx: LibraryFixture;
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-cull-signal-'));
  mkdirSync(join(dir, 'vision'), { recursive: true });
  fx = new LibraryFixture().cullingStagesOn().activate();
});

afterEach(() => {
  fx.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

function addPhotoWithPreview(key: string, previewPath: string, compressedAt = '2025-01-01T00:00:00Z'): void {
  fx.addImage({ key });
  const db = openLibraryDb(fx.dbPath);
  db.prepare(
    "INSERT INTO vision_cache (key, compressed_path, phash, compressed_at, original_mtime) VALUES (?, ?, NULL, ?, 12345.0)",
  ).run(key, previewPath, compressedAt);
  db.close();
}

function seedQuality(key: string, bucket: string | null = 'selected'): void {
  const db = openLibraryDb(fx.dbPath);
  db.prepare(
    `INSERT INTO cull_quality_results
       (image_key, run_id, bucket, flags_json, sharpness_score, score, duplicate_group_id, duplicate_rank,
        duplicate_best, duplicate_group_size, rating, label, keywords_json, reasons_json, computed_at)
     VALUES (?, 1, ?, '{}', 3, 80, NULL, NULL, 0, NULL, 0, NULL, '[]', '[]', '2026-01-01T00:00:00Z')`,
  ).run(key, bucket);
  db.close();
}

function withDb<T>(fn: (db: Db) => T): T {
  const db = openLibraryDb(fx.dbPath);
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

function withPick(cfg: import('../src/cull/types.js').PipelineSettingConfig, enabled: boolean) {
  return {
    ...cfg,
    local_signals: cfg.local_signals?.map((b) => (b.id === 'cull-not-selected' ? { ...b, enabled } : b)),
  };
}

function decide(key: string, pickOn = false) {
  return withDb((db) => {
    createPipelineSettingVersion(db, withPick(getCurrentPipelineSetting(db).config, pickOn));
    const pipeline = getCurrentPipelineSetting(db);
    const runId = insertCullRun(db, { kind: 'job', jobId: null, pipelineSettingVersion: pipeline.version });
    const ctx: CullContext = { stages: readCurrentStages(db).stages, pipeline, scoreForecastAvailable: false };
    return decideAndStorePhoto(db, ctx, { imageKey: key, stored: {}, sentByHand: false, runId });
  });
}

describe('cullPickReadout', () => {
  it('is present with the stored pick', () => {
    fx.addImage({ key: 'a' });
    seedQuality('a', 'duplicates');
    expect(withDb((db) => cullPickReadout(db, 'a'))).toEqual({ state: 'present', bucket: 'duplicates' });
  });

  it('keeps a pick of none as a present outcome with no pick', () => {
    fx.addImage({ key: 'none' });
    seedQuality('none', null);
    expect(withDb((db) => cullPickReadout(db, 'none'))).toEqual({ state: 'present', bucket: null });
  });

  it('is stale when the preview was rebuilt after Cull checked the photo, and not_computed with no row', () => {
    const preview = join(dir, 'vision', 'stale.jpg');
    addPhotoWithPreview('stale', preview, '2026-06-01T00:00:00Z');
    seedQuality('stale', 'unrated');
    fx.addImage({ key: 'never' });
    expect(withDb((db) => cullPickReadout(db, 'stale'))).toEqual({ state: 'stale', bucket: 'unrated' });
    expect(withDb((db) => cullPickReadout(db, 'never'))).toEqual({ state: 'not_computed', bucket: null });
  });
});

describe('the Cull pick signal in decide', () => {
  it('is off by default: a photo Cull did not pick still passes', () => {
    fx.addImage({ key: 'a' });
    seedQuality('a', 'unrated');
    expect(decide('a', false)).toMatchObject({ verdict: 'passed', filteredBySignal: null });
  });

  it('sets a photo aside under cull-not-selected@v1 when its switch is turned on', () => {
    fx.addImage({ key: 'a' });
    seedQuality('a', 'unrated');
    const d = decide('a', true);
    expect(d).toMatchObject({ verdict: 'filtered', filteredBy: null, filteredBySignal: 'cull-not-selected@v1' });
    expect(withDb((db) => getCullVerdict(db, 'a'))).toMatchObject({
      verdict: 'filtered',
      filtered_by: null,
      filtered_by_signal: 'cull-not-selected@v1',
    });
  });

  it('keeps a pick and a photo with no pick, and a photo Cull never checked', () => {
    fx.addImage({ key: 'picked' });
    fx.addImage({ key: 'none' });
    fx.addImage({ key: 'never' });
    seedQuality('picked', 'selected');
    seedQuality('none', null);
    expect(decide('picked', true)).toMatchObject({ verdict: 'passed', filteredBySignal: null });
    expect(decide('none', true)).toMatchObject({ verdict: 'passed', filteredBySignal: null });
    expect(decide('never', true)).toMatchObject({ verdict: 'passed', filteredBySignal: null });
  });

  it('leaves a photo sent by hand passed', () => {
    fx.addImage({ key: 'hand' });
    seedQuality('hand', 'unrated');
    const d = withDb((db) => {
      createPipelineSettingVersion(db, withPick(getCurrentPipelineSetting(db).config, true));
      const pipeline = getCurrentPipelineSetting(db);
      const runId = insertCullRun(db, { kind: 'job', jobId: null, pipelineSettingVersion: pipeline.version });
      const ctx: CullContext = { stages: readCurrentStages(db).stages, pipeline, scoreForecastAvailable: false };
      return decideAndStorePhoto(db, ctx, { imageKey: 'hand', stored: {}, sentByHand: true, runId });
    });
    expect(d).toMatchObject({ verdict: 'passed', filteredBySignal: null });
  });
});

describe('schema v30: the Cull pick block on an existing setting', () => {
  function downgradeTo29(): void {
    fx.withDb((db) => {
      const cfg = getCurrentPipelineSetting(db).config;
      createPipelineSettingVersion(db, {
        ...cfg,
        local_signals: [
          { id: 'sharpness', enabled: true, threshold: 20 },
          { id: 'faces+pose', enabled: false, threshold: 30 },
          { id: 'eye state', enabled: false, threshold: 0.5 },
        ],
      });
      db.pragma('user_version = 29');
    });
  }

  it('adds the Cull pick off, keeping the existing switches and thresholds', () => {
    fx.addImages('a');
    downgradeTo29();
    withDb((db) => upgradeLibrarySchema(db));
    const after = withDb((db) => getCurrentPipelineSetting(db));
    expect(after.config.local_signals).toEqual([
      { id: 'sharpness', enabled: true, threshold: 20 },
      { id: 'faces+pose', enabled: false, threshold: 30 },
      { id: 'eye state', enabled: false, threshold: 0.5 },
      { id: 'cull-not-selected', enabled: false },
    ]);
  });

  it('gives a setting with no local_signals array every block', () => {
    fx.addImages('a');
    fx.withDb((db) => {
      const cfg = getCurrentPipelineSetting(db).config;
      const { local_signals: _, ...rest } = cfg;
      createPipelineSettingVersion(db, rest);
      db.pragma('user_version = 29');
    });
    withDb((db) => upgradeLibrarySchema(db));
    expect(withDb((db) => getCurrentPipelineSetting(db).config.local_signals)).toEqual([
      { id: 'sharpness', enabled: false, threshold: 10 },
      { id: 'faces+pose', enabled: false, threshold: 30 },
      { id: 'eye state', enabled: false, threshold: 0.5 },
      { id: 'cull-not-selected', enabled: false },
    ]);
  });

  it('is idempotent', () => {
    fx.addImages('a');
    downgradeTo29();
    withDb((db) => upgradeLibrarySchema(db));
    const first = withDb((db) => getCurrentPipelineSetting(db));
    withDb((db) => upgradeLibrarySchema(db));
    expect(withDb((db) => getCurrentPipelineSetting(db))).toEqual(first);
  });
});
