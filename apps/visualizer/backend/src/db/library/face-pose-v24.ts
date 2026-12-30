/**
 * Schema v24: the faces+pose local signal's per-photo readout lives in its own table, written by a
 * detection run (like frame substance) and read at decide time. A photo with no row has never been
 * judged; a row with null `face_count`/`max_abs_yaw` was judged but produced no measurement.
 */
import type { Db } from '../connection.js';

export function upgradeFacePose(db: Db): void {
  const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'image_face_pose'").get();
  if (exists) return;
  db.exec(`
    CREATE TABLE image_face_pose (
        image_key TEXT PRIMARY KEY,
        face_count INTEGER,
        max_abs_yaw REAL,
        face_x REAL,
        face_y REAL,
        face_w REAL,
        face_h REAL,
        detector_version TEXT NOT NULL,
        judged_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}
