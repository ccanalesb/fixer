import { describe, expect, it } from 'vitest';
import {
  baselineRankScore,
  fitRanker,
  learnedScore,
  orderKeepers,
  rankScore,
  type RankablePhoto,
  type RankedExample,
} from '../src/cull/ranking.js';

const photo = (imageKey: string, p8: number | null, features: Record<string, number> = {}): RankablePhoto => ({
  imageKey,
  p8,
  features,
});

describe('baselineRankScore', () => {
  it('is p8 when present, 0 when absent', () => {
    expect(baselineRankScore(0.93)).toBe(0.93);
    expect(baselineRankScore(null)).toBe(0);
  });
});

describe('orderKeepers with no ranker', () => {
  it('orders exactly by descending p8, tie-breaking on key', () => {
    const keys = orderKeepers([photo('b', 0.5), photo('a', 0.9), photo('c', 0.5)], null);
    expect(keys).toEqual(['a', 'b', 'c']);
  });

  it('treats a missing p8 as 0', () => {
    const keys = orderKeepers([photo('b', null), photo('a', 0.1)], null);
    expect(keys).toEqual(['a', 'b']);
  });
});

describe('fitRanker', () => {
  it('returns null below the label floor', () => {
    const rows: RankedExample[] = [{ features: { a: 1 }, label: 1 }];
    expect(fitRanker(rows, { floor: 2 })).toBeNull();
  });

  it('fits a linear enrichment model that ranks keepers above rejects', () => {
    // A feature that separates keepers (high) from rejects (low). Linear regression is an enrichment
    // score, not a hard classifier, so the learned score only needs to point the right way.
    const rows: RankedExample[] = Array.from({ length: 120 }, (_, i) => ({
      features: { quality: i < 60 ? 10 : 0 },
      label: (i < 60 ? 1 : 0) as 0 | 1,
    }));
    const ranker = fitRanker(rows);
    expect(ranker).not.toBeNull();
    expect(ranker!.featureNames).toEqual(['quality']);
    expect(ranker!.labels).toBe(120);
    expect(learnedScore({ quality: 10 }, ranker!)).toBeGreaterThan(learnedScore({ quality: 0 }, ranker!));
  });
});

describe('rankScore blend', () => {
  it('blends the learned score into p8', () => {
    const ranker = fitRanker(
      Array.from({ length: 120 }, (_, i) => ({ features: { q: i }, label: (i >= 60 ? 1 : 0) as 0 | 1 })),
      { blend: 0.5 },
    )!;
    const base = rankScore(0.8, { q: 120 }, null);
    const blended = rankScore(0.8, { q: 120 }, ranker);
    expect(blended).not.toBe(base);
    expect(blended).toBeGreaterThanOrEqual(0);
    expect(blended).toBeLessThanOrEqual(1);
  });
});
