/**
 * Resolve a parsed catalog-list query into the filters and sorting the query layer runs on.
 *
 * Every rule the list route enforces (run filter, perspective existence, score bounds) lives here, so
 * the route and a run scoped to everything the grid lists agree on the same set of photos.
 */
import type { Db } from '../../db/connection.js';
import type { CatalogImageFilters, SortByDate, SortByScore } from '../../db/library/catalog-query.js';
import { runPhotoKeysForRun } from '../../runs/run-photos-filter.js';
import { worthShowingKeys } from '../../identity/suggest-post.js';
import { lensExemplarKeys } from '../../identity/mirror.js';
import { validateScorePerspectiveExists } from '../../utils/score-perspective.js';
import type { CatalogListParams } from './query-params.js';

export interface ResolvedCatalogListQuery {
  filters: CatalogImageFilters;
  /** A named list (Worth showing, Your style) the results are limited to and ordered by. */
  keysIn: string[] | null;
  sortByCull: boolean;
  sortByQuality: boolean;
  scorePerspective: string | null;
  sortByScore: SortByScore | null;
  sortByDate: SortByDate | null;
}

export type CatalogListResolution =
  | { ok: true; query: ResolvedCatalogListQuery }
  | { ok: false; status: 400 | 404; error: string };

export function resolveCatalogListQuery(db: Db, parsed: CatalogListParams): CatalogListResolution {
  const {
    filters,
    scorePerspectiveRaw,
    sortByScore,
    sortByDate,
    worthShowing,
    strongestForRaw,
    sortBySignal,
    sortByQuality,
    runId,
    runDecision,
  } = parsed;

  if (runId !== null) {
    const keys = runPhotoKeysForRun(db, runId, runDecision);
    if (keys === null) return { ok: false, status: 404, error: 'Run not found' };
    filters.onlyKeys = keys;
  }

  const sp = validateScorePerspectiveExists(db, scorePerspectiveRaw || null);
  if (sp.error) return { ok: false, status: 400, error: sp.error };

  // These two rules are checked against the *validated* slug, so an unknown
  // perspective reports the unknown-perspective error rather than this one.
  if (sortByScore && !sp.slug) {
    return { ok: false, status: 400, error: 'sort_by_score requires score_perspective' };
  }
  if (filters.minScore !== null && filters.minScore !== undefined && !sp.slug) {
    return { ok: false, status: 400, error: 'min_score requires score_perspective' };
  }

  let keysIn: string[] | null = null;
  if (worthShowing) keysIn = worthShowingKeys(db);
  if (strongestForRaw) {
    let strongest: string[];
    try {
      strongest = lensExemplarKeys(db, strongestForRaw);
    } catch (e) {
      if (e instanceof RangeError) return { ok: false, status: 400, error: e.message };
      throw e;
    }
    const inList = keysIn === null ? null : new Set(keysIn);
    keysIn = inList === null ? strongest : strongest.filter((k) => inList.has(k));
  }

  return {
    ok: true,
    query: {
      filters,
      keysIn,
      sortByCull: sortBySignal === 'cull',
      sortByQuality,
      scorePerspective: sp.slug,
      sortByScore,
      sortByDate,
    },
  };
}
