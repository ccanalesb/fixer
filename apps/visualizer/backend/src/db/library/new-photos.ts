/**
 * Photos a sync added since the last run started, kept in `library_meta` so Home can offer them
 * as a new shoot.
 *
 * The first import is not recorded: every photo is new then, and first use offers them instead.
 */
import type { Db } from '../connection.js';
import { nowIsoUtc } from '../../utils/datetime.js';
import { deleteLibraryMeta, firstCatalogImportCompleted, getLibraryMeta, setLibraryMeta } from './bootstrap.js';

const NEW_PHOTOS_META_KEY = 'new_since_last_run';

export interface NewPhotosRecord {
  keys: string[];
  /** When a sync last found one of them. */
  found_at: string;
}

export function readNewPhotos(db: Db): NewPhotosRecord | null {
  const raw = getLibraryMeta(db, NEW_PHOTOS_META_KEY);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<NewPhotosRecord>;
    const keys = Array.isArray(parsed.keys) ? parsed.keys.map(String) : [];
    if (!keys.length) return null;
    return { keys, found_at: typeof parsed.found_at === 'string' ? parsed.found_at : '' };
  } catch {
    return null;
  }
}

/** Add photos a sync just inserted. Does NOT commit — call inside `libraryWrite`. */
export function recordNewPhotos(db: Db, keys: readonly string[]): void {
  if (!keys.length || !firstCatalogImportCompleted(db)) return;
  const known = readNewPhotos(db)?.keys ?? [];
  const merged = [...new Set([...known, ...keys])];
  setLibraryMeta(db, NEW_PHOTOS_META_KEY, JSON.stringify({ keys: merged, found_at: nowIsoUtc() }));
}

/** A run started: what was new is now part of it. Does NOT commit — call inside `libraryWrite`. */
export function clearNewPhotos(db: Db): void {
  deleteLibraryMeta(db, NEW_PHOTOS_META_KEY);
}
