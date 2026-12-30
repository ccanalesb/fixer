/**
 * The deterministic quality cull: adaptive blur/soft cuts from the album's own focus median, a composite
 * technical score (sharpness, exposure, colour, contrast, with a clipping penalty), duplicate grouping on
 * difference hash + appearance descriptor + capture time, and the bucket assignment that follows from
 * them (duplicates, closed eyes, blurred, highlights, selected, maybe, unrated) with its star/colour-label/
 * keyword mapping.
 *
 * Pure: takes analysed assets in album order and returns the per-photo outcome and the run's summary.
 * Album order is part of the input — ties in a score or in a duplicate group keep that order.
 */
import { scoreExposure, SHARPNESS, type QualityAnalysis, type SharpnessScore } from './analysis.js';

export type Bucket = 'selected' | 'highlights' | 'duplicates' | 'blurred' | 'closed_eyes' | 'maybe' | 'unrated';
export type ColorLabel = 'Red' | 'Yellow' | 'Green' | 'Blue' | 'Purple' | null;

/** How the pass decides: Automated picks keepers, Assisted only flags, Manual decides nothing. */
export type CullType = 'auto' | 'assisted' | 'manual';
export const CULL_TYPES: readonly CullType[] = ['auto', 'assisted', 'manual'];

export type ThresholdOptout = 'extreme' | 'few' | 'standard' | 'more';
export const THRESHOLD_OPTOUTS: readonly ThresholdOptout[] = ['extreme', 'few', 'standard', 'more'];

export const CULL_CATEGORIES = [
  'none',
  'weddings',
  'portrait_headshots',
  'family_portraits',
  'boudoir_photography',
  'sports_photography',
  'school_portraits',
  'school_events',
  'newborn_photography',
  'other',
  'engagements',
] as const;
export type CullCategory = (typeof CULL_CATEGORIES)[number];

export interface BucketMapping {
  stars: number;
  label: ColorLabel;
  keyword: string | null;
  should_run: boolean;
}

export type StarColorMapping = Record<Bucket, BucketMapping>;

export interface CullPreferences {
  cull_type: CullType;
  category: CullCategory;
  ai_threshold: ThresholdOptout;
  /** Target share (1..99) of eligible frames to select. */
  ai_threshold_c2t: number;
  star_color_mapping: StarColorMapping;
}

export const AUTO_CULL_C2T_DEFAULTS = { DEFAULT: 25, MIN: 1, MAX: 99 } as const;

export function defaultStarColorMapping(): StarColorMapping {
  return {
    selected: { stars: 5, label: 'Green', keyword: 'selected', should_run: true },
    highlights: { stars: 5, label: 'Blue', keyword: 'highlights', should_run: true },
    duplicates: { stars: 3, label: 'Yellow', keyword: 'duplicates', should_run: true },
    blurred: { stars: 2, label: 'Red', keyword: 'blurred', should_run: true },
    closed_eyes: { stars: 1, label: 'Purple', keyword: 'closed_eyes', should_run: true },
    unrated: { stars: 0, label: null, keyword: 'unrated', should_run: true },
    maybe: { stars: 4, label: 'Blue', keyword: 'maybe', should_run: true },
  };
}

export function defaultCullPreferences(): CullPreferences {
  return {
    cull_type: 'auto',
    category: 'none',
    ai_threshold: 'standard',
    ai_threshold_c2t: AUTO_CULL_C2T_DEFAULTS.DEFAULT,
    star_color_mapping: defaultStarColorMapping(),
  };
}

/**
 * A full, valid preference set from a stored or partial value: values outside the known choices fall
 * back to their defaults and the target share is clamped to 1..99 (0 or a missing target is the default).
 */
export function sanitizeCullPreferences(input: unknown): CullPreferences {
  const defaults = defaultCullPreferences();
  const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const cullType = CULL_TYPES.includes(raw.cull_type as CullType) ? (raw.cull_type as CullType) : defaults.cull_type;
  const category = (CULL_CATEGORIES as readonly string[]).includes(String(raw.category))
    ? (raw.category as CullCategory)
    : defaults.category;
  const optout = THRESHOLD_OPTOUTS.includes(raw.ai_threshold as ThresholdOptout)
    ? (raw.ai_threshold as ThresholdOptout)
    : defaults.ai_threshold;
  const c2t = clamp(
    Number(raw.ai_threshold_c2t) || AUTO_CULL_C2T_DEFAULTS.DEFAULT,
    AUTO_CULL_C2T_DEFAULTS.MIN,
    AUTO_CULL_C2T_DEFAULTS.MAX,
  );
  const mapping =
    raw.star_color_mapping && typeof raw.star_color_mapping === 'object'
      ? { ...defaultStarColorMapping(), ...(raw.star_color_mapping as Partial<StarColorMapping>) }
      : defaults.star_color_mapping;
  return {
    cull_type: cullType,
    category,
    ai_threshold: optout,
    ai_threshold_c2t: c2t,
    star_color_mapping: mapping,
  };
}

const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));

export interface CullAsset {
  key: string;
  analysis: QualityAnalysis;
  /** EXIF `DateTimeOriginal` of the capture (`YYYY:MM:DD HH:MM:SS`), or null when unknown. */
  dateTimeOriginal: string | null;
  closedEyes: boolean;
}

export interface AssetOutcome {
  key: string;
  rating: number;
  label: ColorLabel;
  keywords: string[];
  selected: boolean;
  flags: { blurred: boolean; soft: boolean; highlights: boolean; closedEyes: boolean };
  sharpnessScore: SharpnessScore;
  score: number;
  duplicateGroupId: string | null;
  duplicateRank: number | null;
  duplicateBest: boolean;
  duplicateGroupSize: number | null;
  /** The pick; null when the run made no pick for the photo (manual, or not flagged in assisted). */
  bucket: Bucket | null;
  reasons: string[];
}

export interface CullThresholds {
  blur: number;
  soft: number;
}

export interface CullOutcome {
  prefs: CullPreferences;
  thresholds: CullThresholds;
  duplicateGroupCount: number;
  selectedCount: number;
  assets: AssetOutcome[];
}

const POPCOUNT16 = new Uint8Array(65536);
for (let i = 1; i < 65536; i++) POPCOUNT16[i] = POPCOUNT16[i >> 1]! + (i & 1);

/** The four 16-bit chunks of a 64-bit difference hash. */
function dhashChunks(hex: string): [number, number, number, number] {
  const x = BigInt('0x' + hex);
  return [
    Number(x & 0xffffn),
    Number((x >> 16n) & 0xffffn),
    Number((x >> 32n) & 0xffffn),
    Number((x >> 48n) & 0xffffn),
  ];
}

/** Every mask of 0, 1 or 2 bits inside one 16-bit chunk. */
const NEAR_CHUNK_MASKS: readonly number[] = (() => {
  const masks = [0];
  for (let a = 0; a < 16; a++) {
    masks.push(1 << a);
    for (let b = a + 1; b < 16; b++) masks.push((1 << a) | (1 << b));
  }
  return masks;
})();

function cosine(a: readonly number[], b: readonly number[]): number {
  if (!a || !b || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

/** Per-shoot-category weights of the composite technical score. */
function categoryWeights(category: string): { sharpness: number; exposure: number; color: number; contrast: number } {
  switch (category) {
    case 'sports_photography':
      return { sharpness: 0.62, exposure: 0.22, color: 0.06, contrast: 0.1 };
    case 'portrait_headshots':
    case 'school_portraits':
    case 'boudoir_photography':
    case 'newborn_photography':
      return { sharpness: 0.46, exposure: 0.34, color: 0.08, contrast: 0.12 };
    case 'weddings':
    case 'engagements':
    case 'family_portraits':
    case 'school_events':
      return { sharpness: 0.48, exposure: 0.32, color: 0.1, contrast: 0.1 };
    default:
      return { sharpness: 0.5, exposure: 0.3, color: 0.1, contrast: 0.1 };
  }
}

/**
 * Adaptive blur and soft cuts from the album's Laplacian median: the upper median (no interpolation),
 * scaled and clamped so a sharp album does not flag normal photos and a soft album still flags its worst.
 */
export function computeBlurThresholds(analyses: readonly { laplacian: number }[]): CullThresholds {
  const laps = analyses
    .map((a) => a.laplacian ?? 0)
    .filter((v) => Number.isFinite(v))
    .sort((x, y) => x - y);
  if (!laps.length) return { blur: 20, soft: 45 };
  const median = laps[Math.floor(laps.length / 2)]!;
  const blur = clamp(median * 0.42, 10, 36);
  const soft = clamp(median * 0.68, 26, 62);
  return { blur, soft };
}

/** 0..100 composite technical score; highlight clipping also costs a little. */
export function scoreAsset(analysis: QualityAnalysis, category = 'none'): number {
  const w = categoryWeights(category);
  const sharpNorm = clamp((analysis.sharpness ?? 0) / 100);
  const expNorm = clamp((scoreExposure(analysis) ?? 0) / 100);
  const colorNorm = clamp((analysis.colorfulness ?? 0) / 70);
  const contrastNorm = clamp((analysis.stdLuma ?? 0) / 70);
  let score = 100 * (w.sharpness * sharpNorm + w.exposure * expNorm + w.color * colorNorm + w.contrast * contrastNorm);
  score -= Math.min(10, (analysis.highlightClip ?? 0) * 200);
  return Math.round(clamp(score, 0, 100) * 10) / 10;
}

/** Whether a photo's highlight clipping marks it as blown highlights. */
export function isHighlightClipped(a: Pick<QualityAnalysis, 'highlightClip' | 'p95'>): boolean {
  return a.highlightClip >= 0.02 || (a.highlightClip >= 0.006 && (a.p95 ?? 0) >= 250);
}

/** Epoch milliseconds of a `YYYY:MM:DD HH:MM:SS` capture time, or null. */
function captureTimeMs(exifDateTime: string | null): number | null {
  if (!exifDateTime) return null;
  return Date.parse(exifDateTime.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3'));
}

const DUP_HAMMING_MAX = 10;
const DUP_COSINE_MIN = 0.9;
const DUP_TIME_WINDOW_MS = 20_000;

/**
 * Run the quality cull over `assets` in album order. Returns the thresholds, the duplicate group count,
 * the selected count, and each asset's outcome in the same order.
 */
export function runQualityCull(assets: readonly CullAsset[], prefsInput: Partial<CullPreferences> = {}): CullOutcome {
  const prefs: CullPreferences = sanitizeCullPreferences({ ...defaultCullPreferences(), ...prefsInput });
  const mapping = prefs.star_color_mapping;
  const category: CullCategory = prefs.category || 'none';
  const thresholds = computeBlurThresholds(assets.map((a) => a.analysis));

  // 1. Per-asset flags, sharpness class and composite score.
  const out: AssetOutcome[] = assets.map((asset) => {
    const a = asset.analysis;
    const lap = a.laplacian ?? 0;
    const blurred = lap < thresholds.blur;
    const soft = !blurred && lap < thresholds.soft;
    const sharpnessScore: SharpnessScore = blurred ? SHARPNESS.BLUR : soft ? SHARPNESS.SOFT : SHARPNESS.SHARP;
    const highlightClip = a.highlightClip ?? 0;
    const highlights = isHighlightClipped(a);
    const closedEyes = Boolean(asset.closedEyes);
    const score = scoreAsset(a, category);
    const reasons: string[] = [];
    if (blurred) {
      reasons.push(
        `blur: Laplacian ${lap.toFixed(1)} < ${thresholds.blur.toFixed(1)} (album median ${thresholds.blur / 0.42 >= 10 && thresholds.blur / 0.42 <= 36 ? thresholds.blur / 0.42 : 'clamped'})`,
      );
    }
    if (soft) reasons.push(`soft focus: Laplacian ${lap.toFixed(1)} < ${thresholds.soft.toFixed(1)}`);
    if (highlights) reasons.push(`highlights: ${(highlightClip * 100).toFixed(2)}% clipped whites`);
    reasons.push(`score ${score}: sharpness ${a.sharpness ?? 0}, exposure ${scoreExposure(a)}, color ${a.colorfulness?.toFixed?.(1) ?? 0}`);
    return {
      key: asset.key,
      rating: 0,
      label: null,
      keywords: [],
      selected: false,
      flags: { blurred, soft, highlights, closedEyes },
      sharpnessScore,
      score,
      duplicateGroupId: null,
      duplicateRank: null,
      duplicateBest: false,
      duplicateGroupSize: null,
      bucket: null,
      reasons,
    };
  });

  // 2. Duplicate grouping: union-find over close appearance, capture time narrowing the looser match.
  // Two hashes at Hamming distance at most 10 differ by at most 2 bits in at least one of their
  // four 16-bit chunks, so photos are bucketed by chunk and each photo only compares with the
  // photos sharing a chunk up to two flipped bits — the same pairs, without a full all-pairs scan.
  const n = assets.length;
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const union = (i: number, j: number): void => {
    const a = find(i);
    const b = find(j);
    if (a !== b) parent[b] = a;
  };
  const times = assets.map((a) => captureTimeMs(a.dateTimeOriginal));
  const chunks = assets.map((a) => (a.analysis ? dhashChunks(a.analysis.dhash) : null));
  const chunkBuckets: (number[] | undefined)[] = new Array(4 * 65536);
  const seen = new Int32Array(n);
  let stamp = 0;
  const candidates: number[] = [];
  for (let j = 0; j < n; j++) {
    const da = assets[j]!.analysis;
    const cj = chunks[j];
    if (!da || !cj) continue;
    stamp += 1;
    candidates.length = 0;
    for (let c = 0; c < 4; c++) {
      const base = c * 65536;
      const v = cj[c]!;
      for (let m = 0; m < NEAR_CHUNK_MASKS.length; m++) {
        const list = chunkBuckets[base + (v ^ NEAR_CHUNK_MASKS[m]!)] as number[] | undefined;
        if (!list) continue;
        for (let q = 0; q < list.length; q++) {
          const i = list[q]!;
          if (seen[i] !== stamp) {
            seen[i] = stamp;
            candidates.push(i);
          }
        }
      }
    }
    for (let q = 0; q < candidates.length; q++) {
      const i = candidates[q]!;
      const db = assets[i]!.analysis;
      const ci = chunks[i];
      if (!db || !ci) continue;
      if (da.workingWidth && db.workingWidth && da.workingWidth !== db.workingWidth) {
        // Different aspect ratios are rarely true duplicate frames.
        const arA = da.workingWidth / da.workingHeight;
        const arB = db.workingWidth / db.workingHeight;
        if (Math.abs(arA - arB) > 0.08) continue;
      }
      const hd =
        POPCOUNT16[cj[0]! ^ ci[0]!]! +
        POPCOUNT16[cj[1]! ^ ci[1]!]! +
        POPCOUNT16[cj[2]! ^ ci[2]!]! +
        POPCOUNT16[cj[3]! ^ ci[3]!]!;
      if (hd > DUP_HAMMING_MAX) continue;
      const a = da.descriptor;
      const b = db.descriptor;
      const sim = a && b && a.length === b.length ? cosine(a, b) : 0;
      const tA = times[j]!;
      const tB = times[i]!;
      const timeOk = tA && tB ? Math.abs(tA - tB) <= DUP_TIME_WINDOW_MS : true;
      const veryCloseAppearance = hd <= 6 && sim >= 0.96;
      const closeAppearance = hd <= DUP_HAMMING_MAX && sim >= DUP_COSINE_MIN;
      if ((timeOk && closeAppearance) || veryCloseAppearance) union(i, j);
    }
    for (let c = 0; c < 4; c++) {
      const key = c * 65536 + cj[c]!;
      let list = chunkBuckets[key] as number[] | undefined;
      if (!list) {
        list = [];
        chunkBuckets[key] = list;
      }
      list.push(j);
    }
  }
  const groups = new Map<number, number[]>();
  assets.forEach((_, i) => {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root)!.push(i);
  });
  let groupCounter = 0;
  for (const memberIdx of groups.values()) {
    if (memberIdx.length < 2) continue;
    groupCounter++;
    const gid = `dup-${groupCounter}`;
    const rankedIdx = [...memberIdx].sort((x, y) => out[y]!.score - out[x]!.score);
    rankedIdx.forEach((idx, rank) => {
      const c = out[idx]!;
      c.duplicateGroupId = gid;
      c.duplicateRank = rank + 1;
      c.duplicateBest = rank === 0;
      c.duplicateGroupSize = memberIdx.length;
      if (rank === 0) c.reasons.push(`duplicate group ${gid}: best of ${memberIdx.length} (rank 1)`);
      else c.reasons.push(`duplicate group ${gid}: ranked ${rank + 1} of ${memberIdx.length}`);
    });
  }

  // 3. Buckets + automated selection. Manual decides nothing; Assisted flags only; Automated also picks.
  const type: CullType = CULL_TYPES.includes(prefs.cull_type) ? prefs.cull_type : 'auto';
  const applyBucket = (asset: AssetOutcome, bucket: Bucket): void => {
    const m = mapping[bucket];
    if (!m) return;
    if (m.should_run !== false) {
      if (typeof m.stars === 'number') asset.rating = m.stars;
      if (m.label !== undefined) asset.label = m.label;
      if (m.keyword && !asset.keywords.includes(m.keyword)) asset.keywords.push(m.keyword);
    }
    asset.bucket = bucket;
  };

  if (type === 'manual') {
    return { prefs, thresholds, duplicateGroupCount: groupCounter, selectedCount: 0, assets: out };
  }

  for (const c of out) {
    if (c.duplicateGroupId) {
      applyBucket(c, 'duplicates');
      if (!c.duplicateBest && mapping.duplicates.label) c.label = mapping.duplicates.label;
      c.reasons.push('bucket: duplicates');
    }
    if (c.flags.closedEyes) {
      applyBucket(c, 'closed_eyes');
      c.reasons.push('bucket: closed_eyes');
    }
    if (c.flags.blurred) {
      applyBucket(c, 'blurred');
      c.reasons.push('bucket: blurred');
    } else if (c.flags.highlights) {
      applyBucket(c, 'highlights');
      c.reasons.push('bucket: highlights');
    }
  }

  if (type === 'assisted') {
    return { prefs, thresholds, duplicateGroupCount: groupCounter, selectedCount: 0, assets: out };
  }

  const pct = clamp(
    Number(prefs.ai_threshold_c2t) || AUTO_CULL_C2T_DEFAULTS.DEFAULT,
    AUTO_CULL_C2T_DEFAULTS.MIN,
    AUTO_CULL_C2T_DEFAULTS.MAX,
  );
  const optout = (prefs.ai_threshold || 'standard').toLowerCase();
  const multiplier = ({ extreme: 0.5, few: 0.75, standard: 1, more: 1.35 } as Record<string, number>)[optout] ?? 1;
  const effectivePct = clamp(pct * multiplier, 1, 99);

  const eligibleIdx = out
    .map((_, i) => i)
    .filter((i) => {
      const c = out[i]!;
      return !c.flags.blurred && !c.flags.closedEyes && !(c.duplicateGroupId && !c.duplicateBest);
    });
  const rankedIdx = [...eligibleIdx].sort((a, b) => out[b]!.score - out[a]!.score);
  const target = Math.max(eligibleIdx.length ? 1 : 0, Math.round((rankedIdx.length * effectivePct) / 100));

  rankedIdx.forEach((idx, rank) => {
    const c = out[idx]!;
    if (rank < target) {
      c.selected = true;
      c.reasons.push(
        `selected: rank ${rank + 1}/${rankedIdx.length}, top ${effectivePct.toFixed(1)}% target (${target} of ${rankedIdx.length} eligible)`,
      );
      applyBucket(c, 'selected');
    } else if (optout === 'extreme' && rank < target + Math.max(1, Math.round(rankedIdx.length * 0.15))) {
      applyBucket(c, 'maybe');
      c.reasons.push('bucket: maybe (borderline, extreme threshold)');
    }
  });

  // Photos no earlier bucket claimed are unrated.
  for (const c of out) {
    if (!c.selected && c.bucket === null) {
      if (mapping.unrated.should_run !== false) {
        c.rating = mapping.unrated.stars ?? 0;
        c.label = mapping.unrated.label ?? null;
        c.bucket = 'unrated';
        c.reasons.push('bucket: unrated');
      }
    }
  }

  return { prefs, thresholds, duplicateGroupCount: groupCounter, selectedCount: target, assets: out };
}
