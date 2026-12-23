/**
 * Faces+pose end to end: a photo's `image_face_pose` readout and the verdict row's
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
  dir = mkdtempSync(join(tmpdir(), 'lt-faces-pose-'));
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

function addFacePose(key: string, faceCount: number, maxAbsYaw: number | null): void {
  db.prepare(
    `INSERT INTO image_face_pose (image_key, face_count, max_abs_yaw, detector_version, judged_at)
     VALUES (?, ?, ?, 'yunet-2023mar-v1', '2026-01-01T00:00:00Z')`,
  ).run(key, faceCount, maxAbsYaw);
}

const withFacesPose = (enabled: boolean, threshold = 30) => (cfg: PipelineSettingConfig): PipelineSettingConfig => ({
  ...cfg,
  culling_profiles_enabled: false,
  score_forecast: { ...cfg.score_forecast, enabled: false },
  local_signals: [{ id: 'sharpness', enabled: false, threshold: 10 }, { id: 'faces+pose', enabled, threshold }],
});

function decide(key: string, ctx: CullContext) {
  return decideAndStorePhoto(db, ctx, { imageKey: key, stored: {}, sentByHand: false, runId });
}

describe('faces+pose end to end', () => {
  it('sets a photo aside when a face is turned beyond the cut, naming faces+pose@v1', () => {
    addPhoto('a');
    addFacePose('a', 1, 45);
    const ctx = context(withFacesPose(true));
    const decision = decide('a', ctx);
    expect(decision).toMatchObject({ verdict: 'filtered', filteredBy: null, filteredBySignal: 'faces+pose@v1' });
    expect(getCullVerdict(db, 'a')).toMatchObject({ verdict: 'filtered', filtered_by: null, filtered_by_signal: 'faces+pose@v1' });
  });

  it('leaves the photo passing when the signal is off (default)', () => {
    addPhoto('a');
    addFacePose('a', 1, 45);
    const ctx = context(withFacesPose(false));
    expect(decide('a', ctx)).toMatchObject({ verdict: 'passed', filteredBySignal: null });
  });

  it('never filters a photo with no face', () => {
    addPhoto('a');
    addFacePose('a', 0, null);
    const ctx = context(withFacesPose(true));
    expect(decide('a', ctx)).toMatchObject({ verdict: 'passed', filteredBySignal: null });
  });

  it('never filters a photo with no readout at all (not computed)', () => {
    addPhoto('a');
    const ctx = context(withFacesPose(true));
    expect(decide('a', ctx)).toMatchObject({ verdict: 'passed', filteredBySignal: null });
  });
});
