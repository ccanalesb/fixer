/**
 * The faces+pose local signal's per-photo readout and write helpers, mirroring frame substance's row
 * shape: a detection run overwrites `image_face_pose`, and decide reads it back with a staleness check
 * so a photo whose preview was rebuilt after judging annotates instead of filtering.
 */
import type { Db } from '../connection.js';
import { prepareCached } from '../prepare-cached.js';
import { getVisionCachedImage } from './vision-cache.js';
import { storedInstantMs, nowIsoUtc } from '../../utils/datetime.js';

export interface FacePoseRow {
  image_key: string;
  face_count: number | null;
  max_abs_yaw: number | null;
  face_x: number | null;
  face_y: number | null;
  face_w: number | null;
  face_h: number | null;
  detector_version: string;
  judged_at: string;
}

/** The dominant face's box in image pixels, or null when no face was detected. */
export interface FaceBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One faces+pose row, or `null` when the image has never been judged. */
export function getFacePoseRow(db: Db, imageKey: string): FacePoseRow | null {
  const row = prepareCached(db, 'SELECT * FROM image_face_pose WHERE image_key = ?').get(imageKey) as
    | FacePoseRow
    | undefined;
  return row ?? null;
}

/** Every faces+pose row, keyed by image. */
export function loadFacePoseMap(db: Db): Map<string, FacePoseRow> {
  const rows = db.prepare('SELECT * FROM image_face_pose').all() as FacePoseRow[];
  return new Map(rows.map((r) => [String(r.image_key), r]));
}

/** Whether the preview the faces+pose run judged has since been rebuilt. */
export function isFacePoseStale(db: Db, imageKey: string, row: FacePoseRow): boolean {
  const cache = getVisionCachedImage(db, imageKey);
  if (!cache?.compressed_at) return false;
  return storedInstantMs(cache.compressed_at) > storedInstantMs(row.judged_at);
}

/**
 * The faces+pose signal's readout: `present` when there is a row with measurements, `stale` when the
 * preview was rebuilt after judging, and `not_computed` when there is no row. A stale or not-computed
 * readout never filters.
 */
export function facesPoseReadout(db: Db, imageKey: string): {
  state: 'not_computed' | 'stale' | 'present';
  faceCount: number | null;
  maxAbsYaw: number | null;
} {
  const row = getFacePoseRow(db, imageKey);
  if (row === null || row.face_count === null || row.face_count === undefined) {
    return { state: 'not_computed', faceCount: null, maxAbsYaw: null };
  }
  if (isFacePoseStale(db, imageKey, row)) {
    return { state: 'stale', faceCount: row.face_count, maxAbsYaw: row.max_abs_yaw };
  }
  return { state: 'present', faceCount: row.face_count, maxAbsYaw: row.max_abs_yaw };
}

/** The detector's per-photo output, before it is persisted. */
export interface FacePoseInput {
  image_key: string;
  face_count: number;
  max_abs_yaw: number | null;
  dominant_box: FaceBox | null;
  detector_version: string;
  judged_at?: string;
}

const UPSERT_FACE_POSE_SQL = `
    INSERT INTO image_face_pose (
        image_key, face_count, max_abs_yaw, face_x, face_y, face_w, face_h, detector_version, judged_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(image_key) DO UPDATE SET
        face_count = excluded.face_count,
        max_abs_yaw = excluded.max_abs_yaw,
        face_x = excluded.face_x,
        face_y = excluded.face_y,
        face_w = excluded.face_w,
        face_h = excluded.face_h,
        detector_version = excluded.detector_version,
        judged_at = excluded.judged_at
`;

/** Overwrite faces+pose rows. Call inside `libraryWrite`. */
export function upsertFacePoseRows(db: Db, rows: readonly FacePoseInput[]): void {
  if (rows.length === 0) return;
  const stmt = db.prepare(UPSERT_FACE_POSE_SQL);
  for (const row of rows) {
    stmt.run(
      String(row.image_key),
      Math.trunc(row.face_count),
      row.max_abs_yaw ?? null,
      row.dominant_box?.x ?? null,
      row.dominant_box?.y ?? null,
      row.dominant_box?.w ?? null,
      row.dominant_box?.h ?? null,
      String(row.detector_version),
      row.judged_at ?? nowIsoUtc(),
    );
  }
}
