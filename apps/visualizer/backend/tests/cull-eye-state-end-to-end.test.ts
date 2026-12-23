/**
 * Eye-state end to end: a photo's `image_eye_state` readout and the verdict row's
 * `filtered_by_signal` when the filter signal is on. No model call — the readout is seeded directly.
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
  dir = mkdtempSync(join(tmpdir(), 'lt-eye-state-'));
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

function addEyeState(key: string, leftEyeOpen: number, rightEyeOpen: number): void {
  db.prepare(
    `INSERT INTO image_eye_state (image_key, left_eye_open, right_eye_open, detector_version, judged_at)
     VALUES (?, ?, ?, 'faceattribnet-v1', '2026-01-01T00:00:00Z')`,
  ).run(key, leftEyeOpen, rightEyeOpen);
}

const withEyeState = (enabled: boolean, threshold = 0.5) => (cfg: PipelineSettingConfig): PipelineSettingConfig => ({
  ...cfg,
  culling_profiles_enabled: false,
  score_forecast: { ...cfg.score_forecast, enabled: false },
  local_signals: [
    { id: 'sharpness', enabled: false, threshold: 10 },
    { id: 'faces+pose', enabled: false, threshold: 30 },
    { id: 'eye state', enabled, threshold },
  ],
});

function decide(key: string, ctx: CullContext) {
  return decideAndStorePhoto(db, ctx, { imageKey: key, stored: {}, sentByHand: false, runId });
}

describe('eye-state end to end', () => {
  it('sets a photo aside when both eyes are closed below the cut, naming eye state@v1', () => {
    addPhoto('a');
    addEyeState('a', 0.1, 0.2);
    const ctx = context(withEyeState(true));
    const decision = decide('a', ctx);
    expect(decision).toMatchObject({ verdict: 'filtered', filteredBy: null, filteredBySignal: 'eye state@v1' });
    expect(getCullVerdict(db, 'a')).toMatchObject({ verdict: 'filtered', filtered_by: null, filtered_by_signal: 'eye state@v1' });
  });

  it('leaves the photo passing when one eye is open above the cut', () => {
    addPhoto('a');
    addEyeState('a', 0.9, 0.1);
    const ctx = context(withEyeState(true));
    expect(decide('a', ctx)).toMatchObject({ verdict: 'passed', filteredBySignal: null });
  });

  it('leaves the photo passing when the signal is off (default)', () => {
    addPhoto('a');
    addEyeState('a', 0.1, 0.1);
    const ctx = context(withEyeState(false));
    expect(decide('a', ctx)).toMatchObject({ verdict: 'passed', filteredBySignal: null });
  });

  it('never filters a photo with no readout at all (not computed)', () => {
    addPhoto('a');
    const ctx = context(withEyeState(true));
    expect(decide('a', ctx)).toMatchObject({ verdict: 'passed', filteredBySignal: null });
  });
});
