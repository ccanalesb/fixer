/**
 * Reconcile cull verdicts → Lightroom pick/rating/keywords with guards and per-photo state.
 */
import { config, resolveConfiguredCatalogPath } from '../config.js';
import type { WritebackKind, WritebackReconcileCounts } from './writeback-types.js';
import { WRITE_CHUNK_SIZE } from './writeback-types.js';
import type { Db } from '../db/connection.js';
import { getCullProfile } from '../db/library/cull-profiles.js';
import {
  countWritebackByStatus,
  getWritebackState,
  upsertWritebackState,
  type LrWritebackStateRow,
} from '../db/library/lr-writeback-state.js';
import { recordWritebackWrite } from '../db/library/lr-writeback-writes.js';
import {
  getLrWritebackSettings,
  resolveStarsProfileSlug,
  type LrWritebackSettings,
} from '../db/library/lr-writeback-settings.js';
import { libraryWrite } from '../db/library/write.js';
import { createEventLoopYieldState, EVENT_LOOP_YIELD_BUDGET_MS, pollCancelAndYield } from '../utils/yield.js';
import { describeCatalogWriteStatus } from '../utils/catalog-write-status.js';
import {
  backupCatalogIfNeeded,
  isCatalogLocked,
  raiseIfCatalogLocked,
} from './writer.js';
import {
  openFolderWritebackWriterSession,
} from '../folder/xmp-writeback-writer.js';
import { CATALOG_KIND_META_KEY, inferCatalogKind } from '../catalog-library.js';
import { getLibraryMeta } from '../db/library/bootstrap.js';
import { openWritebackCatalogWriter, type WritebackCatalogWriter, type WritebackCatalogWriterSession } from './writeback-catalog-writer.js';
import {
  closeCloudDocstore,
  openCloudDocstore,
  pushPhotoToCloud,
  type CloudDocstore,
} from './cloud-sync/docstore.js';
import {
  emptyRunTally,
  listVerdictImageKeys,
  ownMarks,
  type ReconcileRunTally,
  type ReconcileOptions,
  type WritebackTrigger,
  type WritebackPlanRun,
} from './writeback-shared.js';
import { decideWriteback } from './writeback-decision.js';
import { planRejectPhoto } from './writeback-plan-reject.js';
import { planStarsPhoto } from './writeback-plan-stars.js';

export type { WritebackTrigger, ReconcileOptions };
export { undoWritebackKind } from './writeback-undo.js';
export { buildWritebackPhotoDetail } from './writeback-detail.js';

function catalogPathFromConfig(): string | null {
  const path = (resolveConfiguredCatalogPath(config.LT_CONFIG_YAML) ?? '').trim();
  return path || null;
}

function countsFromDb(db: Db, tally: ReconcileRunTally): Pick<WritebackReconcileCounts, 'stars' | 'reject'> {
  const by = countWritebackByStatus(db);
  return {
    stars: {
      pending: by.stars.pending,
      written: by.stars.written,
      skipped: by.stars.skipped,
      image_not_found: tally.image_not_found_stars,
      file_error: tally.file_error_stars,
    },
    reject: {
      pending: by.reject.pending,
      written: by.reject.written,
      skipped: by.reject.skipped,
      image_not_found: tally.image_not_found_reject,
      file_error: tally.file_error_reject,
    },
  };
}

/**
 * Carry the photo's catalog stars/flag to the cloud, for each kind the app manages on it.
 * Runs on every photo with a write-back row, so photos written before cloud sync existed
 * catch up; a document that already matches is left alone.
 */
function carryToCloud(
  db: Db,
  cloud: CloudDocstore,
  catalogConn: Db,
  writer: WritebackCatalogWriter,
  imageKey: string,
  settings: LrWritebackSettings,
  counts: WritebackReconcileCounts['cloud'],
): void {
  const fields = {
    rating: settings.write_stars && getWritebackState(db, imageKey, 'stars') !== null,
    flag: settings.write_reject && getWritebackState(db, imageKey, 'reject') !== null,
  };
  if (!fields.rating && !fields.flag) return;
  const imageId = writer.imageLocalId(imageKey);
  if (imageId === null) return;
  const result = pushPhotoToCloud(cloud, catalogConn, imageId, fields);
  if (result !== 'unchanged') counts[result] += 1;
}

/** What a write would do, or did, to one kind on one photo. */
export type WritebackChange = 'writes' | 'removes' | 'protected' | 'not_found' | 'none';

export interface WritebackPhotoOutcome {
  imageKey: string;
  stars: WritebackChange;
  reject: WritebackChange;
  /** The stars a `writes` puts on the photo. */
  rating: number | null;
  /** The photographer set it aside: a reject is all Fixer writes for it. */
  setAsideByYou: boolean;
  /** The photographer's own stars (`stars`) and flag (`reject`) on the photo, read before writing. */
  ownMarks: Record<WritebackKind, boolean>;
}

type TallyKey = keyof ReconcileRunTally;

function changeOf(
  before: ReconcileRunTally,
  after: ReconcileRunTally,
  keys: { updated: TallyKey; cleared: TallyKey; notFound: TallyKey },
  row: { status: string } | null,
): WritebackChange {
  if (after[keys.updated] > before[keys.updated]) return 'writes';
  if (after[keys.cleared] > before[keys.cleared]) return 'removes';
  if (after[keys.notFound] > before[keys.notFound]) return 'not_found';
  if (row?.status === 'skipped') return 'protected';
  return 'none';
}

/**
 * Stands in for the catalog during a preview: reads the live marks, writes nothing
 * and reports each write as done, so the plan says what a write would change.
 */
function previewCatalog(real: WritebackCatalogWriter): WritebackCatalogWriter {
  return {
    readLive: (k) => real.readLive(k),
    readPickRating: (k) => real.readPickRating(k),
    hasAppStars: (k, r) => real.hasAppStars(k, r),
    hasAppReject: (k) => real.hasAppReject(k),
    removeAutoStarsKeyword: () => undefined,
    removeAutoRejectKeyword: () => undefined,
    writeStars: () => 'updated',
    writeReject: () => 'updated',
    clearStars: () => 'updated',
    clearReject: () => 'updated',
    replaceStars: () => 'updated',
    undoStars: () => 'updated',
    undoReject: () => 'updated',
    imageLocalId: (k) => real.imageLocalId(k),
  };
}

export type WritebackMode = 'write' | 'preview';

export interface WalkResult {
  counts: WritebackReconcileCounts;
  /** Why the live marks could not be read; nothing was planned or written then. */
  liveReadError: string | null;
  scope: number;
}

/**
 * Plan each photo against its live marks and, in `write` mode, write it.
 * `preview` opens the catalog only to read: nothing reaches it, and the
 * per-photo state is left as it is.
 */
export async function walkWriteback(
  db: Db,
  opts: ReconcileOptions,
  mode: WritebackMode,
  onPhoto?: (outcome: WritebackPhotoOutcome) => void,
): Promise<WalkResult> {
  const preview = mode === 'preview';
  const settings = getLrWritebackSettings(db);
  const tally = emptyRunTally();
  const base = countsFromDb(db, tally);
  const mutations = {
    catalog_updated_stars: 0,
    catalog_updated_reject: 0,
    catalog_cleared_reject: 0,
    cloud: { pushed: 0, not_synced: 0, unreadable: 0 },
  };
  const wantKind = (k: WritebackKind) => !opts.kinds || opts.kinds.includes(k);
  const doStars = settings.write_stars && wantKind('stars');
  const doReject = settings.write_reject && wantKind('reject');
  const keys = listVerdictImageKeys(db, opts.imageKeys);
  if (!doStars && !doReject) {
    return { counts: { ...base, ...mutations }, liveReadError: null, scope: keys.length };
  }

  const catalogPath = opts.catalogPath ?? catalogPathFromConfig();
  const writeStatus = describeCatalogWriteStatus(db);
  if (!catalogPath) {
    return {
      counts: { ...base, ...mutations },
      liveReadError: preview ? (writeStatus.reason ?? 'No catalog configured.') : null,
      scope: keys.length,
    };
  }

  const catalogKind =
    getLibraryMeta(db, CATALOG_KIND_META_KEY) ?? inferCatalogKind(catalogPath);
  const isFolder = catalogKind === 'folder';

  let canWrite = writeStatus.available && writeStatus.path === catalogPath;
  if (preview && !canWrite) {
    return {
      counts: { ...base, ...mutations },
      liveReadError: writeStatus.reason ?? 'The catalog cannot be read right now.',
      scope: keys.length,
    };
  }
  const starsSlug = resolveStarsProfileSlug(db, settings);
  const starsProfile = starsSlug ? getCullProfile(db, starsSlug) : null;
  const starsVersionId = starsProfile?.versionId ?? null;
  const yieldState = createEventLoopYieldState();
  const isCancelled = opts.isCancelled ?? (() => false);

  let lrcatSession: WritebackCatalogWriterSession | null = null;
  let folderSession: Awaited<ReturnType<typeof openFolderWritebackWriterSession>> | null = null;
  let cloud: CloudDocstore | null = null;
  if (canWrite) {
    try {
      if (isFolder) {
        folderSession = await openFolderWritebackWriterSession(catalogPath, db);
      } else {
        if (!preview) {
          raiseIfCatalogLocked(catalogPath);
          backupCatalogIfNeeded(catalogPath);
        }
        lrcatSession = openWritebackCatalogWriter(catalogPath, db);
        if (!preview) cloud = openCloudDocstore(lrcatSession.catalogConn, catalogPath);
      }
    } catch (e) {
      if (!preview) throw e;
      lrcatSession?.close();
      await folderSession?.close();
      return {
        counts: { ...base, ...mutations },
        liveReadError: e instanceof Error ? e.message : String(e),
        scope: keys.length,
      };
    }
  }
  const realWriter: WritebackCatalogWriter | null = lrcatSession?.writer ?? folderSession?.writer ?? null;
  const catalogWriter = preview && realWriter ? previewCatalog(realWriter) : realWriter;

  let lockStopped = false;
  const folderWriter = folderSession?.writer ?? null;
  const progressLabel = isFolder ? 'Photo file write-back' : 'Lightroom Classic write-back';

  const run: WritebackPlanRun = {
    db,
    catalog: catalogWriter,
    tally,
    starsVersionId,
  };

  const persist = (row: Omit<LrWritebackStateRow, 'updated_at'>, wrote: boolean) => {
    libraryWrite(db, () => {
      upsertWritebackState(db, row);
      if (wrote && opts.runId && row.status === 'written' && row.written_at) {
        recordWritebackWrite(db, opts.runId, row.image_key, row.kind, row.written_at);
      }
    });
  };

  let liveReadError: string | null = null;
  try {
    outer: for (let i = 0; i < keys.length; i += WRITE_CHUNK_SIZE) {
      if (await pollCancelAndYield(db, isCancelled, yieldState)) break;
      const chunk = keys.slice(i, i + WRITE_CHUNK_SIZE);
      const done = Math.min(i + chunk.length, keys.length);
      opts.onProgress?.(
        keys.length ? Math.round((done / keys.length) * 100) : 100,
        `${progressLabel} (${done}/${keys.length})`,
      );
      if (folderWriter) {
        await folderWriter.prefetch(chunk);
      }
      for (const imageKey of chunk) {
        if (
          Date.now() - yieldState.lastYieldAt >= EVENT_LOOP_YIELD_BUDGET_MS &&
          (await pollCancelAndYield(db, isCancelled, yieldState))
        ) {
          break outer;
        }
        if (!preview && !isFolder && canWrite && isCatalogLocked(catalogPath)) lockStopped = true;
        const writeNow = canWrite && !lockStopped && catalogWriter !== null;
        let live = catalogWriter?.readPickRating(imageKey) ?? null;
        if (folderWriter && writeNow) {
          live = await folderWriter.refreshLiveFromDisk(imageKey);
        }
        const decision = decideWriteback(db, settings, imageKey, starsSlug);
        const photo = { imageKey, live, writeNow, decision };
        const outcome: WritebackPhotoOutcome = {
          imageKey,
          stars: 'none',
          reject: 'none',
          rating: null,
          setAsideByYou: decision.reject.why === 'set_aside_by_hand' || decision.stars.why === 'set_aside_by_hand',
          ownMarks: catalogWriter ? ownMarks(catalogWriter, imageKey) : { stars: false, reject: false },
        };

        if (doReject) {
          const before = { ...tally };
          const row = await planRejectPhoto(run, photo);
          outcome.reject = changeOf(
            before,
            tally,
            { updated: 'catalog_updated_reject', cleared: 'catalog_cleared_reject', notFound: 'image_not_found_reject' },
            row,
          );
          if (row && !preview) persist(row, outcome.reject === 'writes');
        }
        if (doStars) {
          const before = { ...tally };
          const row = await planStarsPhoto(run, photo);
          outcome.stars = changeOf(
            before,
            tally,
            { updated: 'catalog_updated_stars', cleared: 'catalog_cleared_stars', notFound: 'image_not_found_stars' },
            row,
          );
          if (outcome.stars === 'writes') outcome.rating = decision.stars.rating;
          if (row && !preview) persist(row, outcome.stars === 'writes');
        }
        if (!preview && writeNow && cloud && lrcatSession) {
          carryToCloud(db, cloud, lrcatSession.catalogConn, lrcatSession.writer, imageKey, settings, mutations.cloud);
        }
        onPhoto?.(outcome);
      }
    }
  } catch (e) {
    if (!preview) throw e;
    liveReadError = e instanceof Error ? e.message : String(e);
  } finally {
    closeCloudDocstore(cloud);
    lrcatSession?.close();
    await folderSession?.close();
  }

  mutations.catalog_updated_stars = tally.catalog_updated_stars;
  mutations.catalog_updated_reject = tally.catalog_updated_reject;
  mutations.catalog_cleared_reject = tally.catalog_cleared_reject;

  return { counts: { ...countsFromDb(db, tally), ...mutations }, liveReadError, scope: keys.length };
}

export async function reconcileLrWriteback(db: Db, opts: ReconcileOptions): Promise<WritebackReconcileCounts> {
  return (await walkWriteback(db, opts, 'write')).counts;
}
