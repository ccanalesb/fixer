/**
 * The request being edited (the draft) and the last request that started, kept in the library so
 * they survive leaving Review and start and quitting Fixer.
 */
import type { Db } from '../db/connection.js';
import { deleteLibraryMeta, getLibraryMeta, setLibraryMeta } from '../db/library/bootstrap.js';
import { clearNewPhotos } from '../db/library/new-photos.js';
import { libraryWrite } from '../db/library/write.js';
import { DEFAULT_WORK_REQUEST, normalizeWorkRequest, type WorkRequest } from './request.js';

const DRAFT_KEY = 'review_and_start.draft';
const LAST_KEY = 'review_and_start.last';

export type RequestSource = 'draft' | 'last' | 'default';

function read(db: Db, key: string): WorkRequest | null {
  const raw = getLibraryMeta(db, key);
  if (raw === null) return null;
  try {
    return normalizeWorkRequest(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** The choices of the last request that started, scope included. */
export function lastStartedRequest(db: Db): WorkRequest | null {
  return read(db, LAST_KEY);
}

/** The draft if there is one; else the last request's choices; else Fixer's defaults. */
export function currentWorkRequest(db: Db): { request: WorkRequest; source: RequestSource } {
  const draft = read(db, DRAFT_KEY);
  if (draft) return { request: draft, source: 'draft' };
  const last = read(db, LAST_KEY);
  if (last) {
    // A selection, and culling profiles chosen for one run, belong to that run; the rest of the choices carry over.
    const scope = last.scope.kind === 'selection' ? DEFAULT_WORK_REQUEST.scope : last.scope;
    return { request: { ...last, scope, culling_profiles: null, profiles_combine: null }, source: 'last' };
  }
  return { request: DEFAULT_WORK_REQUEST, source: 'default' };
}

export function saveDraft(db: Db, request: WorkRequest): void {
  libraryWrite(db, () => setLibraryMeta(db, DRAFT_KEY, JSON.stringify(request)));
}

export function discardDraft(db: Db): void {
  libraryWrite(db, () => deleteLibraryMeta(db, DRAFT_KEY));
}

/**
 * A request that started: its choices prefill the next one, the draft is done, and photos found
 * before it are no longer new since the last run.
 */
export function recordStarted(db: Db, request: WorkRequest): void {
  libraryWrite(db, () => {
    setLibraryMeta(db, LAST_KEY, JSON.stringify(request));
    deleteLibraryMeta(db, DRAFT_KEY);
    clearNewPhotos(db);
  });
}
