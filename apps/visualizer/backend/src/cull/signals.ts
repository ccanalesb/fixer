/**
 * The local vision-signal layer (ADR-0024): a set of independent signal modules behind one
 * interface, run in the cull pass after frame substance and independent of the System One stages.
 *
 * A **signal module** produces one per-photo signal. Its `role` is declared, not runtime config:
 * `filter` signals can set a photo aside, `priority` signals rank it, `annotation` signals only add
 * context. Deterministic signals (sharpness) have no model identity — their version is the algorithm's
 * parameters; model-backed signals add a model identity later.
 *
 * This slice ships the first module only: sharpness, which reuses the `lap_var` frame substance already
 * computes (no new pixel work). The signal reads through `image_frame_substance`, so a photo with no
 * `lap_var` is `not_computed` and one whose preview was rebuilt after judging is `stale` — neither
 * filters; a `filter` signal that is stale or not computed annotates only.
 */
import type { LocalSignalBlock } from './types.js';
import type { Bucket } from './quality/cull.js';

/** A signal's role in the verdict: filter can set aside, priority ranks, annotation only adds context. */
export type SignalRole = 'filter' | 'priority' | 'annotation';

/** One signal module's stable identity. Deterministic modules carry no model identity. */
export interface SignalModule {
  id: string;
  role: SignalRole;
  /** The module's algorithm version; parameters (and model identity, when it has one) are its own. */
  version: string;
}

export const SHARPNESS_ID = 'sharpness';
export const SHARPNESS_VERSION = 'v1';

export const SHARPNESS_MODULE: SignalModule = { id: SHARPNESS_ID, role: 'filter', version: SHARPNESS_VERSION };

/** The identifier recorded on a verdict when the sharpness signal sets a photo aside. */
export const sharpnessSignalKey = (): string => `${SHARPNESS_ID}@${SHARPNESS_VERSION}`;

export const FACES_POSE_ID = 'faces+pose';
export const FACES_POSE_VERSION = 'v1';

export const FACES_POSE_MODULE: SignalModule = { id: FACES_POSE_ID, role: 'filter', version: FACES_POSE_VERSION };

/** The identifier recorded on a verdict when the faces+pose signal sets a photo aside. */
export const facesPoseSignalKey = (): string => `${FACES_POSE_ID}@${FACES_POSE_VERSION}`;

/**
 * The default pose-acceptability cut for the faces+pose filter: a face whose yaw exceeds this (in
 * absolute degrees) is not frontal and can be set aside. Seeded conservatively until the held-out set
 * calibrates it per shoot type.
 */
export const FACES_POSE_YAW_DEFAULT = 30;

export const EYE_STATE_ID = 'eye state';
export const EYE_STATE_VERSION = 'v1';

/** The Cull pick as a local signal: set aside what the quality pass did not pick. */
export const CULL_NOT_SELECTED_ID = 'cull-not-selected';
export const CULL_NOT_SELECTED_VERSION = 'v1';

export const RANKING_ID = 'ranking';
export const RANKING_VERSION = 'v1';

/** The learned ranking module: a `priority` signal that orders keepers, never filters and never writes. */
export const RANKING_MODULE: SignalModule = { id: RANKING_ID, role: 'priority', version: RANKING_VERSION };

export const EMOTION_ID = 'emotion';
export const EMOTION_VERSION = 'v1';

/** The emotion annotation module: adds context (percentiles until calibrated), never filters. */
export const EMOTION_MODULE: SignalModule = { id: EMOTION_ID, role: 'annotation', version: EMOTION_VERSION };

export const AESTHETICS_ID = 'aesthetics';
export const AESTHETICS_VERSION = 'v1';

/** The aesthetics annotation module: adds a per-photo score (percentiles until calibrated), never filters. */
export const AESTHETICS_MODULE: SignalModule = { id: AESTHETICS_ID, role: 'annotation', version: AESTHETICS_VERSION };

export const EYE_STATE_MODULE: SignalModule = { id: EYE_STATE_ID, role: 'filter', version: EYE_STATE_VERSION };

/** The identifier recorded on a verdict when the eye-state signal sets a photo aside. */
export const eyeStateSignalKey = (): string => `${EYE_STATE_ID}@${EYE_STATE_VERSION}`;

/** The Cull pick module: a `filter` signal that sets aside what the quality pass did not pick. */
export const CULL_NOT_SELECTED_MODULE: SignalModule = { id: CULL_NOT_SELECTED_ID, role: 'filter', version: CULL_NOT_SELECTED_VERSION };

/** The identifier recorded on a verdict when the Cull pick signal sets a photo aside. */
export const cullNotSelectedSignalKey = (): string => `${CULL_NOT_SELECTED_ID}@${CULL_NOT_SELECTED_VERSION}`;

/**
 * The default eye-openness threshold for the eye-state filter: a face whose eyes are both closed below
 * this probability is set aside. FaceAttribNet's per-eye heads are independent, so "closed" means both
 * fall below the cut. Seeded conservatively until the held-out set calibrates it per shoot type.
 */
export const EYE_STATE_CLOSED_DEFAULT = 0.5;

/** The default sharpness cuts: `blurred < 10`, `soft < 25`. The blurred cut is the filter threshold. */
export const SHARPNESS_BLURRED_DEFAULT = 10;
export const SHARPNESS_SOFT_DEFAULT = 25;

/** The adaptive blurred cut floors: `clamp(median × 0.42, 8, 36)`. */
export const SHARPNESS_ADAPTIVE_MIN = 8;
export const SHARPNESS_ADAPTIVE_MAX = 36;
export const SHARPNESS_ADAPTIVE_RATIO = 0.42;

/** Whether a signal value is present and current, so it can filter. */
export type SignalState = 'not_computed' | 'stale' | 'present';

export type SharpnessTier = 'sharp' | 'soft' | 'blurred' | 'unknown';

/** The sharpness signal's readout for one photo, before the threshold decides it. */
export interface SharpnessReadout {
  state: SignalState;
  lapVar: number | null;
}

/**
 * The soft cut tracks the blurred cut at the default ratio (soft/blurred = 25/10), so a lower filter threshold
 * lowers the annotation boundary with it. The `soft` tier never filters — only `blurred` does.
 */
export function sharpnessCuts(threshold: number): { blurredCut: number; softCut: number } {
  return { blurredCut: threshold, softCut: threshold * (SHARPNESS_SOFT_DEFAULT / SHARPNESS_BLURRED_DEFAULT) };
}

export function blurTier(lapVar: number | null, cut: { blurredCut: number; softCut: number }): SharpnessTier {
  if (lapVar === null || !Number.isFinite(lapVar)) return 'unknown';
  if (lapVar < cut.blurredCut) return 'blurred';
  if (lapVar < cut.softCut) return 'soft';
  return 'sharp';
}

export interface SharpnessDecision {
  /** Whether the photo is set aside: only a `present` readout below the blurred cut filters. */
  filtered: boolean;
  detail: { state: SignalState; tier: SharpnessTier; lap_var: number | null; blurred_cut: number; soft_cut: number };
}

/** The sharpness signal's decision for a photo, from its readout and the config's module block. */
export function decideSharpness(readout: SharpnessReadout, block: LocalSignalBlock): SharpnessDecision {
  const cuts = sharpnessCuts(block.threshold ?? SHARPNESS_BLURRED_DEFAULT);
  const tier = readout.state === 'present' ? blurTier(readout.lapVar, cuts) : 'unknown';
  const filtered = block.enabled && readout.state === 'present' && tier === 'blurred';
  return {
    filtered,
    detail: {
      state: readout.state,
      tier,
      lap_var: readout.lapVar,
      blurred_cut: cuts.blurredCut,
      soft_cut: cuts.softCut,
    },
  };
}

/** The faces+pose signal's readout for one photo: how many faces, and the worst (largest) absolute yaw. */
export interface FacesPoseReadout {
  state: SignalState;
  faceCount: number | null;
  /** The largest absolute yaw (degrees) across detected faces; null when no face was judged. */
  maxAbsYaw: number | null;
}

export interface FacesPoseDecision {
  filtered: boolean;
  detail: { state: SignalState; face_count: number | null; max_abs_yaw: number | null; yaw_cut: number };
}

/**
 * The faces+pose signal's decision: a present readout whose worst face's absolute yaw exceeds the cut
 * is non-frontal and set aside. Photos with no face are never filtered here (absence of a face is not a
 * pose failure); a stale or not-computed readout annotates only.
 */
export function decideFacesPose(readout: FacesPoseReadout, block: LocalSignalBlock): FacesPoseDecision {
  const yawCut = block.threshold ?? FACES_POSE_YAW_DEFAULT;
  const present = readout.state === 'present';
  const nonFrontal = present && readout.maxAbsYaw !== null && readout.maxAbsYaw > yawCut;
  return {
    filtered: block.enabled && nonFrontal,
    detail: {
      state: readout.state,
      face_count: readout.faceCount,
      max_abs_yaw: readout.maxAbsYaw,
      yaw_cut: yawCut,
    },
  };
}

/** The eye-state signal's readout for one photo: the per-eye open probabilities. */
export interface EyeStateReadout {
  state: SignalState;
  leftEyeOpen: number | null;
  rightEyeOpen: number | null;
}

/** The Cull pick's readout for one photo: the pick the quality pass stored, current for its preview. */
export interface CullPickReadout {
  state: SignalState;
  /** The quality pass's pick; null when it made none (manual mode, or unflagged in assisted mode). */
  bucket: Bucket | null;
}

export interface CullNotSelectedDecision {
  filtered: boolean;
  detail: { state: SignalState; bucket: Bucket | null };
}

/**
 * The Cull pick signal's decision: a present outcome with a pick other than `selected` is set aside while
 * the block is on. An outcome with no pick at all is not filtered — the pass decided nothing for it; a
 * photo Cull never checked, or whose preview was rebuilt after it did, is not filtered here.
 */
export function decideCullNotSelected(readout: CullPickReadout, block: LocalSignalBlock): CullNotSelectedDecision {
  const leftOut = readout.bucket !== null && readout.bucket !== 'selected';
  return {
    filtered: block.enabled && readout.state === 'present' && leftOut,
    detail: { state: readout.state, bucket: readout.bucket },
  };
}

export interface EyeStateDecision {
  filtered: boolean;
  detail: { state: SignalState; left_eye_open: number | null; right_eye_open: number | null; closed_cut: number };
}

/**
 * The eye-state signal's decision: a present readout whose eyes are both closed below the cut is set
 * aside. A photo with no face (no readout at all) is never filtered here; a stale or not-computed
 * readout annotates only.
 */
export function decideEyeState(readout: EyeStateReadout, block: LocalSignalBlock): EyeStateDecision {
  const cut = block.threshold ?? EYE_STATE_CLOSED_DEFAULT;
  const closed =
    readout.state === 'present' &&
    readout.leftEyeOpen !== null &&
    readout.rightEyeOpen !== null &&
    readout.leftEyeOpen < cut &&
    readout.rightEyeOpen < cut;
  return {
    filtered: block.enabled && closed,
    detail: {
      state: readout.state,
      left_eye_open: readout.leftEyeOpen,
      right_eye_open: readout.rightEyeOpen,
      closed_cut: cut,
    },
  };
}
