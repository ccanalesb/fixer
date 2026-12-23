/**
 * Schema v27: the aesthetics annotation signal's per-photo readout lives in its own table, written by
 * a detection run (like frame substance, faces+pose, eye-state and emotion) and read at decide time.
 * A photo with no row has never been judged; a row with null `score` was judged but produced no
 * measurement.
 */
import type { Db } from '../connection.js';

export function upgradeAesthetics(db: Db): void {
  const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'image_aesthetics'").get();
  if (exists) return;
  db.exec(`
    CREATE TABLE image_aesthetics (
        image_key TEXT PRIMARY KEY,
        score REAL,
        detector_version TEXT NOT NULL,
        judged_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}
