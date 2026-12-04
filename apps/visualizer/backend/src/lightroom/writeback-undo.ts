/**
 * Undo what Fixer wrote: one mark on one photo, or everything a run wrote.
 *
 * A mark is put back only while the catalog (or the file) still holds what Fixer
 * wrote; a mark the photographer changed since is theirs and is left as it is.
 */
import type { Db } from '../db/connection.js';
import { getImage } from '../db/library/catalog.js';
import { getWritebackState, upsertWritebackState, type LrWritebackStateRow } from '../db/library/lr-writeback-state.js';
import { listCurrentRunWrites } from '../db/library/lr-writeback-writes.js';
import { libraryWrite } from '../db/library/write.js';
import type { WritebackKind } from './writeback-types.js';
import { backupCatalogIfNeeded, raiseIfCatalogLocked, type LivePickRating } from './writer.js';
import { closeCloudDocstore, openCloudDocstore, pushPhotoToCloud, type CloudDocstore } from './cloud-sync/docstore.js';
import { liveMatchesWritten } from './writeback-shared.js';
import { openWritebackCatalogWriter } from './writeback-catalog-writer.js';
import { CATALOG_KIND_META_KEY, inferCatalogKind } from '../catalog-library.js';
import { getLibraryMeta } from '../db/library/bootstrap.js';
import { openFolderWritebackWriterSession } from '../folder/xmp-writeback-writer.js';
import type { PickRatingWriteResult } from './writer.js';
import { folderUndoFailureReason } from './writeback-undo-reasons.js';

interface UndoSession {
  isFolder: boolean;
  prefetch(imageKeys: readonly string[]): Promise<void>;
  readLive(imageKey: string): LivePickRating | null;
  /** Put the mark back; `null` when it worked, otherwise why not. */
  undo(row: LrWritebackStateRow): Promise<string | null>;
  /** Take Fixer's keyword for the mark off, leaving the mark itself as it is. */
  removeKeyword(row: LrWritebackStateRow): Promise<void>;
  close(): Promise<void>;
}

async function openUndoSession(db: Db, catalogPath: string, writing: boolean): Promise<UndoSession> {
  const kindMeta = getLibraryMeta(db, CATALOG_KIND_META_KEY) ?? inferCatalogKind(catalogPath);
  if (kindMeta === 'folder') {
    const folder = await openFolderWritebackWriterSession(catalogPath, db);
    return {
      isFolder: true,
      prefetch: (keys) => folder.writer.prefetch(keys),
      readLive: (key) => {
        const live = folder.writer.readLive(key);
        return live ? { pick: live.pick, rating: live.rating } : null;
      },
      async undo(row) {
        const result: PickRatingWriteResult =
          row.kind === 'reject'
            ? await Promise.resolve(folder.writer.undoReject(row.image_key, row.before_pick))
            : await Promise.resolve(folder.writer.undoStars(row.image_key, row.before_rating));
        return result === 'updated' ? null : folderUndoFailureReason(result);
      },
      removeKeyword: (row) =>
        row.kind === 'reject'
          ? folder.writer.removeAutoRejectKeyword(row.image_key)
          : folder.writer.removeAutoStarsKeyword(row.image_key),
      close: () => folder.close(),
    };
  }

  if (writing) {
    raiseIfCatalogLocked(catalogPath);
    backupCatalogIfNeeded(catalogPath);
  }
  const session = openWritebackCatalogWriter(catalogPath, db);
  let cloud: CloudDocstore | null = null;
  try {
    cloud = writing ? openCloudDocstore(session.catalogConn, catalogPath) : null;
  } catch (e) {
    session.close();
    throw e;
  }
  return {
    isFolder: false,
    prefetch: async () => undefined,
    readLive: (key) => session.writer.readPickRating(key),
    async undo(row) {
      if (row.kind === 'reject') session.writer.undoReject(row.image_key, row.before_pick);
      else session.writer.undoStars(row.image_key, row.before_rating);
      const imageId = session.writer.imageLocalId(row.image_key);
      if (cloud && imageId !== null) {
        pushPhotoToCloud(cloud, session.catalogConn, imageId, {
          rating: row.kind === 'stars',
          flag: row.kind === 'reject',
        });
      }
      return null;
    },
    async removeKeyword(row) {
      if (row.kind === 'reject') session.writer.removeAutoRejectKeyword(row.image_key);
      else session.writer.removeAutoStarsKeyword(row.image_key);
    },
    async close() {
      closeCloudDocstore(cloud);
      session.close();
    },
  };
}

/** Fixer put the earlier mark back: the photo is unwritten again, and a later write offers it after its preview. */
function markPutBack(db: Db, row: LrWritebackStateRow): void {
  libraryWrite(db, () => {
    upsertWritebackState(db, {
      ...row,
      status: 'pending',
      written_pick: null,
      written_rating: null,
      written_at: null,
    });
  });
}

/**
 * The photographer changed the mark since Fixer wrote it, as a write would find it: their own mark
 * keeps Fixer's off, and a mark they cleared is not written again.
 */
function markChangedByHand(db: Db, row: LrWritebackStateRow, live: LivePickRating): void {
  const own = row.kind === 'reject' ? (live.pick ?? 0) !== 0 : live.rating !== null;
  const cleared = { ...row, status: 'undone' as const, written_pick: null, written_rating: null, written_at: null };
  libraryWrite(db, () => upsertWritebackState(db, own ? { ...row, status: 'skipped' } : cleared));
}

export async function undoWritebackKind(
  db: Db,
  catalogPath: string,
  imageKey: string,
  kind: WritebackKind,
): Promise<{ ok: boolean; reason?: string }> {
  const row = getWritebackState(db, imageKey, kind);
  const session = await openUndoSession(db, catalogPath, true);
  try {
    if (!row || row.status !== 'written') return { ok: false, reason: 'Nothing to undo.' };
    await session.prefetch([imageKey]);
    const live = session.readLive(imageKey);
    if (!live || !liveMatchesWritten(kind, live, row)) {
      return {
        ok: false,
        reason: session.isFolder
          ? 'The file no longer holds what the app wrote.'
          : 'Lightroom Classic no longer holds what the app wrote.',
      };
    }
    const failed = await session.undo(row);
    if (failed) return { ok: false, reason: failed };
    markPutBack(db, row);
    return { ok: true };
  } finally {
    await session.close();
  }
}

export interface RunUndoPhoto {
  image_key: string;
  filename: string | null;
  stars: boolean;
  reject: boolean;
}

export interface RunUndoOutcome {
  /** Photos the run's writes are still Fixer's last on. */
  photos: number;
  /** Photos that get their earlier marks back (or got them, after undo). */
  restored: number;
  stars: number;
  reject: number;
  /** Photos changed by hand since the run wrote them; left as they are. */
  changed_since: number;
  /** Photos whose undo failed (a file that is read-only or changed meanwhile). */
  failed: number;
  sample: RunUndoPhoto[];
  live_read_error: string | null;
}

const SAMPLE_SIZE = 12;

function filenameOf(db: Db, imageKey: string): string | null {
  const image = getImage(db, imageKey);
  return image?.filename ? String(image.filename) : null;
}

/**
 * Everything `runId` wrote that is still its write: preview what undo would put back,
 * or (`apply`) put it back.
 */
export async function undoRunWrites(
  db: Db,
  catalogPath: string | null,
  runId: string,
  opts: { apply: boolean; unavailableReason?: string | null },
): Promise<RunUndoOutcome> {
  const writes = listCurrentRunWrites(db, runId);
  const keys = [...new Set(writes.map((w) => w.image_key))];
  const out: RunUndoOutcome = {
    photos: keys.length,
    restored: 0,
    stars: 0,
    reject: 0,
    changed_since: 0,
    failed: 0,
    sample: [],
    live_read_error: null,
  };
  if (keys.length === 0) return out;
  if (!catalogPath || opts.unavailableReason) {
    out.live_read_error = opts.unavailableReason ?? 'The catalog cannot be read right now.';
    return out;
  }

  let session: UndoSession;
  try {
    session = await openUndoSession(db, catalogPath, opts.apply);
  } catch (e) {
    out.live_read_error = e instanceof Error ? e.message : String(e);
    return out;
  }
  try {
    await session.prefetch(keys);
    const byKey = new Map<string, WritebackKind[]>();
    for (const w of writes) byKey.set(w.image_key, [...(byKey.get(w.image_key) ?? []), w.kind]);
    for (const key of keys) {
      const live = session.readLive(key);
      const photo: RunUndoPhoto = { image_key: key, filename: null, stars: false, reject: false };
      let changed = false;
      let failed = false;
      for (const kind of byKey.get(key) ?? []) {
        const row = getWritebackState(db, key, kind);
        if (!row || row.status !== 'written') continue;
        if (!live || !liveMatchesWritten(kind, live, row)) {
          changed = true;
          if (opts.apply && live) {
            await session.removeKeyword(row);
            markChangedByHand(db, row, live);
          }
          continue;
        }
        if (opts.apply) {
          const reason = await session.undo(row);
          if (reason) {
            failed = true;
            continue;
          }
          markPutBack(db, row);
        }
        photo[kind] = true;
      }
      if (photo.stars || photo.reject) {
        out.restored += 1;
        if (photo.stars) out.stars += 1;
        if (photo.reject) out.reject += 1;
        if (out.sample.length < SAMPLE_SIZE) out.sample.push({ ...photo, filename: filenameOf(db, key) });
      } else if (failed) {
        out.failed += 1;
      } else if (changed) {
        out.changed_since += 1;
      }
    }
  } catch (e) {
    if (opts.apply) throw e;
    out.live_read_error = e instanceof Error ? e.message : String(e);
  } finally {
    await session.close();
  }
  return out;
}
