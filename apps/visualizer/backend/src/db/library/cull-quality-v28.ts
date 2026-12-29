/**
 * Schema v28: the Cull module's deterministic quality pass. Per-photo analyses (cached against the
 * preview they were measured on), one row per photo for its latest quality-cull outcome, and a log of
 * runs (thresholds, counts, the preferences the run used).
 */
import type { Db } from '../connection.js';

export const CULL_QUALITY_SQL = `
CREATE TABLE IF NOT EXISTS cull_quality_analyses (
    image_key TEXT PRIMARY KEY,
    analysis_json TEXT NOT NULL,
    date_time_original TEXT,
    analyzer_version TEXT NOT NULL,
    preview_mtime INTEGER,
    judged_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cull_quality_runs (
    run_id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id TEXT,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    total INTEGER NOT NULL DEFAULT 0,
    skipped INTEGER NOT NULL DEFAULT 0,
    median_lap REAL,
    blur_cut REAL,
    soft_cut REAL,
    duplicate_groups INTEGER NOT NULL DEFAULT 0,
    selected_count INTEGER NOT NULL DEFAULT 0,
    prefs_json TEXT NOT NULL DEFAULT '{}',
    counts_json TEXT NOT NULL DEFAULT '{}'
);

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

CREATE INDEX IF NOT EXISTS idx_cull_quality_results_bucket ON cull_quality_results(bucket);
CREATE INDEX IF NOT EXISTS idx_cull_quality_results_run ON cull_quality_results(run_id);
`;

export function upgradeCullQuality(db: Db): void {
  const exists = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'cull_quality_results'")
    .get();
  if (exists) return;
  db.exec(CULL_QUALITY_SQL);
}
