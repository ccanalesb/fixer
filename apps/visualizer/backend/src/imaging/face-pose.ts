/**
 * Head-pose (yaw) from YuNet's five face landmarks — a provisional, model-free estimate until the
 * held-out set calibrates it. YuNet returns right eye, left eye, nose tip and the two mouth corners;
 * the yaw here uses the lateral asymmetry between the nose and the two eyes, which is a bounded,
 * monotonic proxy for frontalness.
 *
 * The formula maps the asymmetry ratio to degrees: `(dL − dR) / (dL + dR) × 90`, where `dL`/`dR`
 * are the nose-to-left-eye and nose-to-right-eye distances. A frontal face has `dL ≈ dR` → 0°; a full
 * profile drives one distance toward zero → ±90°. The sign follows the turn direction (positive is
 * nose to the subject's left). It is a seed, not a calibration: the default cut (30°) is conservative
 * and expected to be replaced by per-shoot-type values from the evaluation harness.
 */

export interface Landmark2D {
  x: number;
  y: number;
}

/** YuNet's five landmarks in order: right eye, left eye, nose tip, right mouth corner, left mouth corner. */
export interface FaceLandmarks {
  rightEye: Landmark2D;
  leftEye: Landmark2D;
  nose: Landmark2D;
}

const dist = (a: Landmark2D, b: Landmark2D): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Absolute yaw in degrees from the nose-to-eye asymmetry. Returns `null` when the eyes coincide (a
 * degenerate face) so the caller can skip rather than divide into a nonsense angle.
 */
export function yawFromLandmarks(lm: FaceLandmarks): number | null {
  const dL = dist(lm.nose, lm.leftEye);
  const dR = dist(lm.nose, lm.rightEye);
  const sum = dL + dR;
  if (sum <= 0) return null;
  return ((dL - dR) / sum) * 90;
}

/** The absolute yaw of one YuNet face, from its five landmarks. */
export function faceYaw(landmarks: Landmark2D[]): number | null {
  if (landmarks.length < 3) return null;
  return yawFromLandmarks({ rightEye: landmarks[0]!, leftEye: landmarks[1]!, nose: landmarks[2]! });
}
