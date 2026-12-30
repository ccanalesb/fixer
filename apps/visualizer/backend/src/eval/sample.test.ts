import { describe, expect, it } from 'vitest';
import {
  drawSnapshot,
  foldFor,
  groupKey,
  snapshotId,
  tonalStratum,
  type SnapshotInput,
} from './sample.js';

function input(key: string, over: Partial<SnapshotInput> = {}): SnapshotInput {
  return {
    imageKey: key,
    dateTaken: '2026-06-01T10:00:00',
    iso: '100',
    blackFrac: null,
    blownFrac: null,
    ...over,
  };
}

describe('tonalStratum', () => {
  it('labels low-key from the clipped-shadow fraction', () => {
    expect(tonalStratum(input('a', { blackFrac: 0.6 }))).toBe('low_key');
  });
  it('labels high-key from the clipped-highlight fraction', () => {
    expect(tonalStratum(input('a', { blownFrac: 0.7 }))).toBe('high_key');
  });
  it('labels night from ISO, and normal otherwise', () => {
    expect(tonalStratum(input('a', { iso: '6400' }))).toBe('night');
    expect(tonalStratum(input('a', { iso: '100' }))).toBe('normal');
  });
  it('prefers the clipped fractions over ISO', () => {
    expect(tonalStratum(input('a', { blackFrac: 0.6, iso: '6400' }))).toBe('low_key');
  });
});

describe('groupKey and foldFor', () => {
  it('groups by the date taken day', () => {
    expect(groupKey(input('a', { dateTaken: '2026-06-01T08:00:00' }))).toBe('2026-06-01');
    expect(groupKey(input('a', { dateTaken: null }))).toBe('ungrouped');
  });
  it('is deterministic for a given group and seed', () => {
    expect(foldFor('2026-06-01', 'fixer')).toBe(foldFor('2026-06-01', 'fixer'));
  });
});

describe('drawSnapshot', () => {
  it('never splits a shoot group across calibration and test', () => {
    const inputs = [
      input('a', { dateTaken: '2026-06-01T08:00:00' }),
      input('b', { dateTaken: '2026-06-01T09:00:00' }),
      input('c', { dateTaken: '2026-06-01T10:00:00' }),
    ];
    const drawn = drawSnapshot(inputs, { size: 3, seed: 'fixer' });
    expect(drawn).toHaveLength(3);
    const folds = new Set(drawn.map((d) => d.fold));
    expect(folds.size).toBe(1);
  });

  it('is reproducible from the same seed', () => {
    const inputs = Array.from({ length: 40 }, (_, i) => input(`k${i}`, { dateTaken: `2026-06-${(i % 28) + 1}T08:00:00` }));
    const a = drawSnapshot(inputs, { size: 20, seed: 'fixer' });
    const b = drawSnapshot(inputs, { size: 20, seed: 'fixer' });
    expect(a.map((p) => p.imageKey)).toEqual(b.map((p) => p.imageKey));
    expect(snapshotId(a, 'fixer')).toBe(snapshotId(b, 'fixer'));
  });

  it('keeps a deliberate low-key stratum present rather than dropping it', () => {
    const inputs = [
      ...Array.from({ length: 30 }, (_, i) => input(`n${i}`, { dateTaken: `2026-06-${(i % 28) + 1}T08:00:00` })),
      input('lowkey-1', { blackFrac: 0.9, dateTaken: '2026-07-01T08:00:00' }),
    ];
    const drawn = drawSnapshot(inputs, { size: 30, seed: 'fixer' });
    expect(drawn.some((d) => d.stratum === 'low_key')).toBe(true);
  });

  it('records a positive inclusion probability per stratum', () => {
    const inputs = Array.from({ length: 50 }, (_, i) => input(`k${i}`, { dateTaken: `2026-06-${(i % 28) + 1}T08:00:00` }));
    const drawn = drawSnapshot(inputs, { size: 20, seed: 'fixer' });
    for (const d of drawn) expect(d.inclusionProbability).toBeGreaterThan(0);
  });
});
