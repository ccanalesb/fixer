/**
 * Which run wrote each Lightroom mark (or each mark in a folder catalog's files).
 *
 * `lr_writeback_state` holds one row per photo and kind: what Fixer last wrote and
 * what was there before. This ledger adds the run behind every write, one row per
 * write, so a photo shows the run that wrote it and a run's writes can be undone
 * together. A write is the run's current one while the state row is still
 * `written` with the same `written_at`.
 *
 * The table is created by `createLibrarySchema` on every open, so an existing
 * library gains it without a version change; readers tolerate its absence on a
 * read-only connection to a library that was never opened read-write since.
 */
import type { Db } from '../connection.js';
import type { WritebackKind } from '../../lightroom/writeback-types.js';

export const LR_WRITEBACK_WRITES_SQL = `
CREATE TABLE IF NOT EXISTS lr_writeback_writes (
    run_id TEXT NOT NULL,
    image_key TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('stars', 'reject')),
    written_at TEXT NOT NULL,
    PRIMARY KEY (run_id, image_key, kind, written_at)
);

CREATE INDEX IF NOT EXISTS idx_lr_writeback_writes_photo
    ON lr_writeback_writes(image_key, kind, written_at);
`;

function hasWritesTable(db: Db): boolean {
  return (
    db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'lr_writeback_writes'").get() !==
    undefined
  );
}

/** Record that `runId` wrote `kind` on the photo at `writtenAt`. Does NOT commit — call inside `libraryWrite`. */
export function recordWritebackWrite(
  db: Db,
  runId: string,
  imageKey: string,
  kind: WritebackKind,
  writtenAt: string,
): void {
  db.exec(LR_WRITEBACK_WRITES_SQL);
  db.prepare(
    'INSERT OR IGNORE INTO lr_writeback_writes (run_id, image_key, kind, written_at) VALUES (?, ?, ?, ?)',
  ).run(runId, imageKey, kind, writtenAt);
}

export interface RunWrite {
  image_key: string;
  kind: WritebackKind;
}

/** What the run wrote that is still in place as Fixer's last write, by photo key then kind. */
export function listCurrentRunWrites(db: Db, runId: string): RunWrite[] {
  if (!hasWritesTable(db)) return [];
  return db
    .prepare(
      `SELECT w.image_key AS image_key, w.kind AS kind
       FROM lr_writeback_writes w
       JOIN lr_writeback_state s
         ON s.image_key = w.image_key AND s.kind = w.kind AND s.written_at = w.written_at
       WHERE w.run_id = ? AND s.status = 'written'
       ORDER BY w.image_key, w.kind`,
    )
    .all(runId) as RunWrite[];
}

/** How many photos the run wrote to, in total and still in place, and when it last wrote. */
export function summarizeRunWrites(
  db: Db,
  runId: string,
): { wrote_photos: number; current_photos: number; last_written_at: string | null } {
  if (!hasWritesTable(db)) return { wrote_photos: 0, current_photos: 0, last_written_at: null };
  const all = db
    .prepare(
      `SELECT COUNT(DISTINCT image_key) AS n, MAX(written_at) AS last
       FROM lr_writeback_writes WHERE run_id = ?`,
    )
    .get(runId) as { n: number; last: string | null };
  const current = new Set(listCurrentRunWrites(db, runId).map((w) => w.image_key));
  return { wrote_photos: Math.trunc(all.n), current_photos: current.size, last_written_at: all.last };
}

/** The run behind the photo's current write of `kind`, or null (nothing written, or written before runs were kept). */
export function runOfCurrentWrite(db: Db, imageKey: string, kind: WritebackKind): string | null {
  if (!hasWritesTable(db)) return null;
  const row = db
    .prepare(
      `SELECT w.run_id AS run_id
       FROM lr_writeback_writes w
       JOIN lr_writeback_state s
         ON s.image_key = w.image_key AND s.kind = w.kind AND s.written_at = w.written_at
       WHERE w.image_key = ? AND w.kind = ? AND s.status = 'written'
       LIMIT 1`,
    )
    .get(imageKey, kind) as { run_id: string } | undefined;
  return row?.run_id ?? null;
}
