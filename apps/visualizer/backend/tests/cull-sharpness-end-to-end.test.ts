/**
 * Sharpness end to end: a photo's frame substance `lap_var`, the sharpness readout, and the verdict
 * row's `filtered_by_signal` when the filter signal is on. No model call — the culling profile and
 * Score forecast stay off; sharpness decides alone.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { decideAndStorePhoto, type CullContext } from '../src/cull/persist.js';
import { readCurrentStages, syncCurrentStages } from '../src/cull/stages.js';
import type { PipelineSettingConfig } from '../src/cull/types.js';
import type { Db } from '../src/db/connection.js';
import { initLibraryDb } from '../src/db/library/bootstrap.js';
import { createPipelineSettingVersion, getCurrentPipelineSetting } from '../src/db/library/cull-pipeline.js';
import { getCullVerdict, insertCullRun } from '../src/db/library/cull-verdicts.js';
import { seedCullingStagesOn } from './helpers/culling-stages.js';
import { factoryForecastQuestions, saveForecastQuestions } from '../src/db/library/score-forecast-questions.js';

const MODEL_IDS = { culling_profile: 'base@1', score_forecast: 'forecast@1' };

let dir: string;
let db: Db;
let runId: number;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-cull-signal-'));
  db = initLibraryDb(join(dir, 'library.db'));
  seedCullingStagesOn(db);
  saveForecastQuestions(db, factoryForecastQuestions(db));
  syncCurrentStages(db, MODEL_IDS);
  runId = insertCullRun(db, { kind: 'job', jobId: null, pipelineSettingVersion: 1 });
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

function context(change: (cfg: PipelineSettingConfig) => PipelineSettingConfig): CullContext {
  createPipelineSettingVersion(db, change(getCurrentPipelineSetting(db).config));
  const pipeline = getCurrentPipelineSetting(db);
  return { stages: readCurrentStages(db).stages, pipeline, scoreForecastAvailable: true };
}

function addPhoto(key: string): void {
  db.prepare("INSERT INTO images (key, filename, filepath) VALUES (?, ?, ?)").run(key, `${key}.jpg`, `/p/${key}.jpg`);
}

function addSubstance(key: string, lapVar: number | null): void {
  db.prepare(
    `INSERT INTO image_frame_substance (image_key, verdict, lap_var, detector_version, judged_at, run_id)
     VALUES (?, 'ok', ?, 'v1', '2026-01-01T00:00:00Z', 1)`,
  ).run(key, lapVar);
}

const withSharpness = (enabled: boolean, threshold = 10) => (cfg: PipelineSettingConfig): PipelineSettingConfig => ({
  ...cfg,
  culling_profiles_enabled: false,
  score_forecast: { ...cfg.score_forecast, enabled: false },
  local_signals: [{ id: 'sharpness', enabled, threshold }],
});

function decide(key: string, ctx: CullContext) {
  return decideAndStorePhoto(db, ctx, { imageKey: key, stored: {}, sentByHand: false, runId });
}

describe('sharpness end to end', () => {
  it('sets a photo aside below the threshold when the signal is on, naming sharpness@v1', () => {
    addPhoto('a');
    addSubstance('a', 5);
    const ctx = context(withSharpness(true));
    const decision = decide('a', ctx);
    expect(decision).toMatchObject({ verdict: 'filtered', filteredBy: null, filteredBySignal: 'sharpness@v1' });
    expect(getCullVerdict(db, 'a')).toMatchObject({ verdict: 'filtered', filtered_by: null, filtered_by_signal: 'sharpness@v1' });
  });

  it('leaves the photo passing when the signal is off (default), whatever the lap_var', () => {
    addPhoto('a');
    addSubstance('a', 5);
    const ctx = context(withSharpness(false));
    expect(decide('a', ctx)).toMatchObject({ verdict: 'passed', filteredBySignal: null });
  });

  it('does not filter a photo with no lap_var at all (not computed)', () => {
    addPhoto('a');
    addSubstance('a', null);
    const ctx = context(withSharpness(true));
    expect(decide('a', ctx)).toMatchObject({ verdict: 'passed', filteredBySignal: null });
  });

  it('never filters a photo sent by hand', () => {
    addPhoto('a');
    addSubstance('a', 5);
    const ctx = context(withSharpness(true));
    const decision = decideAndStorePhoto(db, ctx, { imageKey: 'a', stored: {}, sentByHand: true, runId });
    expect(decision).toMatchObject({ verdict: 'passed', filteredBySignal: null });
  });
});
