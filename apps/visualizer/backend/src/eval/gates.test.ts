import { describe, expect, it } from 'vitest';
import {
  averagePrecision,
  expectedCalibrationError,
  gateA,
  gateB,
  gateC,
  gateD,
  gateE,
  ruleOfThree,
  wilsonLower,
  wilsonUpper,
  type GateRow,
} from './gates.js';

function row(key: string, over: Partial<GateRow> = {}): GateRow {
  return { imageKey: key, labelPositive: true, score: 0.5, hardNegative: false, ...over };
}

/** A simple seeded PRNG so the calibration fixtures are deterministic. */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

describe('wilson and rule of three', () => {
  it('bounds a zero-event rate at about 3/n', () => {
    expect(ruleOfThree(60)).toBeCloseTo(0.05, 2);
    expect(ruleOfThree(300)).toBeCloseTo(0.01, 2);
  });
  it('gives a lower bound below and an upper bound above the observed proportion', () => {
    expect(wilsonLower(30, 100)).toBeLessThan(0.3);
    expect(wilsonUpper(30, 100)).toBeGreaterThan(0.3);
  });
});

describe('average precision and ECE', () => {
  it('is 1 for a perfect ranking and lower otherwise', () => {
    const perfect = [row('a', { score: 0.9 }), row('b', { score: 0.8, labelPositive: false })];
    expect(averagePrecision(perfect)).toBe(1);
    const mixed = [row('a', { score: 0.5, labelPositive: false }), row('b', { score: 0.4 })];
    expect(averagePrecision(mixed)).toBeLessThan(1);
  });

  it('is low for a well-calibrated score and high for a miscalibrated one', () => {
    const rand = rng(42);
    const calibrated = Array.from({ length: 1000 }, (_, i) => {
      const s = rand();
      return row(`c${i}`, { score: s, labelPositive: rand() < s });
    });
    const miscalibrated = Array.from({ length: 1000 }, (_, i) =>
      row(`m${i}`, { score: rand(), labelPositive: rand() < 0.5 }),
    );
    const eceCal = expectedCalibrationError(calibrated);
    const eceMis = expectedCalibrationError(miscalibrated);
    expect(eceCal).toBeLessThan(0.05);
    expect(eceMis).toBeGreaterThan(eceCal);
  });
});

describe('gates', () => {
  it('Gate A passes when AP clears the prevalence baseline', () => {
    const rows = [
      row('a', { score: 0.9 }),
      row('b', { score: 0.8, labelPositive: false }),
      row('c', { score: 0.7 }),
      row('d', { score: 0.6, labelPositive: false }),
    ];
    // AP ≈ 0.83; it clears a 0.5 prevalence but not a 0.9 one.
    expect(gateA(rows, 0.5).passes).toBe(true);
    expect(gateA(rows, 0.9).passes).toBe(false);
  });

  it('Gate B passes at low ECE and fails at high ECE', () => {
    const rand = rng(7);
    const calibrated = Array.from({ length: 1000 }, (_, i) => {
      const s = rand();
      return row(`c${i}`, { score: s, labelPositive: rand() < s });
    });
    const miscalibrated = Array.from({ length: 1000 }, (_, i) =>
      row(`m${i}`, { score: rand(), labelPositive: rand() < 0.5 }),
    );
    expect(gateB(calibrated).passes).toBe(true);
    expect(gateB(miscalibrated).passes).toBe(false);
  });

  it('Gate C passes only when the queue hides keepers below the budget', () => {
    // 350 keepers (low score) and 50 failures (high score). A 12.5% queue holds the
    // 50 failures exactly, so zero keepers are hidden and the rule of three
    // (~3/350 ≈ 0.9%) clears the 1% budget.
    const rows = [
      ...Array.from({ length: 50 }, (_, i) => row(`f${i}`, { score: 0.9 })),
      ...Array.from({ length: 350 }, (_, i) => row(`k${i}`, { score: 0.1, labelPositive: false })),
    ];
    expect(gateC(rows, 0.125).passes).toBe(true);
    // A queue that reaches into the keepers hides some, and no longer passes.
    expect(gateC(rows, 0.2).passes).toBe(false);
  });

  it('Gate D requires about 3000 clean writes for zero errors to pass', () => {
    expect(gateD(Array.from({ length: 300 }, () => ({ wrong: false }))).passes).toBe(false);
    expect(gateD(Array.from({ length: 3000 }, () => ({ wrong: false }))).passes).toBe(true);
    expect(
      gateD(Array.from({ length: 3000 }, () => ({ wrong: false })).concat({ wrong: true })).passes,
    ).toBe(false);
  });

  it('Gate E fails when a hard-negative keeper is hidden', () => {
    const hard = [
      row('a', { hardNegative: true, score: 0.9 }),
      row('b', { hardNegative: true, score: 0.8, labelPositive: false }),
    ];
    expect(gateE(hard, 0.5).passes).toBe(false);
  });
});
