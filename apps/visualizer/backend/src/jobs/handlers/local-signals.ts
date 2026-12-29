/**
 * The local signal layer's detection step, run before a cull pass decides a scope.
 *
 * The three filter signals — sharpness, faces+pose, eye state — read their own per-photo rows, and
 * those rows only exist once the detection jobs have measured the photo. A standalone cull run (the
 * Cull module) measures its own scope here, in dependency order, so a photo the photographer just
 * selected is measured and decided in one run instead of waiting for a whole-catalog detection job.
 *
 * Only the signals the photographer enabled are measured. Sharpness reuses frame substance's
 * `lap_var` (no separate model); faces+pose runs YuNet; eye state runs FaceAttribNet over faces+pose's
 * dominant box, so it needs faces+pose even when faces+pose itself is off.
 */
import type { Db } from '../../db/connection.js';
import type { JobRunner } from '../runner.js';
import { runFrameSubstanceDetection } from './frame-substance.js';
import { runFacesPoseDetection } from './faces-pose.js';
import { runEyeStateDetection } from './eye-state.js';
import { seedCullingDefaults } from '../../db/library/cull-profiles.js';
import { loadCurrentStageAnswers } from '../../db/library/cull-stages.js';
import { listSentByHandKeys, listSetAsideByHandKeys } from '../../db/library/sent-by-hand.js';
import { finishCullRun, getCullVerdict, insertCullRun } from '../../db/library/cull-verdicts.js';
import { getCurrentPipelineSetting } from '../../db/library/cull-pipeline.js';
import { libraryWrite } from '../../db/library/write.js';
import { createEventLoopYieldState, pollCancelAndYield } from '../../utils/yield.js';
import { decideAndStorePhoto, type CullContext } from '../../cull/persist.js';
import { addDecision, emptyVerdictTally, type VerdictTally } from '../../cull/verdict-tally.js';
import { readStages } from '../../cull/stages.js';
import {
  asMetadata,
  failureSeverityFromError,
  readImageKeysFromMetadata,
  resolveLibraryDbOrFail,
  withLibraryDb,
} from './common.js';
import { noteRunPhotos } from './run-scope.js';
import { classifyPath } from './path-diagnostics.js';
import { runQualityCullOverKeys } from '../../cull/quality/run.js';
import { queryCatalogImageKeys } from '../../db/library/catalog-query.js';
import { resolveCatalogListQuery } from '../../api/images/list-selection.js';
import { parseCatalogListParams } from '../../api/images/query-params.js';

export interface LocalSignalDetectionResult {
  frame_substance: boolean;
  faces_pose: boolean;
  eye_state: boolean;
}

/** The filter-signal ids whose enabled state gates measurement. */
const SHARPNESS = 'sharpness';
const FACES_POSE = 'faces+pose';
const EYE_STATE = 'eye state';

/** Run a detector for the scope; a missing model or other failure is logged and does not fail the cull. */
async function measure(
  run: () => Promise<unknown | null>,
  log: (message: string, level: 'info' | 'warning') => void,
  label: string,
): Promise<boolean> {
  try {
    const result = await run();
    if (result === null) return false;
    return true;
  } catch (e) {
    log(`[local-signals] ${label} skipped: ${e instanceof Error ? e.message : String(e)}`, 'warning');
    return false;
  }
}

/**
 * Measure the enabled filter signals for `keys`, then decide reads them back. Returns `null` when the
 * job was cancelled mid-step; the rows already flushed stay, which is how a cancelled run is told apart
 * from a completed one.
 */
export async function runLocalSignalDetection(
  runner: JobRunner,
  jobId: string,
  db: Db,
  keys: readonly string[],
  enabledFilterIds: ReadonlySet<string>,
): Promise<LocalSignalDetectionResult | null> {
  const cancelled = () => runner.isCancelled(jobId);
  const log = (message: string, level: 'info' | 'warning' = 'info'): void => runner.log(jobId, level, message);

  runner.updateProgress(jobId, 3, 'Measuring local signals over the selection...');

  const wantSharpness = enabledFilterIds.has(SHARPNESS);
  const wantFaces = enabledFilterIds.has(FACES_POSE);
  const wantEyes = enabledFilterIds.has(EYE_STATE);

  let frameSubstance = false;
  let facesPose = false;
  let eyeState = false;

  if (wantSharpness) {
    frameSubstance = await measure(
      () =>
        runFrameSubstanceDetection(db, {
          imageKeys: keys,
          progress: (pct, m) => runner.updateProgress(jobId, 3 + Math.trunc((pct * 20) / 100), m),
          isCancelled: cancelled,
        }),
      log,
      'sharpness (frame substance)',
    );
    if (cancelled()) {
      runner.finalizeCancelled(jobId);
      return null;
    }
  }

  if (wantFaces || wantEyes) {
    facesPose = await measure(
      () =>
        runFacesPoseDetection(db, {
          imageKeys: keys,
          progress: (pct, m) => runner.updateProgress(jobId, 23 + Math.trunc((pct * 20) / 100), m),
          isCancelled: cancelled,
        }),
      log,
      'faces+pose',
    );
    if (cancelled()) {
      runner.finalizeCancelled(jobId);
      return null;
    }
  }

  if (wantEyes) {
    eyeState = await measure(
      () =>
        runEyeStateDetection(db, {
          imageKeys: keys,
          progress: (pct, m) => runner.updateProgress(jobId, 43 + Math.trunc((pct * 20) / 100), m),
          isCancelled: cancelled,
        }),
      log,
      'eye state',
    );
    if (cancelled()) {
      runner.finalizeCancelled(jobId);
      return null;
    }
  }

  return { frame_substance: frameSubstance, faces_pose: facesPose, eye_state: eyeState };
}

/** Progress is reported and the event loop yields every this many previews prepared. */
const PREPARED_PROGRESS_EVERY = 25;

/**
 * Build the preview each selected photo is measured from, from its original, when it has none yet.
 *
 * A selection-scoped run works on a handful of photos the photographer just picked, so it prepares
 * those previews itself instead of asking the processor for the whole catalog's cache. A photo whose
 * preview cannot be built is logged and left for the detectors to skip, the way a path that is down
 * is skipped elsewhere; it does not fail the whole run. Returns the keys that now have a preview and
 * where it is; the detectors read the same `vision_cache` rows afterward.
 */
async function ensureSelectedPreviews(
  db: Db,
  keys: readonly string[],
  log: (message: string, level: 'info' | 'warning') => void,
  onProgress: (done: number, total: number) => void,
  isCancelled: () => boolean,
): Promise<Map<string, string>> {
  const previews = new Map<string, string>();
  let failed = 0;
  const total = keys.length;
  for (const [i, key] of keys.entries()) {
    if (isCancelled()) return previews;
    try {
      const { path } = await classifyPath(db, key);
      if (path !== null) previews.set(key, path);
      else failed += 1;
    } catch (e) {
      failed += 1;
      log(`[local-signals] ${key}: preview skipped: ${e instanceof Error ? e.message : String(e)}`, 'warning');
    }
    const done = i + 1;
    if (done % PREPARED_PROGRESS_EVERY === 0 || done === total) onProgress(done, total);
  }
  if (failed > 0) {
    log(`[local-signals] ${failed}/${total} previews could not be built; those photos are measured without one`, 'warning');
  }
  return previews;
}

export const BATCH_CULL_LOCAL_SIGNALS_JOB_TYPE = 'batch_cull_local_signals';

/**
 * The keys a `catalog_query` names: the same photos, in the same order, that the catalog grid lists
 * for those query parameters (filters, folder, search and sort). Used when the photographer selects
 * every photo in the current view, so the job carries the query instead of thousands of keys.
 */
function keysFromCatalogQuery(
  db: Db,
  raw: unknown,
): { keys: string[] } | { error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'catalog_query must be an object' };
  }
  const record = raw as Record<string, unknown>;
  const read = (name: string): string | undefined => {
    const v = record[name];
    if (typeof v === 'string') return v;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    return undefined;
  };
  const parsed = parseCatalogListParams({ query: read, queries: () => undefined });
  if (!parsed.ok) return { error: parsed.error };
  const resolved = resolveCatalogListQuery(db, parsed.value);
  if (!resolved.ok) return { error: resolved.error };
  const { filters, keysIn, sortByCull, sortByQuality, scorePerspective, sortByScore, sortByDate } =
    resolved.query;
  return {
    keys: queryCatalogImageKeys(db, {
      ...filters,
      keysIn,
      orderByKeys: keysIn,
      sortByCull,
      sortByQuality,
      scorePerspective,
      sortByScore,
      sortByDate,
    }),
  };
}

export interface LocalSignalRunResult extends VerdictTally {
  total: number;
  measured: LocalSignalDetectionResult;
}

/** A re-decide run that stopped partway; the rows already written stay. */
export class LocalSignalRunCancelled extends Error {
  constructor() {
    super('cancelled');
    this.name = 'LocalSignalRunCancelled';
  }
}

/**
 * Re-decide the local-signal layer on `keys`: the pure decision the cull pass and the re-decide job both
 * use, so a photo the photographer just selected is decided from its stored stage answers and its freshly
 * measured signal rows without any model call. System One stages that are on are re-read from stored
 * answers and never answered here, exactly as the re-decide job does.
 */
async function redecideLocalSignals(
  db: Db,
  runner: JobRunner,
  jobId: string,
  keys: readonly string[],
): Promise<VerdictTally> {
  seedCullingDefaults(db);
  const { pipeline, modelIds, stages } = readStages(db, getCurrentPipelineSetting(db));
  const scoreForecastAvailable = modelIds.score_forecast !== null;
  const ctx: CullContext = { stages, pipeline, scoreForecastAvailable };
  const sentByHand = listSentByHandKeys(db);
  const setAsideByHand = listSetAsideByHandKeys(db);
  const runId = libraryWrite(db, () =>
    insertCullRun(db, { kind: 'redecide', jobId, pipelineSettingVersion: pipeline.version }),
  );

  const counts = { ...emptyVerdictTally() };
  const yieldState = createEventLoopYieldState();
  for (let i = 0; i < keys.length; i += 500) {
    if (await pollCancelAndYield(db, () => runner.isCancelled(jobId), yieldState)) {
      libraryWrite(db, () => finishCullRun(db, runId, { status: 'cancelled', ...counts, total: keys.length }));
      throw new LocalSignalRunCancelled();
    }
    const chunk = keys.slice(i, i + 500);
    libraryWrite(db, () => {
      const answers = loadCurrentStageAnswers(db, stages, chunk);
      for (const key of chunk) {
        const before = getCullVerdict(db, key);
        const decision = decideAndStorePhoto(db, ctx, {
          imageKey: key,
          stored: answers.get(key) ?? {},
          sentByHand: sentByHand.has(key),
          setAsideByHand: setAsideByHand.has(key),
          runId,
          pendingReason: before?.pending_reason,
        });
        addDecision(counts, decision);
      }
    });
    runner.updateProgress(
      jobId,
      60 + Math.trunc(((i + chunk.length) / Math.max(keys.length, 1)) * 40),
      `Decided ${Math.min(i + chunk.length, keys.length)}/${keys.length}`,
    );
  }
  libraryWrite(db, () => finishCullRun(db, runId, { status: 'complete', ...counts, total: keys.length }));
  return counts;
}

/**
 * `batch_cull_local_signals` — the Cull module's run: prepare the selected photos' previews, run the
 * deterministic quality cull over them (adaptive blur cuts, composite score, duplicate groups, buckets),
 * then measure the enabled filter signals and decide those photos from the fresh signal rows and their
 * stored stage answers. No System One model, no endpoint.
 */
export async function handleBatchCullLocalSignals(
  runner: JobRunner,
  jobId: string,
  rawMetadata: unknown,
): Promise<void> {
  const metadata = asMetadata(rawMetadata);
  try {
    const dbPath = resolveLibraryDbOrFail(runner, jobId);
    if (dbPath === null) return;
    await withLibraryDb(dbPath, async (db) => {
      const explicitKeys = readImageKeysFromMetadata(metadata['image_keys']);
      let keys: string[];
      if (explicitKeys !== null) {
        keys = explicitKeys;
      } else if (metadata['catalog_query'] !== undefined) {
        const scoped = keysFromCatalogQuery(db, metadata['catalog_query']);
        if ('error' in scoped) {
          runner.failJob(jobId, scoped.error, 'warning');
          return;
        }
        keys = scoped.keys;
      } else {
        keys = [];
      }
      if (keys.length === 0) {
        runner.completeJob(jobId, {
          total: 0,
          measured: { frame_substance: false, faces_pose: false, eye_state: false },
          ...emptyVerdictTally(),
          quality: null,
        });
        return;
      }

      const { config } = getCurrentPipelineSetting(db);
      const enabledFilterIds = new Set(
        (config.local_signals ?? [])
          .filter((b) => b.enabled && ['sharpness', 'faces+pose', 'eye state'].includes(b.id))
          .map((b) => b.id),
      );

      noteRunPhotos(runner, jobId, db, keys, keys);

      // The selection is a handful of photos, so prepare their previews here instead of asking the
      // processor for the whole catalog's cache (which would embed thousands of unrelated photos).
      runner.updateProgress(jobId, 1, 'Preparing your photos');
      const previews = await ensureSelectedPreviews(
        db,
        keys,
        (message, level) => runner.log(jobId, level, message),
        (done, total) => {
          runner.updateProgress(jobId, 1 + Math.trunc((2 * done) / Math.max(total, 1)), `Preparing ${done}/${total} previews`);
        },
        () => runner.isCancelled(jobId),
      );
      if (runner.isCancelled(jobId)) {
        runner.finalizeCancelled(jobId);
        return;
      }

      const quality = await runQualityCullOverKeys(db, keys, {
        jobId,
        previewPath: (key) => previews.get(key) ?? null,
        progress: (pct, message) => runner.updateProgress(jobId, 3 + Math.trunc((pct * 57) / 100), message),
        isCancelled: () => runner.isCancelled(jobId),
      });
      if (quality === null) {
        runner.finalizeCancelled(jobId);
        return;
      }

      const measured = await runLocalSignalDetection(runner, jobId, db, keys, enabledFilterIds);
      if (measured === null) return; // cancelled; the handler has already finalised.

      const counts = await redecideLocalSignals(db, runner, jobId, keys);
      runner.clearCheckpoint(jobId);
      runner.completeJob(jobId, {
        total: keys.length,
        measured,
        ...counts,
        quality: {
          run_id: quality.run_id,
          total: quality.total,
          skipped: quality.skipped,
          thresholds: quality.thresholds,
          duplicate_groups: quality.duplicate_groups,
          selected_count: quality.selected_count,
          counts: quality.counts,
        },
      });
    });
  } catch (e) {
    if (e instanceof LocalSignalRunCancelled) {
      runner.finalizeCancelled(jobId);
      return;
    }
    runner.failJob(jobId, e instanceof Error ? e.message : String(e), failureSeverityFromError(e));
  }
}

