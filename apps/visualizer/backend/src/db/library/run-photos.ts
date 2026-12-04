/**
 * The photos a run is about, recorded once when it selects them: its scope, and
 * among them the ones it checked (had work for). A photo already decided, described
 * or scored is in the scope but not checked.
 *
 * A run is one top-level job in `visualizer.db`; its photos live here, in
 * `library.db`, so they can be joined against decisions, descriptions and scores.
 * A resumed run adds nothing new for photos it already recorded, so its results
 * page keeps showing the scope the photographer asked for.
 *
 * The table is created by `createLibrarySchema` on every open, so an existing
 * library gains it without a version change; readers still tolerate its absence
 * on a read-only connection to a library that was never opened read-write since.
 */
import type { Db } from '../connection.js';
import { photoDecisionSql } from './photo-decisions.js';

export const RUN_PHOTOS_SQL = `
CREATE TABLE IF NOT EXISTS run_photos (
    job_id TEXT NOT NULL,
    image_key TEXT NOT NULL,
    PRIMARY KEY (job_id, image_key)
);

CREATE TABLE IF NOT EXISTS run_checked_photos (
    job_id TEXT NOT NULL,
    image_key TEXT NOT NULL,
    PRIMARY KEY (job_id, image_key)
);
`;

function hasTable(db: Db, name: 'run_photos' | 'run_checked_photos'): boolean {
  return db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined;
}

const hasRunPhotosTable = (db: Db): boolean => hasTable(db, 'run_photos');

/**
 * Record `scopeKeys` as the run's photos and `checkedKeys` (some of them) as the ones it checks.
 * Does NOT commit — call inside `libraryWrite`.
 */
export function recordRunPhotos(
  db: Db,
  jobId: string,
  scopeKeys: readonly string[],
  checkedKeys: readonly string[] = scopeKeys,
): void {
  db.exec(RUN_PHOTOS_SQL);
  const insert = db.prepare('INSERT OR IGNORE INTO run_photos (job_id, image_key) VALUES (?, ?)');
  for (const key of scopeKeys) insert.run(jobId, key);
  const checked = db.prepare('INSERT OR IGNORE INTO run_checked_photos (job_id, image_key) VALUES (?, ?)');
  for (const key of checkedKeys) checked.run(jobId, key);
}

/** The photos the run checked, in key order. */
export function listRunCheckedKeys(db: Db, jobId: string): string[] {
  if (!hasTable(db, 'run_checked_photos')) return [];
  return (
    db.prepare('SELECT image_key FROM run_checked_photos WHERE job_id = ? ORDER BY image_key').all(jobId) as {
      image_key: string;
    }[]
  ).map((r) => r.image_key);
}

export function countRunCheckedPhotos(db: Db, jobId: string): number {
  if (!hasTable(db, 'run_checked_photos')) return 0;
  const row = db.prepare('SELECT COUNT(*) AS c FROM run_checked_photos WHERE job_id = ?').get(jobId) as { c: number };
  return Math.trunc(row.c);
}

/** Every photo the run recorded, in key order. */
export function listRunPhotoKeys(db: Db, jobId: string): string[] {
  if (!hasRunPhotosTable(db)) return [];
  return (
    db.prepare('SELECT image_key FROM run_photos WHERE job_id = ? ORDER BY image_key').all(jobId) as {
      image_key: string;
    }[]
  ).map((r) => r.image_key);
}

export function countRunPhotos(db: Db, jobId: string): number {
  if (!hasRunPhotosTable(db)) return 0;
  const row = db.prepare('SELECT COUNT(*) AS c FROM run_photos WHERE job_id = ?').get(jobId) as { c: number };
  return Math.trunc(row.c);
}

export interface RunDecisionKeys {
  kept: string[];
  setAside: string[];
  /** Neither kept nor set aside yet: never decided, or waiting on a stage. */
  undecided: string[];
}

/**
 * The run's photos by their current decision, as Photos shows it: the photographer's own latest
 * Keep or Set aside wins, otherwise culling's verdict decides.
 */
export function runPhotosByDecision(db: Db, jobId: string): RunDecisionKeys {
  const out: RunDecisionKeys = { kept: [], setAside: [], undecided: [] };
  if (!hasRunPhotosTable(db)) return out;
  const rows = db
    .prepare(
      `SELECT r.image_key AS image_key, ${photoDecisionSql('r.image_key')} AS decision
       FROM run_photos r
       WHERE r.job_id = ?
       ORDER BY r.image_key`,
    )
    .all(jobId) as { image_key: string; decision: 'kept' | 'set_aside' | 'not_checked' }[];
  for (const r of rows) {
    if (r.decision === 'kept') out.kept.push(r.image_key);
    else if (r.decision === 'set_aside') out.setAside.push(r.image_key);
    else out.undecided.push(r.image_key);
  }
  return out;
}

/**
 * The folder every one of the run's photos is in, by its last path segment, or
 * `null` when they span several folders (or the run has none).
 */
export function commonRunFolderName(db: Db, jobId: string): string | null {
  if (!hasRunPhotosTable(db)) return null;
  const rows = db
    .prepare(
      `SELECT DISTINCT rtrim(i.filepath, replace(replace(i.filepath, '/', ''), '\\', '')) AS dir
       FROM run_photos r JOIN images i ON i.key = r.image_key
       WHERE r.job_id = ? LIMIT 2`,
    )
    .all(jobId) as { dir: string | null }[];
  if (rows.length !== 1) return null;
  const dir = (rows[0]!.dir ?? '').replace(/[\\/]+$/, '');
  const name = dir.split(/[\\/]/).pop() ?? '';
  return name.trim() || null;
}
