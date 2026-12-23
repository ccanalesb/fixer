/**
 * The eye-state local signal's per-photo readout and write helpers, mirroring faces+pose's row
 * shape: a detection run overwrites `image_eye_state`, and decide reads it back with a staleness
 * check so a photo whose preview was rebuilt after judging annotates instead of filtering.
 */
import type { Db } from '../connection.js';
import { prepareCached } from '../prepare-cached.js';
import { getVisionCachedImage } from './vision-cache.js';
import { storedInstantMs, nowIsoUtc } from '../../utils/datetime.js';

export interface EyeStateRow {
  image_key: string;
  left_eye_open: number | null;
  right_eye_open: number | null;
  detector_version: string;
  judged_at: string;
}

/** One eye-state row, or `null` when the image has never been judged. */
export function getEyeStateRow(db: Db, imageKey: string): EyeStateRow | null {
  const row = prepareCached(db, 'SELECT * FROM image_eye_state WHERE image_key = ?').get(imageKey) as
    | EyeStateRow
    | undefined;
  return row ?? null;
}

/** Whether the preview the eye-state run judged has since been rebuilt. */
export function isEyeStateStale(db: Db, imageKey: string, row: EyeStateRow): boolean {
  const cache = getVisionCachedImage(db, imageKey);
  if (!cache?.compressed_at) return false;
  return storedInstantMs(cache.compressed_at) > storedInstantMs(row.judged_at);
}

/**
 * The eye-state signal's readout: `present` when there is a row with measurements, `stale` when the
 * preview was rebuilt after judging, and `not_computed` when there is no row. A stale or not-computed
 * readout never filters.
 */
export function eyeStateReadout(db: Db, imageKey: string): {
  state: 'not_computed' | 'stale' | 'present';
  leftEyeOpen: number | null;
  rightEyeOpen: number | null;
} {
  const row = getEyeStateRow(db, imageKey);
  if (
    row === null ||
    row.left_eye_open === null ||
    row.left_eye_open === undefined ||
    row.right_eye_open === null ||
    row.right_eye_open === undefined
  ) {
    return { state: 'not_computed', leftEyeOpen: null, rightEyeOpen: null };
  }
  if (isEyeStateStale(db, imageKey, row)) {
    return { state: 'stale', leftEyeOpen: row.left_eye_open, rightEyeOpen: row.right_eye_open };
  }
  return { state: 'present', leftEyeOpen: row.left_eye_open, rightEyeOpen: row.right_eye_open };
}

/** The detector's per-photo output, before it is persisted. */
export interface EyeStateInput {
  image_key: string;
  left_eye_open: number;
  right_eye_open: number;
  detector_version: string;
  judged_at?: string;
}

const UPSERT_EYE_STATE_SQL = `
    INSERT INTO image_eye_state (
        image_key, left_eye_open, right_eye_open, detector_version, judged_at
    ) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(image_key) DO UPDATE SET
        left_eye_open = excluded.left_eye_open,
        right_eye_open = excluded.right_eye_open,
        detector_version = excluded.detector_version,
        judged_at = excluded.judged_at
`;

/** Overwrite eye-state rows. Call inside `libraryWrite`. */
export function upsertEyeStateRows(db: Db, rows: readonly EyeStateInput[]): void {
  if (rows.length === 0) return;
  const stmt = db.prepare(UPSERT_EYE_STATE_SQL);
  for (const row of rows) {
    stmt.run(
      String(row.image_key),
      row.left_eye_open ?? null,
      row.right_eye_open ?? null,
      String(row.detector_version),
      row.judged_at ?? nowIsoUtc(),
    );
  }
}
