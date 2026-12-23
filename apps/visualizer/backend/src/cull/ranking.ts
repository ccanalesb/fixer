/**
 * The learned ranking signal (ADR-0024 / #655): a `priority` module that orders keepers, never
 * filters and never writes. It starts deterministic on the Score forecast `p8` (already near-perfect
 * for passed/filtered on the catalog) and only once enough opt-in feedback exists does a local linear
 * enrichment model blend the learned score with `p8`.
 *
 * Calibration is deterministic; only the ranking learns (#640). The sole preference signal that
 * trains the ranker is `cull_user_actions` (agree / should-have-been-filtered / sent-by-hand), mapped
 * to a keeper/reject label. With sparse labels the ranker stays `null` and the order is exactly `p8`.
 */

/** The minimum labelled rows a linear model fits on; below this the ranking is deterministic on `p8`. */
export const RANKING_LABEL_FLOOR = 100;

/** One photo the ranker orders: its deterministic baseline and the features the learned model reads. */
export interface RankablePhoto {
  imageKey: string;
  /** Highest P(≥ 8) over the Score forecast questions; null without a forecast answer. */
  p8: number | null;
  /** Named continuous features, each present with a numeric value (0 when unknown). */
  features: Record<string, number>;
}

/** A labelled row the ranker fits on: the photo's features and a keeper(1)/reject(0) label. */
export interface RankedExample {
  features: Record<string, number>;
  label: 0 | 1;
}

/** A fitted linear enrichment model. `coefficients[0]` is the intercept; the rest follow `featureNames`. */
export interface LearnedRanker {
  featureNames: string[];
  means: number[];
  scales: number[];
  coefficients: number[];
  /** Weight of the learned score over the deterministic `p8` baseline, in [0, 1]. */
  blend: number;
  /** How many labelled rows this was fitted on. */
  labels: number;
}

/** The deterministic baseline: `p8`, or 0 when no forecast answer is stored. */
export function baselineRankScore(p8: number | null): number {
  return p8 ?? 0;
}

function meanScale(values: number[]): { mean: number; scale: number } {
  const n = values.length;
  if (n === 0) return { mean: 0, scale: 1 };
  let sum = 0;
  for (const v of values) sum += v;
  const mean = sum / n;
  let varSum = 0;
  for (const v of values) varSum += (v - mean) * (v - mean);
  const scale = Math.sqrt(varSum / n) || 1;
  return { mean, scale };
}

/** Solve `X β = y` (least squares) via normal equations with Gaussian elimination (partial pivot). */
function solveNormalEquations(X: number[][], y: number[]): number[] {
  const n = X.length;
  const m = X[0]!.length;
  const A: number[][] = Array.from({ length: m }, () => new Array<number>(m).fill(0));
  const b: number[] = new Array<number>(m).fill(0);
  for (let i = 0; i < n; i += 1) {
    const xi = X[i]!;
    for (let p = 0; p < m; p += 1) {
      b[p]! += xi[p]! * y[i]!;
      for (let q = 0; q < m; q += 1) A[p]![q]! += xi[p]! * xi[q]!;
    }
  }
  // Augmented matrix, Gauss–Jordan with partial pivoting.
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < m; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < m; r += 1) if (Math.abs(M[r]![col]!) > Math.abs(M[pivot]![col]!)) pivot = r;
    if (M[pivot]![col] === 0) continue;
    [M[col], M[pivot]] = [M[pivot]!, M[col]!];
    for (let r = 0; r < m; r += 1) {
      if (r === col) continue;
      const factor = M[r]![col]! / M[col]![col]!;
      for (let c = col; c <= m; c += 1) M[r]![c]! -= factor * M[col]![c]!;
    }
  }
  return M.map((row, i) => row[m]! / (row[i]! || 1));
}

/**
 * Fit the linear enrichment model from labelled examples. Returns `null` when fewer than the floor
 * rows exist, so the ranking stays deterministic on `p8`. Standardises each feature, then regresses
 * the keeper/reject label on the standardised features with an intercept, and stores the params so a
 * later photo is standardised with the same means/scales.
 */
export function fitRanker(
  rows: readonly RankedExample[],
  opts: { floor?: number; blend?: number } = {},
): LearnedRanker | null {
  const floor = opts.floor ?? RANKING_LABEL_FLOOR;
  if (rows.length < floor) return null;
  const featureNames = Object.keys(rows[0]!.features).sort();
  const stats = featureNames.map((f) => meanScale(rows.map((r) => r.features[f] ?? 0)));

  const X = rows.map((row) => {
    const x = [1];
    for (let j = 0; j < featureNames.length; j += 1) {
      const raw = row.features[featureNames[j]!] ?? 0;
      x.push((raw - stats[j]!.mean) / stats[j]!.scale);
    }
    return x;
  });
  const y = rows.map((r) => r.label);

  return {
    featureNames,
    means: stats.map((s) => s.mean),
    scales: stats.map((s) => s.scale),
    coefficients: solveNormalEquations(X, y),
    blend: opts.blend ?? 0.5,
    labels: rows.length,
  };
}

/** The learned score for one photo's features, logistic-squashed to a probability in (0, 1). */
export function learnedScore(features: Record<string, number>, ranker: LearnedRanker): number {
  let s = ranker.coefficients[0]!;
  for (let j = 0; j < ranker.featureNames.length; j += 1) {
    const raw = features[ranker.featureNames[j]!] ?? 0;
    s += ranker.coefficients[j + 1]! * ((raw - ranker.means[j]!) / ranker.scales[j]!);
  }
  return 1 / (1 + Math.exp(-s));
}

/** The ranking score: `p8` alone when there is no model, else the blend with the learned score. */
export function rankScore(
  p8: number | null,
  features: Record<string, number>,
  ranker: LearnedRanker | null,
): number {
  const base = baselineRankScore(p8);
  if (!ranker) return base;
  return (1 - ranker.blend) * base + ranker.blend * learnedScore(features, ranker);
}

/** Order keepers by descending ranking score, tie-breaking on image key for a stable, deterministic order. */
export function orderKeepers(photos: readonly RankablePhoto[], ranker: LearnedRanker | null): string[] {
  return photos
    .map((p) => ({ key: p.imageKey, score: rankScore(p.p8, p.features, ranker) }))
    .sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((e) => e.key);
}
