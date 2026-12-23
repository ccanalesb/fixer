/**
 * The ranking signal's database read: assemble the keepers with their deterministic `p8` baseline and
 * their features, fit the learned ranker from opt-in `cull_user_actions`, and return the ordered keys.
 *
 * Read-only and non-filtering by design (#640): ranking orders keepers, never changes a verdict and
 * never writes. With fewer than the label floor the ranker is `null` and the order is exactly `p8`.
 */
import type { Db } from '../connection.js';
import { loadFrameSubstanceVerdictMap } from './frame-substance.js';
import { loadFacePoseMap } from './face-pose.js';
import { actionLabel, photoFeatures } from '../../cull/ranking-features.js';
import { fitRanker, orderKeepers, type LearnedRanker, type RankablePhoto } from '../../cull/ranking.js';
import type { CullUserAction } from './cull-user-actions.js';

/** One keeper with its deterministic baseline and stored readouts. */
export interface KeeperRow {
  image_key: string;
  score_forecast_p8: number | null;
  lap_var: number | null;
  blown_frac_235: number | null;
  face_count: number | null;
  max_abs_yaw: number | null;
}

/** The current keepers' ranking: the ordered keys and the learned ranker (null while deterministic). */
export interface KeeperRanking {
  keys: string[];
  ranker: LearnedRanker | null;
  /** How many labelled rows the ranker was fitted on (0 while deterministic). */
  labelCount: number;
}

/** Keepers: passed by the summary, or sent by hand. */
export function listKeepers(db: Db): KeeperRow[] {
  return db
    .prepare(
      `SELECT v.image_key, v.score_forecast_p8
       FROM cull_verdicts v
       WHERE v.verdict = 'passed' OR v.sent_by_hand = 1
       ORDER BY v.image_key`,
    )
    .all() as KeeperRow[];
}

function attachFeatures(db: Db, keepers: KeeperRow[]): KeeperRow[] {
  const substance = loadFrameSubstanceVerdictMap(db);
  const pose = loadFacePoseMap(db);
  return keepers.map((k) => {
    const fs = substance.get(k.image_key);
    const fp = pose.get(k.image_key);
    return {
      ...k,
      lap_var: fs?.lap_var ?? null,
      blown_frac_235: fs?.blown_frac_235 ?? null,
      face_count: fp?.face_count ?? null,
      max_abs_yaw: fp?.max_abs_yaw ?? null,
    };
  });
}

/** A keeper/reject label derived from one user action, or `null` when the action is not a preference. */
export const labelFromAction = actionLabel;

/** Labelled examples from `cull_user_actions`, joined to their readouts, for fitting the ranker. */
export function loadRankedExamples(db: Db): { features: Record<string, number>; label: 0 | 1 }[] {
  const actions = db
    .prepare(
      `SELECT image_key, action FROM cull_user_actions
       WHERE action IN ('sent_by_hand','agrees_with_filter','should_have_been_filtered','set_aside_by_hand')`,
    )
    .all() as { image_key: string; action: CullUserAction }[];

  const substance = loadFrameSubstanceVerdictMap(db);
  const pose = loadFacePoseMap(db);
  const out: { features: Record<string, number>; label: 0 | 1 }[] = [];
  for (const a of actions) {
    const label = labelFromAction(a.action);
    if (label === null) continue;
    const fs = substance.get(a.image_key);
    const fp = pose.get(a.image_key);
    out.push({
      label,
      features: photoFeatures({
        lapVar: fs?.lap_var ?? null,
        blownFrac235: fs?.blown_frac_235 ?? null,
        faceCount: fp?.face_count ?? null,
        maxAbsYaw: fp?.max_abs_yaw ?? null,
      }),
    });
  }
  return out;
}

/** Rank the keepers: deterministic on `p8` below the label floor, enriched by the learned model above it. */
export function rankKeepers(db: Db, opts: { floor?: number } = {}): KeeperRanking {
  const keepers = attachFeatures(db, listKeepers(db));
  const examples = loadRankedExamples(db);
  const ranker = fitRanker(examples, { floor: opts.floor });

  const photos: RankablePhoto[] = keepers.map((k) => ({
    imageKey: k.image_key,
    p8: k.score_forecast_p8,
    features: photoFeatures({
      lapVar: k.lap_var,
      blownFrac235: k.blown_frac_235,
      faceCount: k.face_count,
      maxAbsYaw: k.max_abs_yaw,
    }),
  }));

  return { keys: orderKeepers(photos, ranker), ranker, labelCount: examples.length };
}
