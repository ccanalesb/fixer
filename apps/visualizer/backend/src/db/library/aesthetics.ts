/**
 * The aesthetics annotation signal's per-photo readout and write helpers, mirroring emotion's row
 * shape: a detection run overwrites `image_aesthetics`, and decide reads it back with a staleness
 * check so a photo whose preview was rebuilt after judging annotates instead of filtering. Aesthetics
 * is an annotation signal only — it never filters.
 */
import type { Db } from '../connection.js';
import { prepareCached } from '../prepare-cached.js';
import { getVisionCachedImage } from './vision-cache.js';
import { storedInstantMs, nowIsoUtc } from '../../utils/datetime.js';

export interface AestheticsRow {
  image_key: string;
  score: number | null;
  detector_version: string;
  judged_at: string;
}

/** One aesthetics row, or `null` when the image has never been judged. */
export function getAestheticsRow(db: Db, imageKey: string): AestheticsRow | null {
  const row = prepareCached(db, 'SELECT * FROM image_aesthetics WHERE image_key = ?').get(imageKey) as
    | AestheticsRow
    | undefined;
  return row ?? null;
}

/** Whether the preview the aesthetics run judged has since been rebuilt. */
export function isAestheticsStale(db: Db, imageKey: string, row: AestheticsRow): boolean {
  const cache = getVisionCachedImage(db, imageKey);
  if (!cache?.compressed_at) return false;
  return storedInstantMs(cache.compressed_at) > storedInstantMs(row.judged_at);
}

/**
 * The aesthetics signal's readout: `present` when there is a row with a measurement, `stale` when the
 * preview was rebuilt after judging, and `not_computed` when there is no row. A stale or not-computed
 * readout never filters.
 */
export function aestheticsReadout(db: Db, imageKey: string): {
  state: 'not_computed' | 'stale' | 'present';
  score: number | null;
} {
  const row = getAestheticsRow(db, imageKey);
  if (row === null || row.score === null || row.score === undefined) {
    return { state: 'not_computed', score: null };
  }
  const readout = { score: row.score };
  if (isAestheticsStale(db, imageKey, row)) {
    return { state: 'stale', ...readout };
  }
  return { state: 'present', ...readout };
}

/** The detector's per-photo output, before it is persisted. */
export interface AestheticsInput {
  image_key: string;
  score: number | null;
  detector_version: string;
  judged_at?: string;
}

const UPSERT_AESTHETICS_SQL = `
    INSERT INTO image_aesthetics (
        image_key, score,
        detector_version, judged_at
    ) VALUES (?, ?, ?, ?)
    ON CONFLICT(image_key) DO UPDATE SET
        score = excluded.score,
        detector_version = excluded.detector_version,
        judged_at = excluded.judged_at
`;

/** Overwrite aesthetics rows. Call inside `libraryWrite`. */
export function upsertAestheticsRows(db: Db, rows: readonly AestheticsInput[]): void {
  if (rows.length === 0) return;
  const stmt = db.prepare(UPSERT_AESTHETICS_SQL);
  for (const row of rows) {
    stmt.run(
      String(row.image_key),
      row.score ?? null,
      String(row.detector_version),
      row.judged_at ?? nowIsoUtc(),
    );
  }
}
