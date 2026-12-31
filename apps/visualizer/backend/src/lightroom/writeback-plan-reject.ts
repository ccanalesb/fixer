import { getWritebackState, type LrWritebackStateRow } from '../db/library/lr-writeback-state.js';
import {
  adoptWrittenRejectState,
  catalogHasAppReject,
  liveMatchesWritten,
  notFoundState,
  ownMarks,
  stayPendingOnFileWriteFailure,
  syncWrittenFromLiveCatalog,
  userChangedAfterWrite,
  type WritebackPlanPhoto,
  type WritebackPlanRun,
} from './writeback-shared.js';
import {
  markSkipped,
  markUndone,
  pendingState,
  requeuePending,
  skippedState,
  writtenState,
} from './writeback-state.js';

export async function planRejectPhoto(
  run: WritebackPlanRun,
  photo: WritebackPlanPhoto,
): Promise<Omit<LrWritebackStateRow, 'updated_at'> | null> {
  const { db, catalog, tally } = run;
  const { imageKey, live, writeNow, decision } = photo;
  const row = getWritebackState(db, imageKey, 'reject');
  const want = decision.reject.want;

  if (catalog && live === null) {
    return notFoundState(imageKey, 'reject', row, tally);
  }

  if (live && row && userChangedAfterWrite('reject', live, row)) {
    if (catalog && writeNow) await Promise.resolve(catalog.removeAutoRejectKeyword(imageKey));
    if ((live.pick ?? 0) !== 0) return markSkipped(row);
    // Unflagging the app's reject in Lightroom is an undo: never written again.
    return markUndone(row);
  }

  if (!want) {
    if (catalog && writeNow && catalogHasAppReject(catalog, imageKey)) {
      await Promise.resolve(catalog.clearReject(imageKey));
      tally.catalog_cleared_reject += 1;
      if (row) return requeuePending(row);
      return null;
    }
    if (row?.status === 'written' && live && liveMatchesWritten('reject', live, row) && catalog && writeNow) {
      await Promise.resolve(catalog.clearReject(imageKey));
      tally.catalog_cleared_reject += 1;
      return requeuePending(row);
    }
    if (row?.status === 'written' && live && !liveMatchesWritten('reject', live, row)) {
      return requeuePending(row);
    }
    return null;
  }

  if (row?.status === 'undone') return null;

  if (live && catalog) {
    const synced = syncWrittenFromLiveCatalog(
      catalog,
      'reject',
      imageKey,
      null,
      true,
      live,
      null,
      row?.before_pick ?? live.pick ?? 0,
    );
    if (synced && row?.status !== 'written') return synced;
  }

  if (!live) {
    return pendingState(imageKey, 'reject', {
      before_pick: row?.before_pick ?? null,
      written_pick: row?.written_pick ?? null,
      written_at: row?.written_at ?? null,
    });
  }

  if (live.pick !== null && live.pick !== 0) {
    if (live.pick === -1 && catalog && catalogHasAppReject(catalog, imageKey) && want) {
      return adoptWrittenRejectState(imageKey, row, row?.before_pick ?? 0);
    }
    return skippedState(imageKey, 'reject', {
      before_pick: live.pick,
      written_pick: row?.written_pick ?? null,
      written_at: row?.written_at ?? null,
    });
  }

  if (row?.status === 'written' && liveMatchesWritten('reject', live, row)) return null;

  // Stars the photographer gave by hand keep Fixer's reject off.
  if (catalog && ownMarks(catalog, imageKey).stars) {
    return skippedState(imageKey, 'reject', {
      before_pick: live.pick ?? 0,
      written_pick: row?.written_pick ?? null,
      written_at: row?.written_at ?? null,
    });
  }

  if (!writeNow || !catalog) {
    return pendingState(imageKey, 'reject', {
      before_pick: live.pick ?? 0,
      written_pick: row?.written_pick ?? null,
      written_at: row?.written_at ?? null,
    });
  }

  const beforePick = live.pick ?? 0;
  const result = await Promise.resolve(catalog.writeReject(imageKey));
  if (result === 'image_not_found') return notFoundState(imageKey, 'reject', row, tally);
  if (result === 'mtime_conflict' || result === 'readonly_error') {
    return stayPendingOnFileWriteFailure(imageKey, 'reject', row, tally, result);
  }
  if (result !== 'updated') {
    if (catalogHasAppReject(catalog, imageKey)) {
      return adoptWrittenRejectState(imageKey, row, beforePick);
    }
    return skippedState(imageKey, 'reject', {
      before_pick: beforePick,
      written_pick: row?.written_pick ?? null,
      written_at: row?.written_at ?? null,
    });
  }
  tally.catalog_updated_reject += 1;
  return writtenState(imageKey, 'reject', { before_pick: beforePick, written_pick: -1 });
}
