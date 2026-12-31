/**
 * The Cull pick as a local signal readout: the stored per-photo quality result's pick
 * (`cull_quality_results.bucket`) read back with a staleness check, so a photo whose preview was rebuilt
 * after Cull checked it is `stale` and annotates only, never filters.
 */
import type { Db } from '../connection.js';
import { prepareCached } from '../prepare-cached.js';
import { getVisionCachedImage } from './vision-cache.js';
import { storedInstantMs } from '../../utils/datetime.js';
import type { QualityResultRow } from './cull-quality.js';
import { isCullBucket } from './cull-quality.js';
import type { CullPickReadout } from '../../cull/signals.js';

/** Whether the preview the quality pass measured has since been rebuilt. */
function isQualityStale(db: Db, imageKey: string, row: QualityResultRow): boolean {
  const cache = getVisionCachedImage(db, imageKey);
  if (!cache?.compressed_at) return false;
  return storedInstantMs(cache.compressed_at) > storedInstantMs(row.computed_at);
}

export function getQualityResultRow(db: Db, imageKey: string): QualityResultRow | null {
  const row = prepareCached(db, 'SELECT * FROM cull_quality_results WHERE image_key = ?').get(imageKey) as
    | QualityResultRow
    | undefined;
  return row ?? null;
}

const NO_READOUT: CullPickReadout = { state: 'not_computed', bucket: null };

/**
 * The Cull pick signal's readout: `present` when the photo has a quality outcome measured on its current
 * preview, `stale` when the preview was rebuilt after Cull checked it, and `not_computed` when Cull never
 * checked the photo. A stale or missing readout never filters.
 */
export function cullPickReadout(db: Db, imageKey: string): CullPickReadout {
  const row = getQualityResultRow(db, imageKey);
  if (!row) return NO_READOUT;
  const bucket = typeof row.bucket === 'string' && isCullBucket(row.bucket) ? row.bucket : null;
  return { state: isQualityStale(db, imageKey, row) ? 'stale' : 'present', bucket };
}
