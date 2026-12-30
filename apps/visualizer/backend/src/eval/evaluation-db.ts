/**
 * The separate evaluation store (ADR-0024, local evaluation harness).
 *
 * The harness reads `library.db` read-only and writes only here, so evaluating and
 * calibrating the local signals never mutates the catalog the photographer works on.
 * It is an internal research artifact, not a product surface.
 */
import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import Database from 'better-sqlite3';
import type { Db } from '../db/connection.js';

export const EVALUATION_SCHEMA_VERSION = 1;

/**
 * The six tables the owner specified for the shared `evaluation.db`:
 * `eval_snapshots` (the frozen photo list), `eval_strata` (stratum assignments),
 * `eval_labels` (blind labels), `signal_scores` (per-signal model outputs),
 * `calibrations` (calibrator fits), and `eval_runs` (evaluation runs). They are all
 * created now so the schema is stable as later commands fill the others in.
 */
const DDL = `
CREATE TABLE IF NOT EXISTS eval_snapshots (
    snapshot_id TEXT NOT NULL,
    image_key TEXT NOT NULL,
    stratum TEXT NOT NULL,
    group_key TEXT NOT NULL,
    fold TEXT NOT NULL CHECK (fold IN ('calibration','test')),
    inclusion_probability REAL NOT NULL,
    sampled_at TEXT NOT NULL,
    PRIMARY KEY (snapshot_id, image_key)
);

CREATE INDEX IF NOT EXISTS idx_eval_snapshots_snapshot
    ON eval_snapshots(snapshot_id);

CREATE TABLE IF NOT EXISTS eval_strata (
    snapshot_id TEXT NOT NULL,
    stratum TEXT NOT NULL,
    catalog_count INTEGER NOT NULL,
    sampled_count INTEGER NOT NULL,
    PRIMARY KEY (snapshot_id, stratum)
);

CREATE TABLE IF NOT EXISTS eval_labels (
    snapshot_id TEXT NOT NULL,
    image_key TEXT NOT NULL,
    annotator TEXT NOT NULL,
    set_aside_in_fixer INTEGER,
    write_reject_to_lightroom INTEGER,
    failure_kind TEXT,
    sharpness TEXT,
    eye_state TEXT,
    faces_pose TEXT,
    labelled_at TEXT NOT NULL,
    PRIMARY KEY (snapshot_id, image_key, annotator)
);

CREATE TABLE IF NOT EXISTS signal_scores (
    snapshot_id TEXT NOT NULL,
    image_key TEXT NOT NULL,
    signal_id TEXT NOT NULL,
    score REAL NOT NULL,
    model_version TEXT NOT NULL,
    scored_at TEXT NOT NULL,
    PRIMARY KEY (snapshot_id, image_key, signal_id, model_version)
);

CREATE TABLE IF NOT EXISTS calibrations (
    calibration_id INTEGER PRIMARY KEY AUTOINCREMENT,
    snapshot_id TEXT NOT NULL,
    signal_id TEXT NOT NULL,
    method TEXT NOT NULL,
    params TEXT NOT NULL,
    fitted_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS eval_runs (
    run_id INTEGER PRIMARY KEY AUTOINCREMENT,
    snapshot_id TEXT NOT NULL,
    command TEXT NOT NULL,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    report TEXT
);
`;

/** Create a fresh evaluation store at `path`, overwriting nothing it already has. */
export function initEvaluationDb(path: string): Db {
  mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.exec(DDL);
  db.pragma(`user_version = ${EVALUATION_SCHEMA_VERSION}`);
  return db;
}

/** Open an evaluation store, creating it (and its directory) when it is missing. */
export function openEvaluationDb(path: string, opts: { readonly?: boolean } = {}): Db {
  if (!existsSync(path)) return initEvaluationDb(path);
  const db = new Database(path, { readonly: opts.readonly ?? false });
  if (!opts.readonly) db.pragma('journal_mode = WAL');
  return db;
}
