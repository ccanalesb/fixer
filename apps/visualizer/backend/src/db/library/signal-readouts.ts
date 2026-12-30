/**
 * Per-photo local-signal readouts for the Cull gallery: one row per photo with the raw values each
 * signal module reads, reified into the tier the gallery's tags and filters use.
 *
 * The readouts re-use the same per-photo `*Readout` helpers the cull pass itself uses (so the gallery
 * can never disagree with what a photo was decided on), each with its own staleness check. Sharpness is
 * reified into a tier with the pipeline's own blurred/soft cuts; faces+pose and eye state reify into the
 * boolean the filter tests against its threshold. Aesthetics and emotion annotate with their raw value.
 * Ranking annotates with the photo's 1-based position among the keepers.
 */
import type { Db } from '../connection.js';
import { getCurrentPipelineSetting } from './cull-pipeline.js';
import { sharpnessReadout } from './frame-substance.js';
import { facesPoseReadout } from './face-pose.js';
import { eyeStateReadout } from './eye-state.js';
import { aestheticsReadout } from './aesthetics.js';
import { emotionReadout } from './emotion.js';
import { rankKeepers } from './ranking.js';
import { blurTier, sharpnessCuts, SHARPNESS_BLURRED_DEFAULT } from '../../cull/signals.js';
import { EYE_STATE_CLOSED_DEFAULT, FACES_POSE_YAW_DEFAULT } from '../../cull/signals.js';
import type { SignalState, SharpnessTier } from '../../cull/signals.js';

export type { SignalState, SharpnessTier };

/** One photo's readouts across the five signal modules, enough to draw its Cull tags. */
export interface SignalReadout {
  image_key: string;
  /** Sharpness filter: the tier under the pipeline's current blurred/soft cuts. */
  sharpness: { state: SignalState; tier: SharpnessTier; lap_var: number | null };
  /** Faces+pose filter: whether the worst face's absolute yaw exceeds the current cut. */
  facesPose: { state: SignalState; face_count: number | null; max_abs_yaw: number | null; non_frontal: boolean };
  /** Eye-state filter: whether both eyes fall below the current closed cut. */
  eyeState: { state: SignalState; left_eye_open: number | null; right_eye_open: number | null; closed: boolean };
  /** Aesthetics annotation: the raw score, when present. */
  aesthetics: { state: SignalState; score: number | null };
  /** Emotion annotation: the dominant class, when present. */
  emotion: { state: SignalState; dominant: string | null; dominant_prob: number | null };
  /** Ranking annotation: 1-based position among keepers, or null when the photo is not a keeper. */
  rank: number | null;
}

/** Read the five signals' readouts for `keys`, keyed by image key, in one pass. */
export function loadSignalReadouts(db: Db, keys: readonly string[]): Map<string, SignalReadout> {
  const { config } = getCurrentPipelineSetting(db);
  const blocks = config.local_signals ?? [];
  const sharpnessBlock = blocks.find((b) => b.id === 'sharpness');
  const facesBlock = blocks.find((b) => b.id === 'faces+pose');
  const eyeBlock = blocks.find((b) => b.id === 'eye state');
  const sharpnessCut = sharpnessBlock?.threshold ?? SHARPNESS_BLURRED_DEFAULT;
  const yawCut = facesBlock?.threshold ?? FACES_POSE_YAW_DEFAULT;
  const closedCut = eyeBlock?.threshold ?? EYE_STATE_CLOSED_DEFAULT;
  const cuts = sharpnessCuts(sharpnessCut);

  const ranking = rankKeepers(db);
  const rankByKey = new Map<string, number>();
  ranking.keys.forEach((key, i) => rankByKey.set(key, i + 1));

  const out = new Map<string, SignalReadout>();
  for (const key of keys) {
    const sharpness = sharpnessReadout(db, key);
    const facesPose = facesPoseReadout(db, key);
    const eyeState = eyeStateReadout(db, key);
    const aesthetics = aestheticsReadout(db, key);
    const emotion = emotionReadout(db, key);

    out.set(key, {
      image_key: key,
      sharpness: {
        state: sharpness.state,
        tier: sharpness.state === 'present' ? blurTier(sharpness.lapVar, cuts) : 'unknown',
        lap_var: sharpness.lapVar,
      },
      facesPose: {
        state: facesPose.state,
        face_count: facesPose.faceCount,
        max_abs_yaw: facesPose.maxAbsYaw,
        non_frontal:
          facesPose.state === 'present' && facesPose.maxAbsYaw !== null && facesPose.maxAbsYaw > yawCut,
      },
      eyeState: {
        state: eyeState.state,
        left_eye_open: eyeState.leftEyeOpen,
        right_eye_open: eyeState.rightEyeOpen,
        closed:
          eyeState.state === 'present' &&
          eyeState.leftEyeOpen !== null &&
          eyeState.rightEyeOpen !== null &&
          eyeState.leftEyeOpen < closedCut &&
          eyeState.rightEyeOpen < closedCut,
      },
      aesthetics: { state: aesthetics.state, score: aesthetics.score },
      emotion: {
        state: emotion.state,
        dominant: emotion.dominant,
        dominant_prob: emotion.dominantProb,
      },
      rank: rankByKey.get(key) ?? null,
    });
  }
  return out;
}
