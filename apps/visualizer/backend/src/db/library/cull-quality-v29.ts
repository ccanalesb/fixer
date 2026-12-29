/**
 * Schema v29: a quality outcome's pick (`bucket`) is null when the pass made no pick for the photo —
 * manual mode decides nothing and assisted mode only picks the photos it flags. SQLite cannot change a
 * CHECK in place, so `cull_quality_results` is rebuilt with its rows kept.
 */
import type { Db } from '../connection.js';

export const CULL_QUALITY_RESULTS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS cull_quality_results (
    image_key TEXT PRIMARY KEY,
    run_id INTEGER NOT NULL,
    bucket TEXT
        CHECK (bucket IS NULL OR bucket IN ('selected','highlights','duplicates','blurred','closed_eyes','maybe','unrated')),
    flags_json TEXT NOT NULL,
    sharpness_score INTEGER NOT NULL,
    score REAL NOT NULL,
    duplicate_group_id TEXT,
    duplicate_rank INTEGER,
    duplicate_best INTEGER NOT NULL DEFAULT 0,
    duplicate_group_size INTEGER,
    rating INTEGER NOT NULL DEFAULT 0,
    label TEXT,
    keywords_json TEXT NOT NULL DEFAULT '[]',
    reasons_json TEXT NOT NULL DEFAULT '[]',
    computed_at TEXT NOT NULL
);
`;

export function upgradeCullQualityBucketNullable(db: Db): void {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'cull_quality_results'")
    .get() as { sql: string } | undefined;
  if (!row || row.sql.includes('bucket IS NULL')) return;
  db.exec('ALTER TABLE cull_quality_results RENAME TO cull_quality_results_before_v29');
  db.exec('DROP INDEX IF EXISTS idx_cull_quality_results_bucket');
  db.exec('DROP INDEX IF EXISTS idx_cull_quality_results_run');
  db.exec(CULL_QUALITY_RESULTS_TABLE_SQL);
  db.exec(`
CREATE INDEX IF NOT EXISTS idx_cull_quality_results_bucket ON cull_quality_results(bucket);
CREATE INDEX IF NOT EXISTS idx_cull_quality_results_run ON cull_quality_results(run_id);
`);
  db.exec(
    `INSERT INTO cull_quality_results
       (image_key, run_id, bucket, flags_json, sharpness_score, score, duplicate_group_id,
        duplicate_rank, duplicate_best, duplicate_group_size, rating, label, keywords_json,
        reasons_json, computed_at)
     SELECT image_key, run_id, bucket, flags_json, sharpness_score, score, duplicate_group_id,
            duplicate_rank, duplicate_best, duplicate_group_size, rating, label, keywords_json,
            reasons_json, computed_at
     FROM cull_quality_results_before_v29`,
  );
  db.exec('DROP TABLE cull_quality_results_before_v29');
}
