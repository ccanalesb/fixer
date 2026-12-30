/**
 * `batch_emotion` — run EmotiEffLib `enet_b0_8` emotion detection over the vision cache and persist
 * the emotion annotation signal's per-photo readout (`image_emotion`). Mirrors eye-state's batch
 * driver, without a regression guard: the readout is an annotation signal and only annotates.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as ort from 'onnxruntime-node';
import type { Db } from '../../db/connection.js';
import { config, loadLibraryConfig } from '../../config.js';
import { listCatalogImagesForFrameSubstance } from '../../db/library/frame-substance.js';
import { getFacePoseRow } from '../../db/library/face-pose.js';
import { upsertEmotionRows, type EmotionInput } from '../../db/library/emotion.js';
import { libraryWrite } from '../../db/library/write.js';
import { detectEmotion } from '../../imaging/emotion-detector.js';
import type { JobRunner } from '../runner.js';
import { failureSeverityFromError, resolveLibraryDbOrFail, withLibraryDb } from './common.js';

export const EMOTION_DETECTOR_VERSION = 'enet-b0-8-afew-v1';

/** Rows are flushed and progress reported every this many images. */
const PROGRESS_EVERY = 100;

/** The EmotiEffLib weights file under `signal_models/`. */
export function emotionModelPath(signalModelsDir: string): string {
  return join(signalModelsDir, 'emotion', 'enet_b0_8_best_afew.onnx');
}

interface EmotionRunResult {
  total: number;
  detected: number;
  skipped: number;
}

export async function runEmotionDetection(db: Db, opts: { progress?: (pct: number, m: string) => void; isCancelled?: () => boolean }): Promise<EmotionRunResult | null> {
  const signalModelsDir = loadLibraryConfig(config.LT_CONFIG_YAML).signalModelsDir;
  const modelPath = emotionModelPath(signalModelsDir);
  if (!existsSync(modelPath)) {
    throw new Error(
      `The emotion model is not installed at ${modelPath}. Run node scripts/signal-models/download.mjs.`,
    );
  }
  const catalogRows = listCatalogImagesForFrameSubstance(db, { imageKeys: null, staleOnly: false });
  if (catalogRows.length === 0) return { total: 0, detected: 0, skipped: 0 };

  const session = await ort.InferenceSession.create(modelPath, {
    executionProviders: ['cpu'],
    graphOptimizationLevel: 'all',
  });
  try {
    let detected = 0;
    let skipped = 0;
    let batch: EmotionInput[] = [];
    const flush = (): void => {
      if (batch.length === 0) return;
      const pending = batch;
      batch = [];
      libraryWrite(db, () => upsertEmotionRows(db, pending));
    };

    for (const [i, row] of catalogRows.entries()) {
      if (opts.isCancelled?.()) return null;
      const done = i + 1;
      const pose = getFacePoseRow(db, row.image_key);
      if (
        pose === null ||
        pose.face_count === null ||
        pose.face_count === undefined ||
        pose.face_x === null ||
        pose.face_y === null ||
        pose.face_w === null ||
        pose.face_h === null ||
        !row.compressed_path
      ) {
        skipped += 1;
        if (opts.progress && (done % PROGRESS_EVERY === 0 || done === catalogRows.length)) {
          opts.progress(5 + Math.trunc((90 * done) / catalogRows.length), `Emotion: ${done}/${catalogRows.length} photos`);
        }
        continue;
      }
      const readout = await detectEmotion(session, row.compressed_path, {
        x: pose.face_x,
        y: pose.face_y,
        w: pose.face_w,
        h: pose.face_h,
      });
      detected += 1;
      batch.push({
        image_key: row.image_key,
        dominant: readout.dominant,
        dominant_prob: readout[readout.dominant],
        anger: readout.anger,
        contempt: readout.contempt,
        disgust: readout.disgust,
        fear: readout.fear,
        happiness: readout.happiness,
        neutral: readout.neutral,
        sadness: readout.sadness,
        surprise: readout.surprise,
        detector_version: EMOTION_DETECTOR_VERSION,
      });

      if (batch.length >= PROGRESS_EVERY) flush();
      if (opts.progress && (done % PROGRESS_EVERY === 0 || done === catalogRows.length)) {
        opts.progress(5 + Math.trunc((90 * done) / catalogRows.length), `Emotion: ${done}/${catalogRows.length} photos`);
      }
    }
    flush();
    return { total: catalogRows.length, detected, skipped };
  } finally {
    await session.release();
  }
}

export async function handleBatchEmotion(runner: JobRunner, jobId: string): Promise<void> {
  const dbPath = resolveLibraryDbOrFail(runner, jobId);
  if (dbPath === null) return;

  runner.updateProgress(jobId, 3, 'Running emotion detection over the catalog...');
  try {
    const result = await withLibraryDb(dbPath, (db) =>
      runEmotionDetection(db, {
        progress: (pct, m) => runner.updateProgress(jobId, pct, m),
        isCancelled: () => runner.isCancelled(jobId),
      }),
    );
    if (result === null) {
      runner.finalizeCancelled(jobId);
      return;
    }
    runner.completeJob(jobId, result);
  } catch (e) {
    runner.failJob(jobId, e instanceof Error ? e.message : String(e), failureSeverityFromError(e));
  }
}
