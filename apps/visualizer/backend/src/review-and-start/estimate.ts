/**
 * How long a run takes, from the seconds per photo recent runs measured.
 *
 * With no finished run to measure, typical timings stand in and the estimate says so.
 */
import { existsSync } from 'node:fs';
import { config } from '../config.js';
import { openDb } from '../db/connection.js';

export type Capability = 'cull' | 'describe' | 'score';

/** Seconds per photo (cull, describe) and per photo and perspective (score) on a typical setup. */
export const TYPICAL_SECONDS: Record<Capability, number> = { cull: 0.5, describe: 8, score: 5 };

/** How many finished runs are read to measure. */
const RECENT_RUNS = 30;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

interface Sample {
  seconds: number;
  units: number;
}

function samplesFrom(type: string, result: Record<string, unknown>): Partial<Record<Capability, Sample>> {
  const durations = (result['durations_s'] ?? {}) as Record<string, unknown>;
  const out: Partial<Record<Capability, Sample>> = {};
  const cull = (type === 'batch_cull_photos_before_scoring' ? result : result['cull']) as Record<string, unknown> | undefined;
  if (cull) {
    const culled = num(cull['culled']);
    const perPhoto = num(cull['seconds_per_photo']);
    if (culled > 0 && perPhoto > 0) out.cull = { seconds: perPhoto * culled, units: culled };
  }
  const described = type === 'batch_analyze' ? num(result['describe_succeeded']) : num(result['described']);
  if (described > 0 && num(durations['describe']) > 0) out.describe = { seconds: num(durations['describe']), units: described };
  const scored = type === 'batch_analyze' ? num(result['score_succeeded']) : num(result['scored']);
  if (scored > 0 && num(durations['score']) > 0) out.score = { seconds: num(durations['score']), units: scored };
  return out;
}

/** Measured seconds per unit for each capability, or null where no recent run measured it. */
export function measuredSecondsPerUnit(): Record<Capability, number | null> {
  const totals: Record<Capability, Sample> = {
    cull: { seconds: 0, units: 0 },
    describe: { seconds: 0, units: 0 },
    score: { seconds: 0, units: 0 },
  };
  if (existsSync(config.VISUALIZER_DB)) {
    const db = openDb(config.VISUALIZER_DB, { readonly: true, vec: false });
    try {
      const rows = db
        .prepare(
          "SELECT type, result FROM jobs WHERE status = 'completed' AND result IS NOT NULL " +
            "AND type IN ('batch_analyze', 'batch_describe', 'batch_score', 'batch_cull_photos_before_scoring') " +
            'ORDER BY completed_at DESC LIMIT ?',
        )
        .all(RECENT_RUNS) as { type: string; result: string }[];
      for (const row of rows) {
        let result: unknown;
        try {
          result = JSON.parse(row.result);
        } catch {
          continue;
        }
        if (!result || typeof result !== 'object') continue;
        const samples = samplesFrom(row.type, result as Record<string, unknown>);
        for (const cap of Object.keys(samples) as Capability[]) {
          totals[cap].seconds += samples[cap]!.seconds;
          totals[cap].units += samples[cap]!.units;
        }
      }
    } finally {
      db.close();
    }
  }
  const per = (s: Sample) => (s.units > 0 ? s.seconds / s.units : null);
  return { cull: per(totals.cull), describe: per(totals.describe), score: per(totals.score) };
}

export interface RunEstimate {
  seconds: number;
  /** `measured` when every capability in the run has a recent timing, else `typical`. */
  basis: 'measured' | 'typical';
}

/** Seconds for `units` of work per capability. */
export function estimateRun(units: Partial<Record<Capability, number>>): RunEstimate {
  const measured = measuredSecondsPerUnit();
  let seconds = 0;
  let allMeasured = true;
  for (const cap of Object.keys(units) as Capability[]) {
    const n = units[cap] ?? 0;
    if (n <= 0) continue;
    const per = measured[cap];
    if (per === null) allMeasured = false;
    seconds += n * (per ?? TYPICAL_SECONDS[cap]);
  }
  return { seconds: Math.round(seconds), basis: allMeasured ? 'measured' : 'typical' };
}
