/**
 * Feature extraction and label mapping for the learned ranking (#640 / #655). Pure: reads the already
 * stored per-photo readouts (frame substance, faces+pose) and maps `cull_user_actions` to a keeper/reject
 * label. No pixel work, no model call.
 *
 * The only preference signal that trains the ranker is `cull_user_actions`: a keeper is the user sending
 * the photo by hand; a reject is the user agreeing it was filtered, saying it should have been filtered,
 * or setting it aside. Lightroom rejects/picks are deliberately NOT labels until #335's burst separation
 * and the pick-flag contamination check resolve.
 */
import type { CullUserAction } from '../db/library/cull-user-actions.js';

/** The named features the linear ranker reads, each defaulting to 0 when the readout is absent. */
export interface RankingFeatures {
  /** Technical sharpness (frame substance `lap_var`); higher is sharper. */
  lap_var: number;
  /** Exposure warning (frame substance `blown_frac_235`); higher is more blown highlights. */
  blown_frac_235: number;
  /** Face aggregate (faces+pose `face_count`). */
  face_count: number;
  /** Pose quality (faces+pose `max_abs_yaw`); lower is more frontal. */
  max_abs_yaw: number;
}

/** Stored readouts a photo's ranking features are derived from. */
export interface RankingReadouts {
  lapVar: number | null;
  blownFrac235: number | null;
  faceCount: number | null;
  maxAbsYaw: number | null;
}

export const RANKING_FEATURE_NAMES = ['lap_var', 'blown_frac_235', 'face_count', 'max_abs_yaw'] as const;

/** Features as a plain `Record<string, number>` for the ranker, from the stored readouts. */
export function photoFeatures(readouts: RankingReadouts): Record<string, number> {
  return {
    lap_var: readouts.lapVar ?? 0,
    blown_frac_235: readouts.blownFrac235 ?? 0,
    face_count: readouts.faceCount ?? 0,
    max_abs_yaw: readouts.maxAbsYaw ?? 0,
  };
}

/** Map a user action to a training label: keeper (`1`), reject (`0`), or `null` when not a preference. */
export function actionLabel(action: CullUserAction): 0 | 1 | null {
  if (action === 'sent_by_hand') return 1;
  if (action === 'agrees_with_filter' || action === 'should_have_been_filtered' || action === 'set_aside_by_hand') {
    return 0;
  }
  return null;
}
