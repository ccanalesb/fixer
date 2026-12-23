/**
 * The emotion annotation signal's per-photo readout and write helpers, mirroring eye-state's row
 * shape: a detection run overwrites `image_emotion`, and decide reads it back with a staleness
 * check so a photo whose preview was rebuilt after judging annotates instead of filtering. Emotion
 * is an annotation signal only — it never filters.
 */
import type { Db } from '../connection.js';
import { prepareCached } from '../prepare-cached.js';
import { getVisionCachedImage } from './vision-cache.js';
import { storedInstantMs, nowIsoUtc } from '../../utils/datetime.js';

export interface EmotionRow {
  image_key: string;
  dominant: string | null;
  dominant_prob: number | null;
  anger: number | null;
  contempt: number | null;
  disgust: number | null;
  fear: number | null;
  happiness: number | null;
  neutral: number | null;
  sadness: number | null;
  surprise: number | null;
  detector_version: string;
  judged_at: string;
}

/** One emotion row, or `null` when the image has never been judged. */
export function getEmotionRow(db: Db, imageKey: string): EmotionRow | null {
  const row = prepareCached(db, 'SELECT * FROM image_emotion WHERE image_key = ?').get(imageKey) as
    | EmotionRow
    | undefined;
  return row ?? null;
}

/** Whether the preview the emotion run judged has since been rebuilt. */
export function isEmotionStale(db: Db, imageKey: string, row: EmotionRow): boolean {
  const cache = getVisionCachedImage(db, imageKey);
  if (!cache?.compressed_at) return false;
  return storedInstantMs(cache.compressed_at) > storedInstantMs(row.judged_at);
}

/**
 * The emotion signal's readout: `present` when there is a row with measurements, `stale` when the
 * preview was rebuilt after judging, and `not_computed` when there is no row. A stale or not-computed
 * readout never filters.
 */
export function emotionReadout(db: Db, imageKey: string): {
  state: 'not_computed' | 'stale' | 'present';
  dominant: string | null;
  dominantProb: number | null;
  anger: number | null;
  contempt: number | null;
  disgust: number | null;
  fear: number | null;
  happiness: number | null;
  neutral: number | null;
  sadness: number | null;
  surprise: number | null;
} {
  const row = getEmotionRow(db, imageKey);
  if (
    row === null ||
    row.dominant === null ||
    row.dominant === undefined ||
    row.dominant_prob === null ||
    row.dominant_prob === undefined
  ) {
    return {
      state: 'not_computed',
      dominant: null,
      dominantProb: null,
      anger: null,
      contempt: null,
      disgust: null,
      fear: null,
      happiness: null,
      neutral: null,
      sadness: null,
      surprise: null,
    };
  }
  const readout = {
    dominant: row.dominant,
    dominantProb: row.dominant_prob,
    anger: row.anger,
    contempt: row.contempt,
    disgust: row.disgust,
    fear: row.fear,
    happiness: row.happiness,
    neutral: row.neutral,
    sadness: row.sadness,
    surprise: row.surprise,
  };
  if (isEmotionStale(db, imageKey, row)) {
    return { state: 'stale', ...readout };
  }
  return { state: 'present', ...readout };
}

/** The detector's per-photo output, before it is persisted. */
export interface EmotionInput {
  image_key: string;
  dominant: string;
  dominant_prob: number;
  anger: number;
  contempt: number;
  disgust: number;
  fear: number;
  happiness: number;
  neutral: number;
  sadness: number;
  surprise: number;
  detector_version: string;
  judged_at?: string;
}

const UPSERT_EMOTION_SQL = `
    INSERT INTO image_emotion (
        image_key, dominant, dominant_prob,
        anger, contempt, disgust, fear, happiness, neutral, sadness, surprise,
        detector_version, judged_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(image_key) DO UPDATE SET
        dominant = excluded.dominant,
        dominant_prob = excluded.dominant_prob,
        anger = excluded.anger,
        contempt = excluded.contempt,
        disgust = excluded.disgust,
        fear = excluded.fear,
        happiness = excluded.happiness,
        neutral = excluded.neutral,
        sadness = excluded.sadness,
        surprise = excluded.surprise,
        detector_version = excluded.detector_version,
        judged_at = excluded.judged_at
`;

/** Overwrite emotion rows. Call inside `libraryWrite`. */
export function upsertEmotionRows(db: Db, rows: readonly EmotionInput[]): void {
  if (rows.length === 0) return;
  const stmt = db.prepare(UPSERT_EMOTION_SQL);
  for (const row of rows) {
    stmt.run(
      String(row.image_key),
      row.dominant ?? null,
      row.dominant_prob ?? null,
      row.anger ?? null,
      row.contempt ?? null,
      row.disgust ?? null,
      row.fear ?? null,
      row.happiness ?? null,
      row.neutral ?? null,
      row.sadness ?? null,
      row.surprise ?? null,
      String(row.detector_version),
      row.judged_at ?? nowIsoUtc(),
    );
  }
}
