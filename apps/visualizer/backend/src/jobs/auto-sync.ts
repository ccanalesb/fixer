/**
 * Sync on its own: when Fixer opens and every so often after, so photos added to the archive are
 * found without the photographer starting work on photos first.
 *
 * It is a plain `catalog_sync` job, queued only when nothing else is: any job that works on photos
 * syncs first anyway, and an import in progress is already reading the archive.
 */
import { existsSync } from 'node:fs';
import { config, resolveConfiguredCatalogPath } from '../config.js';
import { enqueueJob } from '../api/jobs.js';
import { openLibraryDb } from '../db/connection.js';
import { getActiveJobs, initJobsDb } from '../db/jobs/jobs.js';
import { firstCatalogImportCompleted } from '../db/library/bootstrap.js';
import { resolveOpenLibraryPaths } from '../open-library.js';
import type { Job } from '../api/schemas/jobs.js';

/** How often the archive is synced while Fixer stays open. */
export const AUTO_SYNC_INTERVAL_MS = 30 * 60 * 1000;

/** Job metadata marking a sync Fixer started on its own. */
export const AUTO_SYNC_META_KEY = 'automatic';

function importFinished(libraryDbPath: string): boolean {
  if (!existsSync(libraryDbPath)) return false;
  const db = openLibraryDb(libraryDbPath, { readonly: true });
  try {
    return firstCatalogImportCompleted(db);
  } finally {
    db.close();
  }
}

function anyJobActive(): boolean {
  const db = initJobsDb(config.VISUALIZER_DB);
  try {
    return getActiveJobs(db).length > 0;
  } finally {
    db.close();
  }
}

/**
 * Queue a sync when the archive is chosen and there, the first import is done, and no job is
 * pending or running. Returns the job, or null when it was not the moment.
 */
export function enqueueAutoSyncIfIdle(): Job | null {
  const catalogPath = resolveConfiguredCatalogPath(config.LT_CONFIG_YAML);
  if (!catalogPath || !existsSync(catalogPath)) return null;
  if (!importFinished(resolveOpenLibraryPaths().libraryDbPath)) return null;
  if (anyJobActive()) return null;
  return enqueueJob('catalog_sync', { [AUTO_SYNC_META_KEY]: true });
}

let timer: NodeJS.Timeout | null = null;

function trySync(): void {
  try {
    enqueueAutoSyncIfIdle();
  } catch (e) {
    process.stderr.write(`automatic sync not queued: ${e instanceof Error ? e.message : String(e)}\n`);
  }
}

/** Sync now, then every `intervalMs`. */
export function startAutoSync(intervalMs = AUTO_SYNC_INTERVAL_MS): void {
  if (timer !== null) return;
  trySync();
  timer = setInterval(trySync, intervalMs);
  timer.unref();
}

export function stopAutoSync(): void {
  if (timer !== null) clearInterval(timer);
  timer = null;
}
