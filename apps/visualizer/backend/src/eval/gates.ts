/**
 * Gates A–E for local signal evaluation (ADR-0024), ratified by the owner.
 *
 * Each gate is a pure function over per-photo rows so it is testable without a
 * database and reusable by the `evaluate` command. "Prevalence" is the catalog
 * failure base rate, used as the chance baseline Gate A must beat.
 *
 * Confidence intervals are Wilson intervals (the owner specified Wilson or
 * Clopper–Pearson for proportions), with the "rule of three" upper bound for a
 * zero-event observation.
 */
import { createHash } from 'node:crypto';

export interface GateRow {
  imageKey: string;
  /** True when the photo should be set aside (a genuine failure). */
  labelPositive: boolean;
  /** The signal's score; higher means more likely a failure. */
  score: number;
  /** Whether this photo is a deliberate hard-negative keeper (low-key/high-key/night). */
  hardNegative: boolean;
}

export interface GateResult {
  gate: 'A' | 'B' | 'C' | 'D' | 'E';
  value: number;
  threshold: number;
  /** True when the gate passes (value meets the threshold's direction). */
  passes: boolean;
  note: string;
}

/** A Wilson 95% lower confidence bound for a proportion `x/n`. */
export function wilsonLower(x: number, n: number): number {
  if (n === 0) return 0;
  const z = 1.96;
  const p = x / n;
  const denom = 1 + z * z / n;
  const centre = (p + z * z / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n)) / denom;
  return Math.max(0, centre - half);
}

/** A Wilson 95% upper confidence bound for a proportion `x/n`. */
export function wilsonUpper(x: number, n: number): number {
  if (n === 0) return 0;
  const z = 1.96;
  const p = x / n;
  const denom = 1 + z * z / n;
  const centre = (p + z * z / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n)) / denom;
  return Math.min(1, centre + half);
}

/** The "rule of three" upper bound when a rate is observed zero times in `n` tries. */
export function ruleOfThree(n: number): number {
  return n === 0 ? 1 : Math.min(1, 3 / n);
}

/** Average precision of a score ranking failures above keepers. */
export function averagePrecision(rows: GateRow[]): number {
  const sorted = [...rows].sort((a, b) => b.score - a.score);
  let hits = 0;
  let sum = 0;
  const totalPos = sorted.filter((r) => r.labelPositive).length;
  if (totalPos === 0) return 0;
  sorted.forEach((row, i) => {
    if (row.labelPositive) {
      hits += 1;
      sum += hits / (i + 1);
    }
  });
  return sum / totalPos;
}

/** Expected Calibration Error from a score treated as a probability in [0,1]. */
export function expectedCalibrationError(rows: GateRow[], bins = 10): number {
  if (rows.length === 0) return 0;
  let sum = 0;
  for (let b = 0; b < bins; b++) {
    const lo = b / bins;
    const hi = (b + 1) / bins;
    const inBin = rows.filter((r) => r.score >= lo && r.score < hi);
    if (inBin.length === 0) continue;
    const predicted = inBin.reduce((s, r) => s + r.score, 0) / inBin.length;
    const observed = inBin.filter((r) => r.labelPositive).length / inBin.length;
    sum += (Math.abs(predicted - observed) * inBin.length) / rows.length;
  }
  return sum;
}

/** Gate A: skill — held-out AP must clear the prevalence baseline. */
export function gateA(rows: GateRow[], prevalence: number): GateResult {
  const ap = averagePrecision(rows);
  return {
    gate: 'A',
    value: ap,
    threshold: prevalence,
    passes: ap > prevalence,
    note: 'average precision over the chance (prevalence) baseline',
  };
}

/** Gate B: calibration — ECE must be at most 0.05. */
export function gateB(rows: GateRow[]): GateResult {
  const ece = expectedCalibrationError(rows);
  return { gate: 'B', value: ece, threshold: 0.05, passes: ece <= 0.05, note: 'expected calibration error' };
}

/** Gate C: set-aside — keeper-hide upper bound and set-aside precision at a queue. */
export function gateC(rows: GateRow[], queueFraction: number): GateResult {
  const sorted = [...rows].sort((a, b) => b.score - a.score);
  const queueSize = Math.round(rows.length * queueFraction);
  const setAside = sorted.slice(0, queueSize);
  const tp = setAside.filter((r) => r.labelPositive).length;
  const fp = setAside.filter((r) => !r.labelPositive).length;
  const keepers = rows.filter((r) => !r.labelPositive).length;
  // Zero observed hidden keepers uses the rule of three, per the owner's zero-event rule.
  const keeperHideUpper = keepers === 0 ? 0 : fp === 0 ? ruleOfThree(keepers) : wilsonUpper(fp, keepers);
  const precisionLower = setAside.length === 0 ? 0 : wilsonLower(tp, setAside.length);
  // The gate is the tighter of the two bars: hide ≤ 1% and precision ≥ 50%.
  const passes = keeperHideUpper <= 0.01 && precisionLower >= 0.5;
  return {
    gate: 'C',
    value: keeperHideUpper,
    threshold: 0.01,
    passes,
    note: `keeper-hide upper ≤ 1% (${keeperHideUpper.toFixed(4)}), set-aside precision lower ≥ 50% (${precisionLower.toFixed(4)})`,
  };
}

/** Gate D: Lightroom write — wrong-write rate must be at or below 0.1%. */
export function gateD(writes: { wrong: boolean }[]): GateResult {
  const wrong = writes.filter((w) => w.wrong).length;
  const upper = wrong === 0 ? ruleOfThree(writes.length) : wilsonUpper(wrong, writes.length);
  return {
    gate: 'D',
    value: upper,
    threshold: 0.001,
    passes: upper <= 0.001,
    note: 'wrong-write upper 95% bound; zero errors uses the rule of three',
  };
}

/** Gate E: deliberate work — no hard-negative stratum may exceed the keeper-hide budget. */
export function gateE(rows: GateRow[], queueFraction: number): GateResult {
  const hard = rows.filter((r) => r.hardNegative);
  if (hard.length === 0) return { gate: 'E', value: 0, threshold: 0.01, passes: true, note: 'no hard negatives in the set' };
  const sorted = [...hard].sort((a, b) => b.score - a.score);
  const queueSize = Math.round(hard.length * queueFraction);
  const fp = sorted.slice(0, queueSize).filter((r) => !r.labelPositive).length;
  const upper = fp === 0 ? ruleOfThree(hard.length) : wilsonUpper(fp, hard.length);
  return {
    gate: 'E',
    value: upper,
    threshold: 0.01,
    passes: upper <= 0.01,
    note: 'hard-negative keeper-hide upper 95% bound',
  };
}

/** A stable hash of a result set, so an evaluation run can be re-identified. */
export function runHash(rows: GateRow[]): string {
  const body = rows.map((r) => `${r.imageKey}:${r.labelPositive ? 1 : 0}:${r.score}`).sort().join('\n');
  return createHash('sha256').update(body).digest('hex').slice(0, 16);
}
