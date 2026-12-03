/**
 * The photos a run works on, recorded once when it selects them.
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
import { sentByHandSql } from './sent-by-hand.js';

export const RUN_PHOTOS_SQL = `
CREATE TABLE IF NOT EXISTS run_photos (
    job_id TEXT NOT NULL,
    image_key TEXT NOT NULL,
    PRIMARY KEY (job_id, image_key)
);
`;

function hasRunPhotosTable(db: Db): boolean {
  return (
    db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'run_photos'").get() !== undefined
  );
}

/** Record `imageKeys` as the run's photos. Does NOT commit — call inside `libraryWrite`. */
export function recordRunPhotos(db: Db, jobId: string, imageKeys: readonly string[]): void {
  db.exec(RUN_PHOTOS_SQL);
  const insert = db.prepare('INSERT OR IGNORE INTO run_photos (job_id, image_key) VALUES (?, ?)');
  for (const key of imageKeys) insert.run(jobId, key);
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
 * The run's photos by their current decision. Kept is passed, or sent on by the
 * photographer whatever the verdict; set aside is filtered and not sent on.
 */
export function runPhotosByDecision(db: Db, jobId: string): RunDecisionKeys {
  const out: RunDecisionKeys = { kept: [], setAside: [], undecided: [] };
  if (!hasRunPhotosTable(db)) return out;
  const rows = db
    .prepare(
      `SELECT r.image_key AS image_key,
              CASE
                WHEN v.image_key IS NULL THEN 'undecided'
                WHEN ${sentByHandSql('r')} OR v.verdict = 'passed' THEN 'kept'
                WHEN v.verdict = 'filtered' THEN 'set_aside'
                ELSE 'undecided'
              END AS decision
       FROM run_photos r
       LEFT JOIN cull_verdicts v ON v.image_key = r.image_key
       WHERE r.job_id = ?
       ORDER BY r.image_key`,
    )
    .all(jobId) as { image_key: string; decision: 'kept' | 'set_aside' | 'undecided' }[];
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
