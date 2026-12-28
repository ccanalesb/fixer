/**
 * The Cull quality pass's per-photo outcome as the catalog list returns it.
 */
import type { QualityResultRow } from '../db/library/cull-quality.js';

const SHARPNESS_LABEL = { 1: 'blur', 2: 'soft', 3: 'sharp' } as const;

function parseJson<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export function qualityOutcomeApiShape(row: QualityResultRow) {
  const flags = parseJson(row.flags_json, { blurred: false, soft: false, highlights: false, closedEyes: false });
  const keywords = parseJson<string[]>(row.keywords_json, []);
  const reasons = parseJson<string[]>(row.reasons_json, []);
  const sharpness = SHARPNESS_LABEL[row.sharpness_score as 1 | 2 | 3] ?? 'sharp';
  return {
    image_key: String(row.image_key),
    bucket: row.bucket,
    score: row.score,
    rating: row.rating,
    label: row.label,
    keywords,
    flags,
    sharpness: sharpness as 'blur' | 'soft' | 'sharp',
    duplicate_group_id: row.duplicate_group_id,
    duplicate_rank: row.duplicate_rank,
    duplicate_best: Boolean(row.duplicate_best),
    duplicate_group_size: row.duplicate_group_size,
    reasons,
    computed_at: row.computed_at,
  };
}
