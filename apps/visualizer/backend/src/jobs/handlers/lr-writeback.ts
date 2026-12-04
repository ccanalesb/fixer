/**
 * `lr_writeback` — reconcile and write eligible photos to the live catalog.
 */
import type { Db } from '../../db/connection.js';
import { createJob, getActiveJobs, type JobRow } from '../../db/jobs/jobs.js';
import type { WritebackKind } from '../../lightroom/writeback-types.js';
import { describeCatalogWriteStatus } from '../../utils/catalog-write-status.js';
import { CATALOG_KIND_META_KEY } from '../../catalog-library.js';
import { getLibraryMeta } from '../../db/library/bootstrap.js';
import { syncFolderCatalog } from '../../folder/sync.js';
import { reconcileLrWriteback } from '../../lightroom/writeback.js';
import { signalCancel } from '../processor.js';
import type { JobRunner } from '../runner.js';
import { transitionCancel } from '../transitions.js';
import { asMetadata, failureSeverityFromError, resolveLibraryDbOrFail, withLibraryDb } from './common.js';
import { PART_OF_RUN_META_KEY } from './run-scope.js';

export const LR_WRITEBACK_JOB_TYPE = 'lr_writeback';

function jobImageKeys(metadata: unknown): readonly string[] | null {
  const meta = asMetadata(metadata);
  const keys = meta.image_keys;
  if (!Array.isArray(keys) || keys.length === 0) return null;
  return keys.filter((k): k is string => typeof k === 'string');
}

export function findActiveLrWritebackJob(jobsDb: Db): JobRow | undefined {
  return getActiveJobs(jobsDb).find((j) => j.type === LR_WRITEBACK_JOB_TYPE);
}

/** Metadata key: which kinds the write covers; every authorized kind when absent. */
const KINDS_META_KEY = 'kinds';

export interface WritebackJobScope {
  /** The run whose results are written; each write is recorded under it. */
  runId?: string | null;
  /** The photos to write; every decided photo when absent. */
  imageKeys?: readonly string[] | null;
  kinds?: readonly WritebackKind[] | null;
}

function jobKinds(metadata: unknown): WritebackKind[] | undefined {
  const raw = asMetadata(metadata)[KINDS_META_KEY];
  if (!Array.isArray(raw)) return undefined;
  const kinds = raw.filter((k): k is WritebackKind => k === 'stars' || k === 'reject');
  return kinds.length > 0 ? kinds : undefined;
}

/**
 * Queue the write the photographer confirmed from a preview. Writing never starts
 * on its own: this is the only way a write-back job is created.
 */
export function enqueueLrWritebackWrite(jobsDb: Db, scope: WritebackJobScope = {}): string {
  const meta: Record<string, unknown> = {};
  if (scope.imageKeys?.length) meta.image_keys = [...scope.imageKeys];
  if (scope.kinds?.length) meta[KINDS_META_KEY] = [...scope.kinds];
  if (scope.runId) meta[PART_OF_RUN_META_KEY] = scope.runId;
  return createJob(jobsDb, LR_WRITEBACK_JOB_TYPE, meta);
}

/** Cancel every pending/running write-back job. */
export function cancelActiveLrWritebackJobs(jobsDb: Db): void {
  for (const job of getActiveJobs(jobsDb).filter((j) => j.type === LR_WRITEBACK_JOB_TYPE)) {
    const outcome = transitionCancel(jobsDb, job.id);
    if (outcome.shouldSignalCancel) signalCancel(job.id);
  }
}

export async function handleLrWriteback(
  runner: JobRunner,
  jobId: string,
  rawMetadata: unknown,
): Promise<void> {
  const imageKeys = jobImageKeys(rawMetadata) ?? undefined;
  const kinds = jobKinds(rawMetadata);
  const partOf = asMetadata(rawMetadata)[PART_OF_RUN_META_KEY];
  const runId = typeof partOf === 'string' && partOf ? partOf : jobId;
  try {
    const dbPath = resolveLibraryDbOrFail(runner, jobId);
    if (dbPath === null) return;
    await withLibraryDb(dbPath, async (db) => {
      const catalogBefore = describeCatalogWriteStatus(db);
      const result = await reconcileLrWriteback(db, {
        trigger: 'job',
        imageKeys,
        kinds,
        runId,
        isCancelled: () => runner.isCancelled(jobId),
        onProgress: (pct, message) => runner.updateProgress(jobId, pct, message),
      });
      if (await runner.isCancelled(jobId)) {
        runner.finalizeCancelled(jobId);
        return;
      }
      const isFolder = getLibraryMeta(db, CATALOG_KIND_META_KEY) === 'folder';
      const wrote =
        (result.catalog_updated_stars ?? 0) + (result.catalog_updated_reject ?? 0) > 0;
      if (isFolder && wrote && catalogBefore.path) {
        await syncFolderCatalog(catalogBefore.path, db, {});
      }
      const catalogAfter = describeCatalogWriteStatus(db);
      const pendingTotal = result.stars.pending + result.reject.pending;
      let pendingNote = '';
      if (pendingTotal > 0 && !catalogAfter.available) {
        pendingNote = ` pending_reason="${catalogAfter.reason ?? 'catalog unavailable'}"`;
      }
      runner.log(
        jobId,
        'info',
        `[lr_writeback] status=complete stars_written=${result.stars.written} reject_written=${result.reject.written} ` +
          `stars_pending=${result.stars.pending} reject_pending=${result.reject.pending} ` +
          `stars_skipped=${result.stars.skipped} reject_skipped=${result.reject.skipped} ` +
          `stars_file_error=${result.stars.file_error} reject_file_error=${result.reject.file_error} ` +
          `catalog_stars=${result.catalog_updated_stars} catalog_reject=${result.catalog_updated_reject} ` +
          `cloud_pushed=${result.cloud.pushed} cloud_not_synced=${result.cloud.not_synced} ` +
          `cloud_unreadable=${result.cloud.unreadable}` +
          pendingNote,
      );
      if (pendingTotal > 0 && catalogBefore.available && !catalogAfter.available) {
        runner.log(jobId, 'warning', '[lr_writeback] catalog became unavailable during run; remaining photos left pending');
      }
      runner.completeJob(jobId, result);
    });
  } catch (e) {
    runner.failJob(jobId, e instanceof Error ? e.message : String(e), failureSeverityFromError(e));
  }
}
