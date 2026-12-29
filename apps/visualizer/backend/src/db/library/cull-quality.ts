/**
 * Storage for the Cull module's deterministic quality pass: cached per-preview analyses, the latest
 * per-photo outcome (`cull_quality_results`) and the run log (`cull_quality_runs`).
 */
import type { Db } from '../connection.js';
import { prepareCached } from '../prepare-cached.js';
import { nowIsoUtc } from '../../utils/datetime.js';
import { getLibraryMeta, setLibraryMeta } from './bootstrap.js';
import type { QualityAnalysis } from '../../cull/quality/analysis.js';
import {
  defaultCullPreferences,
  sanitizeCullPreferences,
  type AssetOutcome,
  type Bucket,
  type CullPreferences,
  type CullThresholds,
} from '../../cull/quality/cull.js';

export const CULL_BUCKETS: readonly Bucket[] = [
  'selected',
  'highlights',
  'duplicates',
  'blurred',
  'closed_eyes',
  'maybe',
  'unrated',
];

export function isCullBucket(value: string): value is Bucket {
  return (CULL_BUCKETS as readonly string[]).includes(value);
}

export interface QualityAnalysisRow {
  image_key: string;
  analysis_json: string;
  date_time_original: string | null;
  analyzer_version: string;
  preview_mtime: number | null;
  judged_at: string;
}

export interface QualityResultRow {
  image_key: string;
  run_id: number;
  bucket: Bucket | null;
  flags_json: string;
  sharpness_score: number;
  score: number;
  duplicate_group_id: string | null;
  duplicate_rank: number | null;
  duplicate_best: number;
  duplicate_group_size: number | null;
  rating: number;
  label: string | null;
  keywords_json: string;
  reasons_json: string;
  computed_at: string;
}

export interface QualityRunRow {
  run_id: number;
  job_id: string | null;
  started_at: string;
  finished_at: string | null;
  total: number;
  skipped: number;
  median_lap: number | null;
  blur_cut: number | null;
  soft_cut: number | null;
  duplicate_groups: number;
  selected_count: number;
  prefs_json: string;
  counts_json: string;
}

/** The cached analysis of one photo, or null when it has never been analysed (or from another version). */
export function getQualityAnalysis(db: Db, imageKey: string, version: string): QualityAnalysisRow | null {
  const row = prepareCached(
    db,
    'SELECT * FROM cull_quality_analyses WHERE image_key = ? AND analyzer_version = ?',
  ).get(imageKey, version) as QualityAnalysisRow | undefined;
  return row ?? null;
}

export interface QualityAnalysisInput {
  image_key: string;
  analysis: QualityAnalysis;
  date_time_original: string | null;
  analyzer_version: string;
  preview_mtime: number | null;
}

/** Overwrite analysis rows. Call inside `libraryWrite`. */
export function upsertQualityAnalyses(db: Db, rows: readonly QualityAnalysisInput[]): void {
  if (rows.length === 0) return;
  const stmt = db.prepare(
    `INSERT INTO cull_quality_analyses
       (image_key, analysis_json, date_time_original, analyzer_version, preview_mtime, judged_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(image_key) DO UPDATE SET
       analysis_json = excluded.analysis_json,
       date_time_original = excluded.date_time_original,
       analyzer_version = excluded.analyzer_version,
       preview_mtime = excluded.preview_mtime,
       judged_at = excluded.judged_at`,
  );
  for (const row of rows) {
    stmt.run(
      row.image_key,
      JSON.stringify(row.analysis),
      row.date_time_original,
      row.analyzer_version,
      row.preview_mtime,
      nowIsoUtc(),
    );
  }
}

/** Start a quality run row; returns its id. Call inside `libraryWrite`. */
export function insertQualityRun(db: Db, jobId: string | null): number {
  const info = db
    .prepare('INSERT INTO cull_quality_runs (job_id, started_at) VALUES (?, ?)')
    .run(jobId, nowIsoUtc());
  return Number(info.lastInsertRowid);
}

export interface QualityRunSummary {
  total: number;
  skipped: number;
  thresholds: CullThresholds;
  median_lap: number | null;
  duplicate_groups: number;
  selected_count: number;
  prefs: CullPreferences;
  counts: Record<Bucket, number>;
}

/** Record a run's outcome. Call inside `libraryWrite`. */
export function finishQualityRun(db: Db, runId: number, summary: QualityRunSummary): void {
  db.prepare(
    `UPDATE cull_quality_runs SET
       finished_at = ?, total = ?, skipped = ?, median_lap = ?, blur_cut = ?, soft_cut = ?,
       duplicate_groups = ?, selected_count = ?, prefs_json = ?, counts_json = ?
     WHERE run_id = ?`,
  ).run(
    nowIsoUtc(),
    summary.total,
    summary.skipped,
    summary.median_lap,
    summary.thresholds.blur,
    summary.thresholds.soft,
    summary.duplicate_groups,
    summary.selected_count,
    JSON.stringify(summary.prefs),
    JSON.stringify(summary.counts),
    runId,
  );
}

/** Overwrite per-photo outcomes. Call inside `libraryWrite`. */
export function upsertQualityResults(db: Db, runId: number, outcomes: readonly AssetOutcome[]): void {
  if (outcomes.length === 0) return;
  const stmt = db.prepare(
    `INSERT INTO cull_quality_results
       (image_key, run_id, bucket, flags_json, sharpness_score, score, duplicate_group_id,
        duplicate_rank, duplicate_best, duplicate_group_size, rating, label, keywords_json,
        reasons_json, computed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(image_key) DO UPDATE SET
       run_id = excluded.run_id, bucket = excluded.bucket, flags_json = excluded.flags_json,
       sharpness_score = excluded.sharpness_score, score = excluded.score,
       duplicate_group_id = excluded.duplicate_group_id, duplicate_rank = excluded.duplicate_rank,
       duplicate_best = excluded.duplicate_best, duplicate_group_size = excluded.duplicate_group_size,
       rating = excluded.rating, label = excluded.label, keywords_json = excluded.keywords_json,
       reasons_json = excluded.reasons_json, computed_at = excluded.computed_at`,
  );
  const now = nowIsoUtc();
  for (const c of outcomes) {
    stmt.run(
      c.key,
      runId,
      c.bucket,
      JSON.stringify(c.flags),
      c.sharpnessScore,
      c.score,
      c.duplicateGroupId,
      c.duplicateRank,
      c.duplicateBest ? 1 : 0,
      c.duplicateGroupSize,
      c.rating,
      c.label,
      JSON.stringify(c.keywords),
      JSON.stringify(c.reasons),
      now,
    );
  }
}

const CULL_QUALITY_PREFERENCES_META_KEY = 'cull_quality_preferences';

/** The library's cull preferences (mode, shoot category, threshold, target), defaulting to auto cull. */
export function getQualityPreferences(db: Db): CullPreferences {
  const stored = getLibraryMeta(db, CULL_QUALITY_PREFERENCES_META_KEY);
  if (!stored) return defaultCullPreferences();
  try {
    return sanitizeCullPreferences(JSON.parse(stored) as unknown);
  } catch {
    return defaultCullPreferences();
  }
}

/** Merge a change into the stored cull preferences and return the full set. Call inside `libraryWrite`. */
export function saveQualityPreferences(db: Db, patch: Partial<CullPreferences>): CullPreferences {
  const next = sanitizeCullPreferences({ ...getQualityPreferences(db), ...patch });
  setLibraryMeta(
    db,
    CULL_QUALITY_PREFERENCES_META_KEY,
    JSON.stringify({
      cull_type: next.cull_type,
      category: next.category,
      ai_threshold: next.ai_threshold,
      ai_threshold_c2t: next.ai_threshold_c2t,
    }),
  );
  return next;
}

/** The most recent finished quality run, or null. */
export function getLatestQualityRun(db: Db): QualityRunRow | null {
  const row = db
    .prepare('SELECT * FROM cull_quality_runs WHERE finished_at IS NOT NULL ORDER BY run_id DESC LIMIT 1')
    .get() as QualityRunRow | undefined;
  return row ?? null;
}

/** Bucket counts over the latest per-photo outcomes. */
export function countQualityByBucket(db: Db): Record<Bucket, number> {
  const out = Object.fromEntries(CULL_BUCKETS.map((b) => [b, 0])) as Record<Bucket, number>;
  const rows = db
    .prepare('SELECT bucket, COUNT(*) AS c FROM cull_quality_results GROUP BY bucket')
    .all() as { bucket: string; c: number }[];
  for (const r of rows) {
    if (isCullBucket(r.bucket)) out[r.bucket] = Math.trunc(r.c);
  }
  return out;
}

const KEYS_PER_QUERY = 500;

/** Per-photo quality outcomes for `keys`. */
export function loadQualityResults(db: Db, keys: readonly string[]): Map<string, QualityResultRow> {
  const out = new Map<string, QualityResultRow>();
  for (let i = 0; i < keys.length; i += KEYS_PER_QUERY) {
    const chunk = keys.slice(i, i + KEYS_PER_QUERY);
    const ph = chunk.map(() => '?').join(',');
    const rows = db
      .prepare(`SELECT * FROM cull_quality_results WHERE image_key IN (${ph})`)
      .all(...chunk) as QualityResultRow[];
    for (const r of rows) out.set(String(r.image_key), r);
  }
  return out;
}
