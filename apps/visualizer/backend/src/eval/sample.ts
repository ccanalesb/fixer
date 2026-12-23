/**
 * The frozen-snapshot sampler for the local evaluation harness (ADR-0024).
 *
 * A seeded, stratified draw from `images JOIN vision_cache`, stratified by a
 * label-free tonal regime, grouped by shoot/event cluster, and split by group so
 * no burst-mates or shoot-mates land in both folds. The draw is reproducible from
 * the seed, and the snapshot id is the content hash of the drawn keys, so a snapshot
 * is append-only and auditable.
 *
 * The candidate-signal tail enrichment is left for the slices that add the signals
 * themselves; this first increment draws the random background with per-stratum
 * inclusion probabilities so later enrichment can reweight without re-drawing.
 */
import { createHash } from 'node:crypto';

/** The label-free tonal strata the owner specified; every catalog photo falls in one. */
export type TonalStratum = 'low_key' | 'high_key' | 'night' | 'normal';

export interface SampledPhoto {
  imageKey: string;
  stratum: TonalStratum;
  groupKey: string;
  fold: 'calibration' | 'test';
  inclusionProbability: number;
}

export interface SnapshotInput {
  imageKey: string;
  dateTaken: string | null;
  /** `iso` as a string, or null. */
  iso: string | null;
  /** Clipped-shadow fraction from frame substance (0..1), or null when unjudged. */
  blackFrac: number | null;
  /** Clipped-highlight fraction from frame substance (0..1), or null when unjudged. */
  blownFrac: number | null;
}

export interface SampleOptions {
  /** Total target size; the actual draw may be smaller when the frame is smaller. */
  size: number;
  /** Any string; the same seed draws the same snapshot. */
  seed: string;
}

/** Fraction of the frame in clipped shadow at or above which a photo is low-key. */
const LOW_KEY_BLACK_FRAC = 0.5;
/** Fraction of the frame in clipped highlight at or above which a photo is high-key. */
const HIGH_KEY_BLOWN_FRAC = 0.5;
/** ISO at or above which a photo is treated as night/high-ISO. */
const NIGHT_ISO = 3200;

/** A photo's tonal stratum, from the clipped fractions and ISO — no model, no label. */
export function tonalStratum(input: SnapshotInput): TonalStratum {
  if (input.blackFrac !== null && input.blackFrac >= LOW_KEY_BLACK_FRAC) return 'low_key';
  if (input.blownFrac !== null && input.blownFrac >= HIGH_KEY_BLOWN_FRAC) return 'high_key';
  const iso = input.iso === null ? null : Number(input.iso);
  if (iso !== null && Number.isFinite(iso) && iso >= NIGHT_ISO) return 'night';
  return 'normal';
}

/** The shoot/event cluster: the date taken's day, else the folder-free fallback. */
export function groupKey(input: SnapshotInput): string {
  const date = input.dateTaken?.slice(0, 10);
  if (date) return date;
  return 'ungrouped';
}

/** Deterministic fold from the group, so a shoot never straddles calibration and test. */
export function foldFor(groupKey: string, seed: string): 'calibration' | 'test' {
  const hash = createHash('sha256').update(`${seed}\0${groupKey}`).digest('hex');
  return parseInt(hash.slice(0, 8), 16) % 2 === 0 ? 'calibration' : 'test';
}

/** Deterministic ordering key for a photo, so the draw is stable. */
function sortKey(imageKey: string, seed: string): string {
  return createHash('sha256').update(`${seed}\0${imageKey}`).digest('hex');
}

/**
 * Draw the frozen snapshot: group split first (whole shoots into one fold), then a
 * per-stratum draw with the recorded inclusion probability. Deterministic from the
 * seed; returns the drawn photos in stable order.
 */
export function drawSnapshot(inputs: SnapshotInput[], opts: SampleOptions): SampledPhoto[] {
  const strata: TonalStratum[] = ['low_key', 'high_key', 'night', 'normal'];
  const byStratum = new Map<TonalStratum, SnapshotInput[]>();
  for (const s of strata) byStratum.set(s, []);
  for (const input of inputs) byStratum.get(tonalStratum(input))!.push(input);

  // A per-stratum quota proportional to the stratum size, at least one per stratum
  // that has photos, so no deliberate-work stratum is silently dropped.
  const nonEmpty = strata.filter((s) => (byStratum.get(s)?.length ?? 0) > 0);
  const quota = Math.max(1, Math.round(opts.size / nonEmpty.length));

  const out: SampledPhoto[] = [];
  for (const stratum of nonEmpty) {
    const pool = byStratum.get(stratum)!;
    const ordered = [...pool].sort((a, b) => sortKey(a.imageKey, opts.seed).localeCompare(sortKey(b.imageKey, opts.seed)));
    const take = Math.min(quota, ordered.length);
    const inclusionProbability = pool.length === 0 ? 0 : take / pool.length;
    for (const input of ordered.slice(0, take)) {
      out.push({
        imageKey: input.imageKey,
        stratum,
        groupKey: groupKey(input),
        fold: foldFor(groupKey(input), opts.seed),
        inclusionProbability,
      });
    }
  }
  return out;
}

/** The snapshot id: a content hash of the drawn keys, so the same draw re-identifies. */
export function snapshotId(photos: SampledPhoto[], seed: string): string {
  const keys = photos.map((p) => p.imageKey).sort();
  return createHash('sha256').update(`${seed}\0${keys.join('\n')}`).digest('hex').slice(0, 16);
}
