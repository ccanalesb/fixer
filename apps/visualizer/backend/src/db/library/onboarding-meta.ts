/**
 * Where setup's step and choices are kept (`library_meta`), and the state a new library starts with.
 */
import type { Db } from '../connection.js';
import { getLibraryMeta, setLibraryMeta } from './bootstrap.js';

export const ONBOARDING_META_KEY = 'onboarding';

/** A new library begins setup on the step after the archive. Does NOT commit — call inside `libraryWrite`. */
export function seedOnboarding(db: Db): void {
  if (getLibraryMeta(db, ONBOARDING_META_KEY) !== null) return;
  setLibraryMeta(db, ONBOARDING_META_KEY, JSON.stringify({ step: 'capabilities' }));
}
