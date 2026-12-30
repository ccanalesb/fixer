/**
 * `batch_faces_pose` — run YuNet face detection over the vision cache and persist the faces+pose
 * signal's per-photo readout (`image_face_pose`). Mirrors frame substance's batch driver, without a
 * regression guard: the readout is opt-in default-off and only annotates until the harness ratifies it.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as ort from 'onnxruntime-node';
import type { Db } from '../../db/connection.js';
import { config, loadLibraryConfig } from '../../config.js';
import { listCatalogImagesForFrameSubstance } from '../../db/library/frame-substance.js';
import { upsertFacePoseRows, type FacePoseInput } from '../../db/library/face-pose.js';
import { libraryWrite } from '../../db/library/write.js';
import { detectFacesPose } from '../../imaging/faces-pose-detector.js';
import type { JobRunner } from '../runner.js';
import { failureSeverityFromError, resolveLibraryDbOrFail, withLibraryDb } from './common.js';

export const FACES_POSE_DETECTOR_VERSION = 'yunet-2023mar-v1';

/** Rows are flushed and progress reported every this many images. */
const PROGRESS_EVERY = 100;

/** The YuNet weights file under `signal_models/`. */
export function yunetModelPath(signalModelsDir: string): string {
  return join(signalModelsDir, 'yunet', 'face_detection_yunet_2023mar.onnx');
}

interface FacesPoseRunResult {
  total: number;
  faces_detected: number;
  face_count_0: number;
}

export async function runFacesPoseDetection(
  db: Db,
  opts: {
    /** Restrict detection to these catalog keys; absent means the whole catalog. */
    imageKeys?: readonly string[] | null;
    progress?: (pct: number, m: string) => void;
    isCancelled?: () => boolean;
  },
): Promise<FacesPoseRunResult | null> {
  const signalModelsDir = loadLibraryConfig(config.LT_CONFIG_YAML).signalModelsDir;
  const modelPath = yunetModelPath(signalModelsDir);
  if (!existsSync(modelPath)) {
    throw new Error(
      `The faces+pose model is not installed at ${modelPath}. Run node scripts/signal-models/download.mjs.`,
    );
  }
  const catalogRows = listCatalogImagesForFrameSubstance(db, { imageKeys: opts.imageKeys ?? null, staleOnly: false });
  if (catalogRows.length === 0) return { total: 0, faces_detected: 0, face_count_0: 0 };

  const session = await ort.InferenceSession.create(modelPath, {
    executionProviders: ['cpu'],
    graphOptimizationLevel: 'all',
  });
  try {
    let facesDetected = 0;
    let faceCount0 = 0;
    let batch: FacePoseInput[] = [];
    const flush = (): void => {
      if (batch.length === 0) return;
      const pending = batch;
      batch = [];
      libraryWrite(db, () => upsertFacePoseRows(db, pending));
    };

    for (const [i, row] of catalogRows.entries()) {
      if (opts.isCancelled?.()) return null;
      if (!row.compressed_path) continue;
      const readout = await detectFacesPose(session, row.compressed_path);
      facesDetected += readout.faceCount;
      if (readout.faceCount === 0) faceCount0 += 1;
      batch.push({
        image_key: row.image_key,
        face_count: readout.faceCount,
        max_abs_yaw: readout.maxAbsYaw,
        dominant_box: readout.dominantBox,
        detector_version: FACES_POSE_DETECTOR_VERSION,
      });

      const done = i + 1;
      if (batch.length >= PROGRESS_EVERY) flush();
      if (opts.progress && (done % PROGRESS_EVERY === 0 || done === catalogRows.length)) {
        opts.progress(5 + Math.trunc((90 * done) / catalogRows.length), `Faces & pose: ${done}/${catalogRows.length} photos`);
      }
    }
    flush();
    return { total: catalogRows.length, faces_detected: facesDetected, face_count_0: faceCount0 };
  } finally {
    await session.release();
  }
}

export async function handleBatchFacesPose(runner: JobRunner, jobId: string): Promise<void> {
  const dbPath = resolveLibraryDbOrFail(runner, jobId);
  if (dbPath === null) return;

  runner.updateProgress(jobId, 3, 'Running face detection over the catalog...');
  try {
    const result = await withLibraryDb(dbPath, (db) =>
      runFacesPoseDetection(db, {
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
