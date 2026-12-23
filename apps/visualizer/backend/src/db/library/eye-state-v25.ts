/**
 * Schema v25: the eye-state local signal's per-photo readout lives in its own table, written by a
 * detection run (like frame substance and faces+pose) and read at decide time. A photo with no row
 * has never been judged; a row with null `left_eye_open`/`right_eye_open` was judged but produced
 * no measurement.
 */
import type { Db } from '../connection.js';

export function upgradeEyeState(db: Db): void {
  const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'image_eye_state'").get();
  if (exists) return;
  db.exec(`
    CREATE TABLE image_eye_state (
        image_key TEXT PRIMARY KEY,
        left_eye_open REAL,
        right_eye_open REAL,
        detector_version TEXT NOT NULL,
        judged_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}
