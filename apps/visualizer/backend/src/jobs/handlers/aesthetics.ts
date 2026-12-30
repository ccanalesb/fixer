/**
 * `batch_aesthetics` — run CLIP ViT-L/14 + LAION `AestheticsPredictorV2Linear` aesthetics scoring
 * over the vision cache and persist the aesthetics annotation signal's per-photo readout
 * (`image_aesthetics`). Mirrors emotion's batch driver, without a face crop or a regression guard:
 * the readout is an annotation signal and only annotates.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../../db/connection.js';
import { config, loadLibraryConfig } from '../../config.js';
import { listCatalogImagesForFrameSubstance } from '../../db/library/frame-substance.js';
import { upsertAestheticsRows, type AestheticsInput } from '../../db/library/aesthetics.js';
import { libraryWrite } from '../../db/library/write.js';
import { detectAesthetics, loadHeadSession } from '../../imaging/aesthetics-detector.js';
import type { JobRunner } from '../runner.js';
import { failureSeverityFromError, resolveLibraryDbOrFail, withLibraryDb } from './common.js';

export const AESTHETICS_DETECTOR_VERSION = 'aesthetics-v2-linear-v1';

/** Rows are flushed and progress reported every this many images. */
const PROGRESS_EVERY = 100;

/** The LAION `AestheticsPredictorV2Linear` head file under `signal_models/`. */
export function aestheticsModelPath(signalModelsDir: string): string {
  return join(signalModelsDir, 'aesthetics', 'aesthetics_predictor.onnx');
}

interface AestheticsRunResult {
  total: number;
  detected: number;
  skipped: number;
}

export async function runAestheticsDetection(db: Db, opts: { progress?: (pct: number, m: string) => void; isCancelled?: () => boolean }): Promise<AestheticsRunResult | null> {
  const signalModelsDir = loadLibraryConfig(config.LT_CONFIG_YAML).signalModelsDir;
  const modelPath = aestheticsModelPath(signalModelsDir);
  if (!existsSync(modelPath)) {
    throw new Error(
      `The aesthetics model is not installed at ${modelPath}. Run node scripts/signal-models/download.mjs.`,
    );
  }
  const catalogRows = listCatalogImagesForFrameSubstance(db, { imageKeys: null, staleOnly: false });
  if (catalogRows.length === 0) return { total: 0, detected: 0, skipped: 0 };

  const headSession = await loadHeadSession(modelPath);
  try {
    let detected = 0;
    let skipped = 0;
    let batch: AestheticsInput[] = [];
    const flush = (): void => {
      if (batch.length === 0) return;
      const pending = batch;
      batch = [];
      libraryWrite(db, () => upsertAestheticsRows(db, pending));
    };

    for (const [i, row] of catalogRows.entries()) {
      if (opts.isCancelled?.()) return null;
      const done = i + 1;
      if (!row.compressed_path) {
        skipped += 1;
        if (opts.progress && (done % PROGRESS_EVERY === 0 || done === catalogRows.length)) {
          opts.progress(5 + Math.trunc((90 * done) / catalogRows.length), `Aesthetics: ${done}/${catalogRows.length} photos`);
        }
        continue;
      }
      const score = await detectAesthetics(headSession, row.compressed_path);
      detected += 1;
      batch.push({
        image_key: row.image_key,
        score,
        detector_version: AESTHETICS_DETECTOR_VERSION,
      });

      if (batch.length >= PROGRESS_EVERY) flush();
      if (opts.progress && (done % PROGRESS_EVERY === 0 || done === catalogRows.length)) {
        opts.progress(5 + Math.trunc((90 * done) / catalogRows.length), `Aesthetics: ${done}/${catalogRows.length} photos`);
      }
    }
    flush();
    return { total: catalogRows.length, detected, skipped };
  } finally {
    await headSession.release();
  }
}

export async function handleBatchAesthetics(runner: JobRunner, jobId: string): Promise<void> {
  const dbPath = resolveLibraryDbOrFail(runner, jobId);
  if (dbPath === null) return;

  runner.updateProgress(jobId, 3, 'Running aesthetics detection over the catalog...');
  try {
    const result = await withLibraryDb(dbPath, (db) =>
      runAestheticsDetection(db, {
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
