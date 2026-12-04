/**
 * The catalog cache: the `catalog_cache_build` job, and the same stages run as the
 * first step of every job that works on photos.
 *
 * Sync, embed, detect stacks, group near-duplicates — in the only order that works,
 * since each stage reads what the one before it wrote. Running them as one unit is
 * also what makes the ordering enforceable: four separately queued jobs can be
 * started out of order, and stack detection over a half-filled embedding table
 * quietly produces less. The embed stage is also what writes each photo's preview
 * into the vision cache, which every later model reads instead of the original.
 *
 * The stages are the same passes the standalone jobs run: each is given a band of
 * the progress bar and hands its summary back instead of completing the job.
 *
 * Stage 0 is the exception to "each stage reads what the one before wrote": the
 * three after it read `library.db`, which is there whether or not today's
 * additions arrived. So a sync that cannot open the catalog is logged and stepped
 * over rather than failing the chain. A catalog or folder that is configured but
 * not there at all is different: it is usually a disconnected drive, previews
 * need the originals, and the photographer has to be told. The build stops there,
 * naming the path, and keeps what it already read.
 *
 * The build keeps a checkpoint of the stages it finished, so a build interrupted
 * by quitting Fixer is re-queued on the next start and goes on from the stage it
 * was in. Each stage is itself incremental, so the stage that was cut short only
 * does what it had left.
 */
import type { Db } from '../../db/connection.js';
import {
  archiveFilesRead,
  catalogCacheBuilt,
  firstCatalogImportCompleted,
  getLibraryMeta,
  markCatalogCacheBuilt,
  markFirstCatalogImportCompleted,
} from '../../db/library/bootstrap.js';
import { CATALOG_KIND_META_KEY } from '../../catalog-library.js';
import { clearChangedSinceRanking, hasChangedSinceRanking } from '../../db/library/ranking-stale.js';
import { libraryWrite } from '../../db/library/write.js';
import { listCatalogKeysNeedingClipEmbedding } from '../../db/library/embeddings.js';
import { fingerprintCatalogCacheBuild } from '../checkpoint.js';
import { PHOTO_RUN_TYPES } from '../photo-runs.js';
import type { JobRunner } from '../runner.js';
import { missingCatalogSourcePath, runCatalogSyncPass, type CatalogSyncStageResult } from './catalog.js';
import { RUN_PHOTO_COUNT_META_KEY } from './run-scope.js';
import {
  asMetadata,
  failureSeverityFromError,
  keysTakenInLastDays,
  readIntOrNull,
  TAKEN_IN_LAST_DAYS_META_KEY,
  resolveDateWindow,
  resolveFolderScope,
  resolveLibraryDbOrFail,
  selectCatalogKeys,
  withLibraryDb,
  chainStage,
  type PassContext,
} from './common.js';
import { runEmbedPass, type BatchEmbedImageResult } from './embed.js';
import {
  runSimilarityPass,
  runStackDetectPass,
  type BatchCatalogSimilarityResult,
  type BatchStackDetectResult,
  type SimilarityScope,
} from './stacks.js';

/** How often a preparation checks, between photos, whether a run is queued. */
const YIELD_CHECK_MS = 1000;

interface CacheStages {
  sync: PassContext;
  embed: PassContext;
  stack: PassContext;
  similarity: PassContext;
}

/**
 * A quarter of the bar each, over the 5–100 the passes report into.
 *
 * Equal quarters despite embed being far and away the longest stage: the split
 * is a promise about ordering, not a time estimate, and weighting it by a cost
 * that varies with how much of the catalog is already embedded would make the
 * bar's meaning depend on the previous run.
 */
const BUILD_STAGES: CacheStages = {
  sync: chainStage([5, 29], '[sync] '),
  embed: chainStage([29, 52], '[embed] '),
  stack: chainStage([52, 76], '[stack] '),
  similarity: chainStage([76, 100], '[similarity] '),
};

/** Where the cache check ends on the bar of the job it runs in; the job's own work takes the rest. */
export const CACHE_CHECK_PROGRESS_END = 20;

const CHECK_STAGES: CacheStages = {
  sync: chainStage([0, 5], '[cache] [sync] '),
  embed: chainStage([5, 15], '[cache] [embed] '),
  stack: chainStage([15, 18], '[cache] [stack] '),
  similarity: chainStage([18, CACHE_CHECK_PROGRESS_END], '[cache] [similarity] '),
};

export interface CatalogCacheBuildResult {
  catalog_cache_build: true;
  fingerprint: string;
  sync: CatalogSyncStageResult;
  embed: BatchEmbedImageResult;
  stack: BatchStackDetectResult;
  similarity: BatchCatalogSimilarityResult;
}

interface CacheStagesResult {
  sync: CatalogSyncStageResult;
  embed: BatchEmbedImageResult;
  /** Null when nothing changed since the last full run, so ranking was not redone. */
  ranking: { stack: BatchStackDetectResult; similarity: BatchCatalogSimilarityResult } | null;
}

type Banner = (text: string, level?: 'info' | 'warning') => void;

/** Stages that can be resumed past: similarity is the last, so a finished one means the build is done. */
type ResumableStage = 'sync' | 'embed' | 'stack';

interface DoneStages {
  sync?: CatalogSyncStageResult;
  embed?: BatchEmbedImageResult;
  stack?: BatchStackDetectResult;
}

/** What a build has finished so far, persisted after each stage. */
interface BuildResume {
  done: DoneStages;
  save: (done: DoneStages) => void;
}

/** Job metadata key naming the catalog or folder a build could not find. */
export const SOURCE_UNAVAILABLE_META_KEY = 'source_unavailable_path';

/** Why a build stopped when the catalog or folder is not where it was chosen. */
export function sourceUnavailableMessage(path: string): string {
  return `Fixer can't find ${path}. If it is on a drive or NAS, check that it is connected, then retry.`;
}

/** The stages a checkpoint says are done, when it was written for this same build. */
function doneStagesFromCheckpoint(metadata: Record<string, unknown>, fingerprint: string): DoneStages | null {
  const checkpoint = metadata['checkpoint'];
  if (!checkpoint || typeof checkpoint !== 'object') return null;
  const body = checkpoint as Record<string, unknown>;
  if (body['job_type'] !== 'catalog_cache_build' || body['fingerprint'] !== fingerprint) return null;
  const done = body['done'];
  return done && typeof done === 'object' ? (done as DoneStages) : {};
}

/** Build everything the catalog grid reads, in one job. */
export async function handleCatalogCacheBuild(
  runner: JobRunner,
  jobId: string,
  rawMetadata: unknown,
): Promise<void> {
  const metadata = asMetadata(rawMetadata);
  try {
    const dbPath = resolveLibraryDbOrFail(runner, jobId);
    if (dbPath === null) return;
    await withLibraryDb(dbPath, (db) => runBuild(runner, jobId, metadata, db));
  } catch (e) {
    runner.failJob(jobId, e instanceof Error ? e.message : String(e), failureSeverityFromError(e));
  }
}

/**
 * Bring the catalog cache up to date before a job's own work.
 *
 * Covers the whole catalog, whatever the job's own filters: a sync with Lightroom,
 * previews and embeddings for every photo missing one, then stacks and similarity
 * unless nothing changed since they last ran. Similarity ranks only the photos not
 * ranked yet; `catalog_cache_build` re-ranks the whole catalog. Returns false when
 * a stage settled the job (failed or cancelled), in which case the job's own work
 * must not run.
 *
 * A run that has not recorded its photos yet records them only once Fixer has read every file of
 * the archive: until then it waits, also when the reading stopped on a problem. `metadata` is the
 * object the job's own work then reads; a scope chosen by a rule gets its photos in it here.
 */
export async function ensureCatalogCache(
  runner: JobRunner,
  jobId: string,
  jobType: string,
  metadata: Record<string, unknown> = {},
): Promise<boolean> {
  try {
    const dbPath = resolveLibraryDbOrFail(runner, jobId);
    if (dbPath === null) return false;
    const banner: Banner = (text, level = 'info') => runner.log(jobId, level, `[cache] ${text}`);
    const recordsPhotos = PHOTO_RUN_TYPES.has(jobType) && typeof metadata[RUN_PHOTO_COUNT_META_KEY] !== 'number';
    const waitForReading = (): false => {
      runner.waitForReading(jobId);
      return false;
    };
    const done = await withLibraryDb(dbPath, async (db) => {
      const preparationQueued = runner.archivePreparationQueued();
      if (recordsPhotos && preparationQueued && !archiveFilesRead(db)) return waitForReading();
      if (!firstCatalogImportCompleted(db) && preparationQueued) {
        if (!(await prepareRunPhotosFirst(runner, jobId, metadata, db, banner))) return false;
      } else if (!(await checkCache(runner, jobId, jobType, db, banner))) {
        return false;
      }
      if (!recordsPhotos) return true;
      if (!archiveFilesRead(db)) return waitForReading();
      takeScopeByRule(runner, jobId, db, metadata);
      return true;
    });
    if (done) runner.setProgressFloor(jobId, CACHE_CHECK_PROGRESS_END);
    return done;
  } catch (e) {
    runner.failJob(jobId, e instanceof Error ? e.message : String(e), failureSeverityFromError(e));
    return false;
  }
}

/** The whole cache check, sync through similarity; false when a stage settled the job. */
async function checkCache(runner: JobRunner, jobId: string, jobType: string, db: Db, banner: Banner): Promise<boolean> {
  banner(`checking the catalog cache before ${jobType}`);
  const result = await runCacheStages(runner, jobId, {}, db, CHECK_STAGES, banner, {
    skipRankingWhenCurrent: true,
    similarityScope: 'new',
  });
  if (result === null) return false;
  const { sync, embed, ranking } = result;
  if (ranking === null) {
    banner('cache up to date');
  } else {
    banner(
      `cache built: added=${sync.added} stale=${sync.stale} embedded=${embed.embedded} ` +
        `skipped=${embed.skipped} failed=${embed.failed}`,
    );
  }
  return true;
}

/** The photos of a scope chosen by a rule (taken in the last N days), as known now; null without one or none found. */
function keysByRule(db: Db, metadata: Record<string, unknown>): string[] | null {
  const days = readIntOrNull(metadata[TAKEN_IN_LAST_DAYS_META_KEY]);
  if (days === null || days < 1) return null;
  const keys = keysTakenInLastDays(db, days);
  return keys.length > 0 ? keys : null;
}

/** Turn a scope chosen by a rule into the photos it holds now, once; the run then keeps them. */
function takeScopeByRule(runner: JobRunner, jobId: string, db: Db, metadata: Record<string, unknown>): void {
  if (metadata[TAKEN_IN_LAST_DAYS_META_KEY] === undefined) return;
  const keys = keysByRule(db, metadata);
  if (keys) metadata['image_keys'] = keys;
  delete metadata[TAKEN_IN_LAST_DAYS_META_KEY];
  runner.mergeMetadata(jobId, { ...(keys ? { image_keys: keys } : {}), [TAKEN_IN_LAST_DAYS_META_KEY]: null });
}

/** The photos a run works on, by its scope: the ones chosen, else its folder, dates and rating. */
export function runScopeCatalogKeys(db: Db, metadata: Record<string, unknown>): string[] {
  const byRule = keysByRule(db, metadata);
  if (byRule) return byRule;
  const chosen = metadata['image_keys'];
  if (Array.isArray(chosen) && chosen.length > 0) return chosen.map(String);
  const { months, year } = resolveDateWindow(metadata);
  return selectCatalogKeys(db, {
    months,
    year,
    minRating: readIntOrNull(metadata['min_rating']),
    folder: resolveFolderScope(metadata),
    undescribedOnly: false,
  }).map(([k]) => k);
}

/**
 * While the archive's first preparation waits behind it, a run prepares only its own photos (read, then previews and
 * image features) and leaves the rest, and bursts and near-duplicates, to the archive's preparation.
 */
async function prepareRunPhotosFirst(
  runner: JobRunner,
  jobId: string,
  metadata: Record<string, unknown>,
  db: Db,
  banner: Banner,
): Promise<boolean> {
  banner('the archive is still being prepared: preparing this run\'s photos first');
  runner.setCurrentStep(jobId, 'Preparing your photos');
  const sync = await runCatalogSyncPass(runner, jobId, {}, db, CHECK_STAGES.sync);
  if (sync === null) return false;
  const keys = runScopeCatalogKeys(db, metadata);
  const embed = await runEmbedPass(runner, jobId, { image_type: 'catalog', image_keys: keys }, db, CHECK_STAGES.embed);
  if (embed === null) return false;
  banner(`this run's photos prepared: ${keys.length} photos, embedded=${embed.embedded} skipped=${embed.skipped}`);
  return true;
}

async function runBuild(
  runner: JobRunner,
  jobId: string,
  metadata: Record<string, unknown>,
  db: Db,
): Promise<void> {
  const { months, year } = resolveDateWindow(metadata);
  const fingerprint = await fingerprintCatalogCacheBuild(metadata, {
    resolvedMonths: months,
    resolvedYear: year,
  });

  const banner: Banner = (text, level = 'info') =>
    runner.log(jobId, level, `[catalog-cache-build] ${text}`);

  // A retried build starts with the drive question answered again, not left from last time.
  runner.mergeMetadata(jobId, { [SOURCE_UNAVAILABLE_META_KEY]: null });
  const done = doneStagesFromCheckpoint(runner.readMetadata(jobId), fingerprint) ?? {};
  const save = (next: DoneStages): void =>
    runner.persistCheckpoint(jobId, { job_type: 'catalog_cache_build', fingerprint, done: next });
  // Written before the first stage, so a quit during it still resumes the build.
  save(done);

  const result = await runCacheStages(runner, jobId, metadata, db, BUILD_STAGES, banner, {
    skipRankingWhenCurrent: false,
    stopWhenSourceMissing: true,
    resume: { done, save },
    yieldToRuns: true,
    similarityScope: 'full',
  });
  if (result === null || result.ranking === null) return;

  // A catalog with no photos yet builds nothing; first run stays open so setup
  // can ask again once the catalog has photos.
  if (countLibraryImages(db) === 0) {
    banner(emptyCatalogWarningLine(db), 'warning');
  } else {
    libraryWrite(db, () => markFirstCatalogImportCompleted(db));
  }

  const built: CatalogCacheBuildResult = {
    catalog_cache_build: true,
    fingerprint,
    sync: result.sync,
    embed: result.embed,
    stack: result.ranking.stack,
    similarity: result.ranking.similarity,
  };
  runner.clearCheckpoint(jobId);
  runner.completeJob(jobId, built);
}

function countLibraryImages(db: Db): number {
  const row = db.prepare('SELECT COUNT(*) AS c FROM images').get() as { c: number };
  return Math.trunc(row.c);
}

function emptyCatalogWarningLine(db: Db): string {
  const kind = getLibraryMeta(db, CATALOG_KIND_META_KEY);
  if (kind === 'folder') {
    return 'warning=empty_catalog The folder has no photos yet';
  }
  return 'warning=empty_catalog The Lightroom catalog has no photos yet';
}

/** Run the cache stages in order. Null when a stage settled the job. */
async function runCacheStages(
  runner: JobRunner,
  jobId: string,
  metadata: Record<string, unknown>,
  db: Db,
  stages: CacheStages,
  banner: Banner,
  opts: {
    skipRankingWhenCurrent: boolean;
    similarityScope: SimilarityScope;
    stopWhenSourceMissing?: boolean;
    resume?: BuildResume;
    /** Stop between stages, and between photos while embedding, when a run is queued; queue again after it. */
    yieldToRuns?: boolean;
  },
): Promise<CacheStagesResult | null> {
  const { months, year } = resolveDateWindow(metadata);
  const done: DoneStages = { ...(opts.resume?.done ?? {}) };

  let lastYieldCheck = 0;
  const runQueued = (): boolean => {
    if (!opts.yieldToRuns) return false;
    const now = Date.now();
    if (now - lastYieldCheck < YIELD_CHECK_MS) return false;
    lastYieldCheck = now;
    return runner.photoRunQueued();
  };
  /** Between stages: give way to a queued run. */
  const gaveWay = (): boolean => {
    if (!opts.yieldToRuns || !runner.photoRunQueued()) return false;
    runner.yieldToRun(jobId);
    return true;
  };

  /**
   * A stage's result: the one a resumed build already recorded, or a fresh run.
   * A recorded stage moves the bar to where it ended, so progress picks up there.
   */
  const stageOnce = async <K extends ResumableStage>(
    key: K,
    ctx: PassContext,
    run: () => Promise<DoneStages[K] | null>,
  ): Promise<DoneStages[K] | null> => {
    const recorded = done[key];
    if (recorded !== undefined) {
      banner(`stage=${key} status=resumed already done before the restart`);
      runner.updateProgress(jobId, ctx.progressRange[1], `${ctx.logPrefix}done before the restart`);
      return recorded;
    }
    const fresh = await run();
    if (fresh === null || fresh === undefined) return null;
    if (opts.resume) {
      done[key] = fresh;
      opts.resume.save({ ...done });
    }
    return fresh;
  };

  /**
   * Whether the user cancelled since the last stage.
   *
   * A pass settles a cancel it notices mid-stage itself; this catches one that
   * arrives in the gap between two, where nothing is polling.
   */
  const cancelled = (): boolean => {
    if (!runner.isCancelled(jobId)) return false;
    runner.finalizeCancelled(jobId);
    return true;
  };

  /** Stop on a source that is not there. Returns null so the stage is not recorded as done. */
  const stopSourceMissing = (path: string): null => {
    runner.mergeMetadata(jobId, { [SOURCE_UNAVAILABLE_META_KEY]: path });
    runner.failJob(jobId, sourceUnavailableMessage(path), 'warning');
    return null;
  };

  banner('chain_start sync→embed→stack_detect→catalog_similarity');

  runner.setCurrentStep(jobId, 'Catalog sync');
  const sync = await stageOnce('sync', stages.sync, async () => {
    banner('stage=sync status=start');
    const fresh = await runCatalogSyncPass(runner, jobId, metadata, db, stages.sync);
    // A retry after the drive is back must read it again.
    if (fresh?.missing_path !== undefined && opts.stopWhenSourceMissing) {
      return stopSourceMissing(fresh.missing_path);
    }
    return fresh;
  });
  if (sync === null || sync === undefined) return null;
  const syncFell = Boolean(sync.failed ?? sync.skipped);
  banner(
    `stage=sync status=complete added=${sync.added} stale=${sync.stale} ` +
      `locking_mode=${sync.locking_mode ?? 'unknown'}` +
      (sync.error === undefined ? '' : ` error=${sync.error}`),
    syncFell ? 'warning' : 'info',
  );
  if (cancelled() || gaveWay()) return null;

  // Each stage reads `force` under its own name, because a chain re-run usually
  // means "re-embed" or "re-stack", not both.
  runner.setCurrentStep(jobId, 'Embedding');
  const embed = await stageOnce('embed', stages.embed, async () => {
    banner('stage=embed status=start');
    const embedMetadata = { ...metadata, image_type: 'catalog', force: metadata['force_embed'] };
    const fresh = await runEmbedPass(runner, jobId, embedMetadata, db, { ...stages.embed, shouldYield: runQueued });
    // Previews of a folder that went away mid-stage fail one by one; that is the drive, not the photos.
    const gone = fresh !== null && opts.stopWhenSourceMissing ? missingCatalogSourcePath(metadata) : null;
    return gone === null ? fresh : stopSourceMissing(gone);
  });
  if (embed === null || embed === undefined) return null;
  banner(
    `stage=embed status=complete embedded=${embed.embedded} skipped=${embed.skipped} ` +
      `failed=${embed.failed}`,
  );

  // Stack detection and similarity both rank over the vectors, and both degrade
  // quietly when some are missing — an unreadable file skipped by embed becomes an
  // image that simply never matches anything. Said out loud so a thin result has a
  // recorded reason.
  const unembedded = listCatalogKeysNeedingClipEmbedding(db, {
    months,
    year,
    minRating: readIntOrNull(metadata['min_rating']),
  }).length;
  if (unembedded > 0) {
    banner(`stage=embed warning=incomplete_embeddings count=${unembedded} proceeding`, 'warning');
  }
  if (cancelled() || gaveWay()) return null;

  // A check that found nothing new leaves the ranking in place unless an earlier
  // sync set the mark.
  const folderChanges =
    (sync.changed ?? 0) +
    (sync.metadata_changed ?? 0) +
    (sync.moved ?? 0) +
    (sync.newly_gone ?? 0) +
    (sync.collisions ?? 0);
  const syncChanged =
    sync.added > 0 || folderChanges > 0 || hasChangedSinceRanking(db);
  const unchanged = !syncChanged && embed.embedded === 0;
  if (opts.skipRankingWhenCurrent && unchanged && catalogCacheBuilt(db)) {
    return { sync, embed, ranking: null };
  }

  runner.setCurrentStep(jobId, 'Stack detection');
  const stack = await stageOnce('stack', stages.stack, () => {
    banner('stage=stack status=start');
    const stackMetadata = { ...metadata, force: metadata['force_stack'] };
    return runStackDetectPass(runner, jobId, stackMetadata, db, stages.stack);
  });
  if (stack === null || stack === undefined) return null;
  banner(
    `stage=stack status=complete stacks_created=${stack.stacks_created} ` +
      `images_skipped_no_date=${stack.images_skipped_no_date} ` +
      `images_skipped_already_stacked=${stack.images_skipped_already_stacked}`,
  );
  if (cancelled() || gaveWay()) return null;

  runner.setCurrentStep(jobId, 'Catalog similarity');
  banner('stage=similarity status=start');
  const similarity = await runSimilarityPass(
    runner,
    jobId,
    metadata,
    db,
    stages.similarity,
    opts.similarityScope,
  );
  if (similarity === null) return null;
  banner(
    `stage=similarity status=complete groups_created=${similarity.groups_created} ` +
      `candidates_created=${similarity.candidates_created} ` +
      `skipped_non_primary=${similarity.skipped_non_primary} ` +
      `skipped_no_embedding=${similarity.skipped_no_embedding}`,
  );

  libraryWrite(db, () => {
    markCatalogCacheBuilt(db);
    clearChangedSinceRanking(db);
  });
  return { sync, embed, ranking: { stack, similarity } };
}
