/**
 * The Cull gallery's per-photo signal readouts: one row per photo reified into the tiers and booleans
 * the gallery's tags draw, from the same per-photo readouts the cull pass uses. No model call — the
 * rows are seeded directly, so sharpness, faces+pose, eye state, aesthetics and emotion all read back
 * with their pipeline-threshold tiers, and ranking annotates with the keepers' 1-based position.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/connection.js';
import { initLibraryDb } from '../src/db/library/bootstrap.js';
import { libraryWrite } from '../src/db/library/write.js';
import { upsertFrameSubstanceVerdicts } from '../src/db/library/frame-substance.js';
import { upsertFacePoseRows } from '../src/db/library/face-pose.js';
import { upsertEyeStateRows } from '../src/db/library/eye-state.js';
import { upsertAestheticsRows } from '../src/db/library/aesthetics.js';
import { upsertEmotionRows } from '../src/db/library/emotion.js';
import { loadSignalReadouts } from '../src/db/library/signal-readouts.js';
import { createPipelineSettingVersion, getCurrentPipelineSetting } from '../src/db/library/cull-pipeline.js';
import type { PipelineSettingConfig } from '../src/cull/types.js';
import { seedCullingStagesOn } from './helpers/culling-stages.js';
import { factoryForecastQuestions, saveForecastQuestions } from '../src/db/library/score-forecast-questions.js';
import { syncCurrentStages } from '../src/cull/stages.js';

const MODEL_IDS = { culling_profile: 'base@1', score_forecast: 'forecast@1' };

let dir: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-signal-readouts-'));
  db = initLibraryDb(join(dir, 'library.db'));
  seedCullingStagesOn(db);
  saveForecastQuestions(db, factoryForecastQuestions(db));
  syncCurrentStages(db, MODEL_IDS);
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

function addPhoto(key: string): void {
  db.prepare('INSERT INTO images (key, filename, filepath) VALUES (?, ?, ?)').run(key, `${key}.jpg`, `/p/${key}.jpg`);
}

function addSubstance(key: string, lapVar: number | null): void {
  libraryWrite(db, () =>
    upsertFrameSubstanceVerdicts(db, [
      { image_key: key, verdict: 'ok', lap_var: lapVar, detector_version: 'v1', run_id: 1 },
    ]),
  );
}

function addFaces(key: string, faceCount: number, maxAbsYaw: number | null): void {
  libraryWrite(db, () =>
    upsertFacePoseRows(db, [
      { image_key: key, face_count: faceCount, max_abs_yaw: maxAbsYaw, dominant_box: null, detector_version: 'v1' },
    ]),
  );
}

function addEyes(key: string, left: number, right: number): void {
  libraryWrite(db, () =>
    upsertEyeStateRows(db, [{ image_key: key, left_eye_open: left, right_eye_open: right, detector_version: 'v1' }]),
  );
}

function addAesthetics(key: string, score: number): void {
  libraryWrite(db, () => upsertAestheticsRows(db, [{ image_key: key, score, detector_version: 'v1' }]));
}

function addEmotion(key: string, dominant: string, prob: number): void {
  libraryWrite(db, () =>
    upsertEmotionRows(db, [
      {
        image_key: key,
        dominant,
        dominant_prob: prob,
        anger: 0, contempt: 0, disgust: 0, fear: 0, happiness: prob, neutral: 0, sadness: 0, surprise: 0,
        detector_version: 'v1',
      },
    ]),
  );
}

function addKeeper(key: string, p8: number): void {
  db.prepare(
    `INSERT INTO cull_verdicts (image_key, verdict, sent_by_hand, pending_stages, pending_reason,
       score_forecast_off, score_forecast_p8, pipeline_setting_version, stage_version_ids, decided_at)
     VALUES (?, 'passed', 0, '[]', '', 0, ?, 1, '[]', '2026-01-01T00:00:00Z')`,
  ).run(key, p8);
}

function setSharpnessThreshold(threshold: number): void {
  createPipelineSettingVersion(db, {
    ...getCurrentPipelineSetting(db).config,
    culling_profiles_enabled: false,
    local_signals: [{ id: 'sharpness', enabled: false, threshold }],
  } satisfies PipelineSettingConfig);
}

describe('loadSignalReadouts', () => {
  it('reads each signal module back with its tier or boolean', () => {
    addPhoto('a');
    addSubstance('a', 5); // below the default 10 blurred cut → blurred
    addFaces('a', 2, 40); // above the default 30 yaw cut → non-frontal
    addEyes('a', 0.2, 0.1); // both below the default 0.5 closed cut → closed
    addAesthetics('a', 7.1);
    addEmotion('a', 'happiness', 0.9);

    const out = loadSignalReadouts(db, ['a']).get('a')!;
    expect(out.sharpness).toMatchObject({ state: 'present', tier: 'blurred', lap_var: 5 });
    expect(out.facesPose).toMatchObject({ state: 'present', face_count: 2, max_abs_yaw: 40, non_frontal: true });
    expect(out.eyeState).toMatchObject({ state: 'present', closed: true });
    expect(out.aesthetics).toMatchObject({ state: 'present', score: 7.1 });
    expect(out.emotion).toMatchObject({ state: 'present', dominant: 'happiness' });
  });

  it('reifies sharpness against the pipeline threshold, not the default', () => {
    setSharpnessThreshold(40);
    addPhoto('b');
    addSubstance('b', 25); // below 40 → blurred under the raised cut
    const out = loadSignalReadouts(db, ['b']).get('b')!;
    expect(out.sharpness.tier).toBe('blurred');
  });

  it('annotates a non-keeper with rank null, and keepers in p8 order', () => {
    addPhoto('keeper1');
    addPhoto('keeper2');
    addPhoto('notkeeper');
    addKeeper('keeper1', 0.9);
    addKeeper('keeper2', 0.5);
    const out = loadSignalReadouts(db, ['keeper1', 'keeper2', 'notkeeper']);
    expect(out.get('keeper1')?.rank).toBe(1);
    expect(out.get('keeper2')?.rank).toBe(2);
    expect(out.get('notkeeper')?.rank).toBeNull();
  });
});
