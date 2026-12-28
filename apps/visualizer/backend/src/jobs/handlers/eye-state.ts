/**
 * `batch_eye_state` — run FaceAttribNet eye-state detection over the vision cache and persist the
 * eye-state signal's per-photo readout (`image_eye_state`). Mirrors faces+pose's batch driver,
 * without a regression guard: the readout is opt-in default-off and only annotates until the harness
 * ratifies it.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as ort from 'onnxruntime-node';
import type { Db } from '../../db/connection.js';
import { config, loadLibraryConfig } from '../../config.js';
import { listCatalogImagesForFrameSubstance } from '../../db/library/frame-substance.js';
import { getFacePoseRow } from '../../db/library/face-pose.js';
import { upsertEyeStateRows, type EyeStateInput } from '../../db/library/eye-state.js';
import { libraryWrite } from '../../db/library/write.js';
import { detectEyeState } from '../../imaging/eye-state-detector.js';
import type { JobRunner } from '../runner.js';
import { failureSeverityFromError, resolveLibraryDbOrFail, withLibraryDb } from './common.js';

export const EYE_STATE_DETECTOR_VERSION = 'faceattribnet-v1';

/** Rows are flushed and progress reported every this many images. */
const PROGRESS_EVERY = 100;

/** The FaceAttribNet weights file under `signal_models/`. */
export function eyeStateModelPath(signalModelsDir: string): string {
  return join(signalModelsDir, 'face_attrib_net', 'face_attrib_net.onnx');
}

interface EyeStateRunResult {
  total: number;
  eyes_open: number;
  skipped: number;
}

export async function runEyeStateDetection(
  db: Db,
  opts: {
    /** Restrict detection to these catalog keys; absent means the whole catalog. */
    imageKeys?: readonly string[] | null;
    progress?: (pct: number, m: string) => void;
    isCancelled?: () => boolean;
  },
): Promise<EyeStateRunResult | null> {
  const signalModelsDir = loadLibraryConfig(config.LT_CONFIG_YAML).signalModelsDir;
  const modelPath = eyeStateModelPath(signalModelsDir);
  if (!existsSync(modelPath)) {
    throw new Error(
      `The eye-state model is not installed at ${modelPath}. Run node scripts/signal-models/download.mjs.`,
    );
  }
  const catalogRows = listCatalogImagesForFrameSubstance(db, { imageKeys: opts.imageKeys ?? null, staleOnly: false });
  if (catalogRows.length === 0) return { total: 0, eyes_open: 0, skipped: 0 };

  const session = await ort.InferenceSession.create(modelPath, {
    executionProviders: ['cpu'],
    graphOptimizationLevel: 'all',
  });
  try {
    let eyesOpen = 0;
    let skipped = 0;
    let batch: EyeStateInput[] = [];
    const flush = (): void => {
      if (batch.length === 0) return;
      const pending = batch;
      batch = [];
      libraryWrite(db, () => upsertEyeStateRows(db, pending));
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
          opts.progress(5 + Math.trunc((90 * done) / catalogRows.length), `Eye state: ${done}/${catalogRows.length} photos`);
        }
        continue;
      }
      const readout = await detectEyeState(session, row.compressed_path, {
        x: pose.face_x,
        y: pose.face_y,
        w: pose.face_w,
        h: pose.face_h,
      });
      eyesOpen += 1;
      batch.push({
        image_key: row.image_key,
        left_eye_open: readout.leftEyeOpen,
        right_eye_open: readout.rightEyeOpen,
        detector_version: EYE_STATE_DETECTOR_VERSION,
      });

      if (batch.length >= PROGRESS_EVERY) flush();
      if (opts.progress && (done % PROGRESS_EVERY === 0 || done === catalogRows.length)) {
        opts.progress(5 + Math.trunc((90 * done) / catalogRows.length), `Eye state: ${done}/${catalogRows.length} photos`);
      }
    }
    flush();
    return { total: catalogRows.length, eyes_open: eyesOpen, skipped };
  } finally {
    await session.release();
  }
}

export async function handleBatchEyeState(runner: JobRunner, jobId: string): Promise<void> {
  const dbPath = resolveLibraryDbOrFail(runner, jobId);
  if (dbPath === null) return;

  runner.updateProgress(jobId, 3, 'Running eye-state detection over the catalog...');
  try {
    const result = await withLibraryDb(dbPath, (db) =>
      runEyeStateDetection(db, {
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
