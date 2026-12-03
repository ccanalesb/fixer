/**
 * The photos a first run can start with: small, recent sets that give a result in minutes. The rest of
 * the archive is offered after the first result.
 */
import type { Db } from '../db/connection.js';
import { selectCatalogKeys } from '../jobs/handlers/common.js';
import { listPhotoFolders } from '../review-and-start/folders.js';
import type { WorkScope } from '../review-and-start/request.js';

export interface StartingScope {
  id: string;
  label: string;
  detail: string;
  photos: number;
  scope: WorkScope;
}

const NO_SCOPE: Omit<WorkScope, 'kind'> = { folder: null, date_filter: null, image_keys: null, label: null };

const LAST_WEEK_LABEL = 'The last week';

/** Photos (not videos) taken in the last seven days, newest first. */
function lastWeekKeys(db: Db): string[] {
  const inCatalog = new Set(
    selectCatalogKeys(db, { months: null, year: null, minRating: null, undescribedOnly: false }).map(([k]) => k),
  );
  const rows = db
    .prepare("SELECT key FROM images WHERE date_taken >= date('now', '-7 days') ORDER BY date_taken DESC")
    .all() as { key: string }[];
  return rows.map((r) => r.key).filter((k) => inCatalog.has(k));
}

const countIn = (db: Db, months: number): number =>
  selectCatalogKeys(db, { months, year: null, minRating: null, undescribedOnly: false }).length;

function parentOf(filepath: string): string | null {
  const cut = Math.max(filepath.lastIndexOf('/'), filepath.lastIndexOf('\\'));
  return cut > 0 ? filepath.slice(0, cut) : null;
}

/** The folder holding the newest photo, with the photos in it and below it. */
function newestFolder(db: Db): { path: string; label: string; photos: number } | null {
  const row = db
    .prepare('SELECT filepath FROM images WHERE filepath IS NOT NULL AND date_taken IS NOT NULL ORDER BY date_taken DESC LIMIT 1')
    .get() as { filepath: string } | undefined;
  const parent = row ? parentOf(row.filepath) : null;
  if (!parent) return null;
  return listPhotoFolders(db).find((f) => f.path === parent) ?? null;
}

/** The starting scopes on offer, each with how many photos it holds now. */
export function startingScopes(db: Db): StartingScope[] {
  const week = lastWeekKeys(db);
  const scopes: StartingScope[] = [
    {
      id: 'last_week',
      label: LAST_WEEK_LABEL,
      detail: 'Photos taken in the last seven days',
      photos: week.length,
      scope: { ...NO_SCOPE, kind: 'selection', image_keys: week, label: LAST_WEEK_LABEL },
    },
  ];
  const folder = newestFolder(db);
  if (folder) {
    scopes.push({
      id: 'newest_folder',
      label: folder.label,
      detail: 'The folder with your newest photos',
      photos: folder.photos,
      scope: { ...NO_SCOPE, kind: 'folder', folder: folder.path },
    });
  }
  scopes.push(
    {
      id: 'last_month',
      label: 'The last month',
      detail: 'Photos taken in the last month',
      photos: countIn(db, 1),
      scope: { ...NO_SCOPE, kind: 'dates', date_filter: '1months' },
    },
    {
      id: 'last_year',
      label: 'The last 12 months',
      detail: 'Photos taken in the last year',
      photos: countIn(db, 12),
      scope: { ...NO_SCOPE, kind: 'dates', date_filter: '12months' },
    },
  );
  return scopes;
}
