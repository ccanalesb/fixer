/**
 * The `catalog_sync` job handler.
 *
 * The handler is thin because the work is in `lightroom/catalog-sync.ts`; what it
 * owns is the two ways the job can be unrunnable — no catalog configured, or the
 * configured one is not there — and both are the user's own configuration, so they
 * fail as `warning` rather than as a defect.
 *
 * As stage 0 of `catalog_cache_build` those same failures are not fatal at all:
 * the three stages after it read `library.db`, which is still there and still
 * worth indexing even when today's additions could not be fetched. So the pass
 * reports them as a stage result the chain logs and steps over.
 */
import { existsSync } from 'node:fs';
import { config, resolveConfiguredCatalogPath } from '../../config.js';
import { inferCatalogKind } from '../../catalog-library.js';
import type { Db } from '../../db/connection.js';
import { markCatalogReadCompleted } from '../../db/library/bootstrap.js';
import { libraryWrite } from '../../db/library/write.js';
import {
  CATALOG_LOCKED_MSG,
  CatalogSyncError,
  syncCatalog,
  type SyncCatalogOutcome,
} from '../../lightroom/catalog-sync.js';
import {
  FolderCatalogUnavailableError,
  syncFolderCatalog,
  FOLDER_CATALOG_READ_PROGRESS,
  type FolderCatalogSyncResult,
  type SyncFolderCatalogOutcome,
} from '../../folder/sync.js';
import type { JobRunner } from '../runner.js';
import {
  asMetadata,
  failureSeverityFromError,
  jobLogLevel,
  mapPassProgress,
  OWN_JOB,
  resolveLibraryDbOrFail,
  withLibraryDb,
  type PassContext,
} from './common.js';

/**
 * What stage 0 of `catalog_cache_build` reports.
 *
 * `added` and `stale` are always present, at zero, so the chain's summary line
 * reads the same whether the sync ran or was stepped over.
 */
/** Why a sync cannot run before the photographer has chosen where their photos are. */
export const NO_CATALOG_CHOSEN_MESSAGE =
  'No folder or Lightroom catalog is chosen yet. Choose where your photos are in Settings.';

export interface CatalogSyncStageResult {
  added: number;
  stale: number;
  locking_mode?: string;
  catalog_total?: number;
  library_total?: number;
  missing_ids_count?: number;
  keywords_backfilled?: number;
  /** Set when no catalog is configured, or the configured one is not there. */
  skipped?: true;
  /** The configured catalog or folder that could not be found, when that is why it was skipped. */
  missing_path?: string;
  /** Set when the catalog exists but could not be read. */
  failed?: true;
  error?: string;
  changed?: number;
  metadata_changed?: number;
  moved?: number;
  newly_gone?: number;
  collisions?: number;
  unreadable?: number;
  walk_ms?: number;
  stat_ms?: number;
}

/** `catalog_path` from the job's metadata, else from `config.yaml`. */
function resolveSyncCatalogPath(metadata: Record<string, unknown>): string | null {
  const fromMetadata = metadata['catalog_path'];
  if (fromMetadata) return String(fromMetadata);
  return resolveConfiguredCatalogPath(config.LT_CONFIG_YAML);
}

/** The chosen catalog or folder when it is no longer there, else null. */
export function missingCatalogSourcePath(metadata: Record<string, unknown>): string | null {
  const catalogPath = resolveSyncCatalogPath(metadata);
  return catalogPath !== null && !existsSync(catalogPath) ? catalogPath : null;
}

/** Refresh `library.db` from the Lightroom Classic catalog, additions only. */
export async function handleCatalogSync(
  runner: JobRunner,
  jobId: string,
  rawMetadata: unknown,
): Promise<void> {
  const metadata = asMetadata(rawMetadata);
  const dbPath = resolveLibraryDbOrFail(runner, jobId);
  if (dbPath === null) return;

  await withLibraryDb(dbPath, async (libDb) => {
    await runCatalogSyncPass(runner, jobId, metadata, libDb, OWN_JOB);
  });
}

/**
 * Sync the catalog into `libDb`.
 *
 * Returns the stage result when running as a stage of `catalog_cache_build`, and
 * `null` whenever it has settled the job itself — the same contract the describe
 * and score passes follow. Unlike those two, a stage failure here is a returned
 * result rather than a settled job, because the chain goes on without it.
 */
export async function runCatalogSyncPass(
  runner: JobRunner,
  jobId: string,
  metadata: Record<string, unknown>,
  libDb: Db,
  ctx: PassContext,
): Promise<CatalogSyncStageResult | null> {
  const prefix = ctx.logPrefix;
  // A sync Fixer started on its own is not the photographer's work: one that cannot read the
  // archive this time ends quietly, saying why, and the next one tries again.
  const automatic = ctx.settle === 'job' && metadata['automatic'] === true;
  const endQuietly = (message: string): null => {
    runner.log(jobId, 'warning', `${prefix}status=skipped ${message}`);
    runner.completeJob(jobId, { skipped: true, error: message, added: 0, stale: 0 });
    return null;
  };
  const unrunnable = (message: string, missingPath?: string): CatalogSyncStageResult | null => {
    if (automatic) return endQuietly(message);
    if (ctx.settle === 'job') {
      runner.failJob(jobId, message, 'warning');
      return null;
    }
    runner.log(jobId, 'warning', `${prefix}status=skipped ${message}`);
    const result: CatalogSyncStageResult = { skipped: true, error: message, added: 0, stale: 0 };
    if (missingPath !== undefined) result.missing_path = missingPath;
    return result;
  };

  const catalogPath = resolveSyncCatalogPath(metadata);
  if (!catalogPath) {
    return unrunnable(NO_CATALOG_CHOSEN_MESSAGE);
  }
  if (!existsSync(catalogPath)) return unrunnable(`Catalog not found: ${catalogPath}`, catalogPath);

  const progress = (pct: number, message: string): void =>
    runner.updateProgress(jobId, mapPassProgress(ctx, pct), `${prefix}${message}`);

  const isFolder = inferCatalogKind(catalogPath) === 'folder';
  progress(5, isFolder ? FOLDER_CATALOG_READ_PROGRESS : 'Connecting to Lightroom Classic catalog...');

  let outcome: SyncCatalogOutcome | SyncFolderCatalogOutcome;
  try {
    if (isFolder) {
      const folderOutcome = await syncFolderCatalog(catalogPath, libDb, {
        log: (level, message) => runner.log(jobId, jobLogLevel(level), `${prefix}${message}`),
        progress,
        isCancelled: () => runner.isCancelled(jobId),
      });
      outcome = folderOutcome;
    } else {
      outcome = await syncCatalog(catalogPath, libDb, {
        log: (level, message) => runner.log(jobId, jobLogLevel(level), `${prefix}${message}`),
        progress,
        isCancelled: () => runner.isCancelled(jobId),
        backfillKeywords: metadata['backfill_keywords'] === true,
      });
    }
  } catch (e) {
    if (e instanceof FolderCatalogUnavailableError && e.reason === 'missing') {
      return unrunnable(e.message, e.path);
    }
    const raw = e instanceof Error ? e.message : String(e);
    // A `CatalogSyncError`'s message is the whole value of the type, so an empty
    // one is worth replacing with the reason it almost always has.
    const isSyncError = e instanceof CatalogSyncError || e instanceof FolderCatalogUnavailableError;
    const message = isSyncError ? raw || CATALOG_LOCKED_MSG : raw;
    if (ctx.settle === 'stage') {
      runner.log(jobId, 'warning', `${prefix}status=failed error=${message}`);
      return { failed: true, error: message, added: 0, stale: 0 };
    }
    if (automatic) return endQuietly(message);
    // A locked or unreadable catalog is the user's own setup, not a defect here.
    runner.failJob(jobId, message, isSyncError ? 'warning' : failureSeverityFromError(e));
    return null;
  }

  if (outcome.cancelled) {
    runner.finalizeCancelled(jobId);
    return null;
  }
  libraryWrite(libDb, () => markCatalogReadCompleted(libDb));
  // Released here, not on the next tick: archive preparation gives way to them only while they are queued.
  runner.releaseRunsWaitingForReading();
  if (ctx.settle === 'stage') {
    if (isFolder) {
      const folderResult = outcome.result as FolderCatalogSyncResult;
      return { ...folderResult, ...folderReportFields(folderResult) };
    }
    return outcome.result;
  }
  runner.completeJob(jobId, outcome.result);
  return null;
}

function folderReportFields(result: FolderCatalogSyncResult): Partial<CatalogSyncStageResult> {
  return {
    changed: result.changed,
    metadata_changed: result.metadata_changed,
    moved: result.moved,
    newly_gone: result.newly_gone,
    collisions: result.collisions,
    unreadable: result.unreadable,
    walk_ms: result.walk_ms,
    stat_ms: result.stat_ms,
  };
}
