/**
 * The deterministic quality cull: adaptive thresholds, flags, composite score, duplicate groups and
 * the bucket assignment, over synthetic analysed assets in album order.
 */
import { describe, expect, it } from 'vitest';
import {
  computeBlurThresholds,
  isHighlightClipped,
  runQualityCull,
  sanitizeCullPreferences,
  scoreAsset,
  type CullAsset,
} from '../src/cull/quality/cull.js';
import type { QualityAnalysis } from '../src/cull/quality/analysis.js';

function analysis(overrides: Partial<QualityAnalysis> = {}): QualityAnalysis {
  return {
    laplacian: 300,
    tenengrad: 100,
    sharpness: 80,
    meanLuma: 120,
    medianLuma: 120,
    stdLuma: 40,
    p05: 10,
    p95: 220,
    highlightClip: 0,
    shadowClip: 0,
    colorfulness: 30,
    meanSaturation: 0.2,
    meanR: 120,
    meanG: 120,
    meanB: 120,
    dhash: '0000000000000000',
    descriptor: new Array(48).fill(0.5),
    workingWidth: 1024,
    workingHeight: 683,
    ...overrides,
  };
}

let nextLook = 0;

/** A look nothing else shares: a one-hot descriptor and a hash distinct from every other asset. */
function uniqueLook(): Partial<QualityAnalysis> {
  const i = nextLook++;
  const descriptor = new Array(48).fill(0.01);
  descriptor[i % 48] = 1;
  return { dhash: (BigInt(i + 1) * 0x9e3779b97f4a7c15n & 0xffffffffffffffffn).toString(16).padStart(16, '0'), descriptor };
}

function asset(key: string, overrides: Partial<QualityAnalysis> = {}, extra: Partial<CullAsset> = {}): CullAsset {
  const look = overrides.dhash === undefined && overrides.descriptor === undefined ? uniqueLook() : {};
  return { key, analysis: analysis({ ...look, ...overrides }), dateTimeOriginal: null, closedEyes: false, ...extra };
}

describe('computeBlurThresholds', () => {
  it('is the upper median scaled and clamped to the floors and ceilings', () => {
    expect(computeBlurThresholds([])).toEqual({ blur: 20, soft: 45 });
    // 5 laps, median index 2 = 30 -> 12.6 and 20.4, floored to 10 and raised to soft floor 26.
    expect(computeBlurThresholds([10, 20, 30, 40, 50].map((laplacian) => ({ laplacian })))).toEqual({ blur: 12.6, soft: 26 });
    // Very sharp album: both clamps hit their ceilings.
    expect(computeBlurThresholds([1000, 1000, 1000].map((laplacian) => ({ laplacian })))).toEqual({ blur: 36, soft: 62 });
  });

  it('uses the middle element without interpolating two middles', () => {
    // 4 laps: floor(4/2) = 2 -> the third value, 400 -> blur 168 clamped to 36.
    expect(computeBlurThresholds([10, 20, 400, 500].map((laplacian) => ({ laplacian })))).toEqual({ blur: 36, soft: 62 });
  });
});

describe('isHighlightClipped', () => {
  it('flags 2% clipped, or 0.6% when the 95th percentile is blown', () => {
    expect(isHighlightClipped({ highlightClip: 0.02, p95: 100 })).toBe(true);
    expect(isHighlightClipped({ highlightClip: 0.006, p95: 250 })).toBe(true);
    expect(isHighlightClipped({ highlightClip: 0.006, p95: 249 })).toBe(false);
    expect(isHighlightClipped({ highlightClip: 0.005, p95: 255 })).toBe(false);
  });
});

describe('scoreAsset', () => {
  it('is a 0..100 weighted blend rounded to one decimal', () => {
    const perfect = scoreAsset(
      analysis({ sharpness: 100, medianLuma: 120, highlightClip: 0, shadowClip: 0, colorfulness: 70, stdLuma: 70 }),
    );
    expect(perfect).toBe(100);
    expect(scoreAsset(analysis({ sharpness: 0 }))).toBeGreaterThan(0);
    expect(scoreAsset(analysis({ sharpness: 0 }))).toBeLessThan(100);
  });

  it('subtracts up to ten points for highlight clipping', () => {
    const base = { sharpness: 100, medianLuma: 120, highlightClip: 0.05, colorfulness: 70, stdLuma: 70 };
    const unclipped = scoreAsset(analysis({ ...base, highlightClip: 0 }));
    const clipped = scoreAsset(analysis(base));
    expect(unclipped).toBe(100);
    expect(clipped).toBeLessThan(unclipped);
  });

  it('weights sharpness more for sports and less for portraits', () => {
    const soft = analysis({ sharpness: 20, medianLuma: 120, colorfulness: 70, stdLuma: 70 });
    expect(scoreAsset(soft, 'sports_photography')).toBeLessThan(scoreAsset(soft, 'portrait_headshots'));
  });
});

describe('runQualityCull', () => {
  it('flags blurred below the blur cut and soft between the cuts, and never both', () => {
    const assets = [
      asset('sharp', { laplacian: 500 }, { dateTimeOriginal: '2024:01:01 10:00:00' }),
      asset('soft', { laplacian: 50 }, { dateTimeOriginal: '2024:01:01 10:00:00' }),
      asset('blurred', { laplacian: 10 }, { dateTimeOriginal: '2024:01:01 10:00:00' }),
      asset('sharp2', { laplacian: 400 }),
    ];
    // Laps sorted [10, 50, 400, 500], upper median index 2 = 400 -> ceilings 36 / 62.
    expect(computeBlurThresholds(assets.map((a) => a.analysis))).toEqual({ blur: 36, soft: 62 });
    const out = runQualityCull(assets);
    const byKey = new Map(out.assets.map((a) => [a.key, a]));
    expect(byKey.get('sharp')!.flags).toMatchObject({ blurred: false, soft: false });
    expect(byKey.get('soft')!.flags).toMatchObject({ blurred: false, soft: true });
    expect(byKey.get('blurred')!.flags).toMatchObject({ blurred: true, soft: false });
    expect(byKey.get('blurred')!.bucket).toBe('blurred');
    expect(byKey.get('blurred')!.rating).toBe(2);
    expect(byKey.get('blurred')!.label).toBe('Red');
    expect(byKey.get('soft')!.sharpnessScore).toBe(2);
    expect(byKey.get('sharp')!.sharpnessScore).toBe(3);
  });

  it('selects the top 25% of eligible photos and leaves the rest unrated', () => {
    const assets = Array.from({ length: 8 }, (_, i) => asset(`p${i}`, { sharpness: 10 + i * 10, laplacian: 200 }));
    const out = runQualityCull(assets);
    const selected = out.assets.filter((a) => a.selected).map((a) => a.key);
    expect(out.selectedCount).toBe(2);
    expect(selected.sort()).toEqual(['p6', 'p7']);
    expect(out.assets.find((a) => a.key === 'p7')!.bucket).toBe('selected');
    expect(out.assets.find((a) => a.key === 'p7')!.rating).toBe(5);
    expect(out.assets.find((a) => a.key === 'p7')!.label).toBe('Green');
    expect(out.assets.find((a) => a.key === 'p0')!.bucket).toBe('unrated');
    expect(out.assets.find((a) => a.key === 'p0')!.rating).toBe(0);
  });

  it('sends a highlighted photo to highlights, with its 5 blue stars', () => {
    const assets = [
      asset('a', { highlightClip: 0.05, p95: 255, laplacian: 200 }),
      asset('b', { laplacian: 200 }),
    ];
    const out = runQualityCull(assets);
    const a = out.assets.find((x) => x.key === 'a')!;
    expect(a.flags.highlights).toBe(true);
    expect(a.bucket).toBe('highlights');
    expect(a.rating).toBe(5);
    expect(a.label).toBe('Blue');
    // The highlighted photo is still eligible for selection and wins on score? It has a clipping penalty;
    // b is eligible too: target = 1 (25% of 2), the higher score takes it.
    expect(out.assets.filter((x) => x.selected)).toHaveLength(1);
  });

  it('keeps closed eyes in the closed_eyes bucket even when sharp and eligible', () => {
    const assets = [
      asset('a', { laplacian: 400 }, { closedEyes: true }),
      asset('b', { laplacian: 400 }),
    ];
    const out = runQualityCull(assets);
    const a = out.assets.find((x) => x.key === 'a')!;
    expect(a.bucket).toBe('closed_eyes');
    expect(a.rating).toBe(1);
    expect(a.selected).toBe(false);
    expect(out.assets.find((x) => x.key === 'b')!.selected).toBe(true);
  });

  it('groups identical looks into a duplicate group, ranks by score and keeps only the best eligible', () => {
    const look = { dhash: 'ffffffffffffffff', descriptor: new Array(48).fill(0.5) };
    const assets = [
      asset('best', { ...look, sharpness: 90, laplacian: 400 }),
      asset('worse', { ...look, sharpness: 30, laplacian: 400 }),
      asset('other', { dhash: '0000000000000000', descriptor: new Array(48).fill(0.1), laplacian: 400 }),
    ];
    const out = runQualityCull(assets);
    expect(out.duplicateGroupCount).toBe(1);
    const best = out.assets.find((a) => a.key === 'best')!;
    const worse = out.assets.find((a) => a.key === 'worse')!;
    expect(best).toMatchObject({ duplicateGroupId: 'dup-1', duplicateRank: 1, duplicateBest: true, duplicateGroupSize: 2 });
    expect(worse).toMatchObject({ duplicateGroupId: 'dup-1', duplicateRank: 2, duplicateBest: false, duplicateGroupSize: 2 });
    expect(worse.bucket).toBe('duplicates');
    expect(worse.rating).toBe(3);
    expect(worse.selected).toBe(false);
    // The best duplicate can still be selected, and its bucket is then `selected`.
    expect(best.selected).toBe(true);
    expect(best.bucket).toBe('selected');
    expect(out.assets.find((a) => a.key === 'other')!.duplicateGroupId).toBeNull();
  });

  it('only groups photos taken within 20 seconds unless they are nearly identical', () => {
    // Same look, clearly different capture times: not a duplicate.
    const look = { dhash: 'ffffffffffffffff', descriptor: new Array(48).fill(0.5) };
    const far = runQualityCull([
      asset('a', { ...look, dhash: 'fffffffffffffff0', descriptor: new Array(48).fill(0.5) }, { dateTimeOriginal: '2024:01:01 10:00:00' }),
      asset('b', { ...look, dhash: '0fffffffffffffff', descriptor: new Array(48).fill(0.5) }, { dateTimeOriginal: '2024:01:01 10:00:30' }),
    ]);
    expect(far.duplicateGroupCount).toBe(0);

    // Same look within 20 seconds: a group.
    const near = runQualityCull([
      asset('a', { ...look, dhash: 'fffffffffffffff0', descriptor: new Array(48).fill(0.5) }, { dateTimeOriginal: '2024:01:01 10:00:00' }),
      asset('b', { ...look, dhash: '0fffffffffffffff', descriptor: new Array(48).fill(0.5) }, { dateTimeOriginal: '2024:01:01 10:00:20' }),
    ]);
    expect(near.duplicateGroupCount).toBe(1);

    // Without any capture time the close-appearance rule still groups them.
    const noTime = runQualityCull([asset('a', look), asset('b', look)]);
    expect(noTime.duplicateGroupCount).toBe(1);
  });

  it('does not group photos with different aspect ratios', () => {
    const look = { dhash: 'fffffffffffffff0', descriptor: new Array(48).fill(0.5) };
    const other = { dhash: '0fffffffffffffff', descriptor: new Array(48).fill(0.5) };
    const out = runQualityCull([
      asset('wide', { ...look, workingWidth: 1024, workingHeight: 500 }),
      asset('tall', { ...other, workingWidth: 700, workingHeight: 1024 }),
    ]);
    expect(out.duplicateGroupCount).toBe(0);
    // Same aspect ratio (both 2:1) with different working widths is still grouped.
    const sameShape = runQualityCull([
      asset('big', { ...look, workingWidth: 1024, workingHeight: 512 }),
      asset('small', { ...other, workingWidth: 800, workingHeight: 400 }),
    ]);
    expect(sameShape.duplicateGroupCount).toBe(1);
  });

  it('breaks score ties by album order', () => {
    const assets = ['first', 'second', 'third', 'fourth'].map((key) => asset(key, { laplacian: 200 }));
    const out = runQualityCull(assets);
    expect(out.assets.filter((a) => a.selected).map((a) => a.key)).toEqual(['first']);
  });

  it('sizes the target from ai_threshold_c2t and the extreme/few/more multipliers', () => {
    const make = () => Array.from({ length: 8 }, (_, i) => asset(`p${i}`, { sharpness: 10 + i * 10, laplacian: 200 }));
    expect(runQualityCull(make(), { ai_threshold_c2t: 50 }).selectedCount).toBe(4);
    expect(runQualityCull(make(), { ai_threshold: 'extreme' }).selectedCount).toBe(1);
    expect(runQualityCull(make(), { ai_threshold: 'more' }).selectedCount).toBe(3);
    const extreme = runQualityCull(make(), { ai_threshold: 'extreme' });
    expect(extreme.assets.filter((a) => a.bucket === 'maybe').length).toBe(1);
    expect(extreme.assets.find((a) => a.bucket === 'maybe')!.rating).toBe(4);
    expect(extreme.assets.find((a) => a.bucket === 'maybe')!.label).toBe('Blue');
  });

  it('carries the mapping stars, labels and keywords onto each bucket', () => {
    const out = runQualityCull([
      asset('sel', { sharpness: 100, laplacian: 400 }),
      asset('plain', { sharpness: 5, laplacian: 400 }),
    ]);
    expect(out.duplicateGroupCount).toBe(0);
    const sel = out.assets.find((a) => a.key === 'sel')!;
    const plain = out.assets.find((a) => a.key === 'plain')!;
    expect(sel.keywords).toContain('selected');
    expect(plain.keywords).toEqual([]);
    expect(plain.rating).toBe(0);
    expect(plain.label).toBeNull();
    expect(sel.reasons.some((r) => r.startsWith('selected: rank 1/2'))).toBe(true);
    expect(plain.reasons).toContain('bucket: unrated');
  });

  it('manual mode flags and groups but makes no pick, no rating and no selection', () => {
    const look = { dhash: 'fffffffffffffff0', descriptor: new Array(48).fill(0.5) };
    const assets = [
      asset('sharp', { sharpness: 100, laplacian: 400 }),
      asset('flat', { laplacian: 10 }),
      asset('dupA', look, { dateTimeOriginal: '2024:01:01 10:00:00' }),
      asset('dupB', { ...look, dhash: '0fffffffffffffff' }, { dateTimeOriginal: '2024:01:01 10:00:05' }),
      asset('eyes', { laplacian: 400 }, { closedEyes: true }),
    ];
    const out = runQualityCull(assets, { cull_type: 'manual' });
    expect(out.duplicateGroupCount).toBe(1);
    expect(out.selectedCount).toBe(0);
    expect(out.thresholds.blur).toBeGreaterThan(0);
    for (const a of out.assets) {
      expect(a.bucket).toBeNull();
      expect(a.selected).toBe(false);
      expect(a.rating).toBe(0);
      expect(a.label).toBeNull();
      expect(a.keywords).toEqual([]);
    }
    const byKey = new Map(out.assets.map((a) => [a.key, a]));
    expect(byKey.get('flat')!.flags.blurred).toBe(true);
    expect(byKey.get('eyes')!.flags.closedEyes).toBe(true);
    expect(byKey.get('dupA')!.duplicateGroupId).toBe('dup-1');
    expect(byKey.get('dupA')!.reasons.some((r) => r.startsWith('duplicate group dup-1'))).toBe(true);
    expect(byKey.get('flat')!.reasons.some((r) => r.startsWith('blur:'))).toBe(true);
  });

  it('assisted mode flags and buckets what it flags, but selects nothing and leaves clean photos unpicked', () => {
    const assets = [
      asset('sharp', { sharpness: 100, laplacian: 400 }),
      asset('flat', { laplacian: 10 }),
      asset('eyes', { laplacian: 400 }, { closedEyes: true }),
      asset('blown', { highlightClip: 0.05, p95: 255, laplacian: 400 }),
    ];
    const out = runQualityCull(assets, { cull_type: 'assisted' });
    const byKey = new Map(out.assets.map((a) => [a.key, a]));
    expect(out.selectedCount).toBe(0);
    expect(byKey.get('flat')!.bucket).toBe('blurred');
    expect(byKey.get('flat')!.rating).toBe(2);
    expect(byKey.get('eyes')!.bucket).toBe('closed_eyes');
    expect(byKey.get('eyes')!.rating).toBe(1);
    expect(byKey.get('blown')!.bucket).toBe('highlights');
    expect(byKey.get('blown')!.rating).toBe(5);
    expect(byKey.get('sharp')!.bucket).toBeNull();
    expect(byKey.get('sharp')!.selected).toBe(false);
    expect(byKey.get('sharp')!.rating).toBe(0);
    expect(byKey.get('sharp')!.keywords).toEqual([]);
  });

  it('sanitizes preferences: unknown choices revert to defaults and the target is clamped', () => {
    expect(sanitizeCullPreferences({ cull_type: 'turbo', category: 'nope', ai_threshold: 'always', ai_threshold_c2t: 0 })).toMatchObject({
      cull_type: 'auto',
      category: 'none',
      ai_threshold: 'standard',
      ai_threshold_c2t: 25,
    });
    expect(sanitizeCullPreferences({ ai_threshold_c2t: 500 }).ai_threshold_c2t).toBe(99);
    expect(sanitizeCullPreferences({ ai_threshold_c2t: -3 }).ai_threshold_c2t).toBe(1);
    expect(sanitizeCullPreferences(null)).toEqual(
      sanitizeCullPreferences({}),
    );
    expect(runQualityCull([asset('a', { laplacian: 400 })], { cull_type: 'bogus' as never }).selectedCount).toBe(1);
  });
});
