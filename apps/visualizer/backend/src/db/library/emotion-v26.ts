/**
 * Schema v26: the emotion annotation signal's per-photo readout lives in its own table, written by a
 * detection run (like frame substance, faces+pose and eye-state) and read at decide time. A photo
 * with no row has never been judged; a row with null `dominant`/`dominant_prob` was judged but
 * produced no measurement.
 */
import type { Db } from '../connection.js';

export function upgradeEmotion(db: Db): void {
  const exists = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'image_emotion'").get();
  if (exists) return;
  db.exec(`
    CREATE TABLE image_emotion (
        image_key TEXT PRIMARY KEY,
        dominant TEXT,
        dominant_prob REAL,
        anger REAL,
        contempt REAL,
        disgust REAL,
        fear REAL,
        happiness REAL,
        neutral REAL,
        sadness REAL,
        surprise REAL,
        detector_version TEXT NOT NULL,
        judged_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}
