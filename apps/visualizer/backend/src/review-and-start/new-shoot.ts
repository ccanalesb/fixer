/**
 * A new shoot: the photos a sync found since the last run, offered on Home and turned into a
 * Review and start request with the last run's choices and those photos as the scope.
 */
import type { Db } from '../db/connection.js';
import { readNewPhotos } from '../db/library/new-photos.js';
import { DEFAULT_WORK_REQUEST, type WorkRequest } from './request.js';
import { lastStartedRequest, saveDraft } from './store.js';

export interface NewShoot {
  /** Photos found since the last run that are still in the archive. */
  count: number;
  /** When they were taken, as Home says it: `Oct 24`, `Oct 22–24`, `Oct 30 – Nov 2`. Null when no photo has a date. */
  when: string | null;
  first_date: string | null;
  last_date: string | null;
  /** The folder they share, when they all sit in one. */
  folder: string | null;
  folder_name: string | null;
  /** When a sync last found one of them. */
  found_at: string;
  /** What the request's scope is called once the photographer accepts. */
  label: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `YYYY-MM-DD` from a capture date, read as written: capture dates are the camera's local time. */
function dayOf(dateTaken: string | null): string | null {
  const m = dateTaken ? /^(\d{4})-(\d{2})-(\d{2})/.exec(dateTaken) : null;
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function parts(day: string): { y: number; m: string; d: number } {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return { y, m: MONTHS[m - 1] ?? '', d };
}

/** The days a shoot spans, short; the year only when it is not this year or the shoot crosses one. */
export function shootDays(first: string, last: string, thisYear = new Date().getFullYear()): string {
  const a = parts(first);
  const b = parts(last);
  const year = (y: number) => (y === thisYear ? '' : `, ${y}`);
  if (first === last) return `${a.m} ${a.d}${year(a.y)}`;
  if (a.y !== b.y) return `${a.m} ${a.d}, ${a.y} – ${b.m} ${b.d}, ${b.y}`;
  if (a.m === b.m) return `${a.m} ${a.d}–${b.d}${year(a.y)}`;
  return `${a.m} ${a.d} – ${b.m} ${b.d}${year(a.y)}`;
}

function parentOf(filepath: string): string {
  const cut = Math.max(filepath.lastIndexOf('/'), filepath.lastIndexOf('\\'));
  return cut > 0 ? filepath.slice(0, cut) : '';
}

function baseName(folder: string): string {
  const cut = Math.max(folder.lastIndexOf('/'), folder.lastIndexOf('\\'));
  return folder.slice(cut + 1);
}

const CHUNK = 500;

/** The photos found since the last run that are still in the archive, with what Home says about them. */
export function findNewShoot(db: Db): { shoot: NewShoot; keys: string[] } | null {
  const record = readNewPhotos(db);
  if (!record) return null;
  const rows: { key: string; filepath: string | null; date_taken: string | null }[] = [];
  for (let i = 0; i < record.keys.length; i += CHUNK) {
    const chunk = record.keys.slice(i, i + CHUNK);
    rows.push(
      ...(db
        .prepare(
          `SELECT key, filepath, date_taken FROM images
           WHERE key IN (${chunk.map(() => '?').join(',')}) AND catalog_missing_since IS NULL`,
        )
        .all(...chunk) as typeof rows),
    );
  }
  if (!rows.length) return null;

  const days = rows.map((r) => dayOf(r.date_taken)).filter((d): d is string => d !== null).sort();
  const first = days[0] ?? null;
  const last = days[days.length - 1] ?? null;
  const when = first && last ? shootDays(first, last) : null;
  const folders = new Set(rows.map((r) => parentOf(r.filepath ?? '')));
  const folder = folders.size === 1 ? ([...folders][0] ?? '') || null : null;
  const folderName = folder ? baseName(folder) || null : null;
  const count = rows.length;
  const photos = `${count.toLocaleString('en-US')} new ${count === 1 ? 'photo' : 'photos'}`;
  const label = folderName ? `${folderName} · ${photos}` : when ? `${photos} from ${when}` : photos;
  return {
    shoot: {
      count,
      when,
      first_date: first,
      last_date: last,
      folder,
      folder_name: folderName,
      found_at: record.found_at,
      label,
    },
    keys: rows.map((r) => r.key),
  };
}

/**
 * Keep as the draft a request for the new shoot: the last run's capabilities, criteria and models,
 * with the shoot as its scope. Null when there is no new shoot.
 */
export function draftForNewShoot(db: Db): WorkRequest | null {
  const found = findNewShoot(db);
  if (!found) return null;
  const base = lastStartedRequest(db) ?? DEFAULT_WORK_REQUEST;
  const request: WorkRequest = {
    ...base,
    scope: { kind: 'selection', folder: null, date_filter: null, image_keys: found.keys, label: found.shoot.label },
  };
  saveDraft(db, request);
  return request;
}
