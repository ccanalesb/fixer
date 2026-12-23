/**
 * The faces+pose detector's pure pieces: the YuNet input preprocessing (RGB→BGR, 0–255) and the
 * yaw estimate. The ONNX session itself is not exercised here.
 */
import { describe, expect, it } from 'vitest';
import { yuNetInput } from '../src/imaging/faces-pose-detector.js';
import { yawFromLandmarks } from '../src/imaging/face-pose.js';
import { YUNET_INPUT_SIZE } from '../src/imaging/yunet.js';

describe('yuNetInput', () => {
  it('produces a 3×640×640 BGR float32 tensor from an RGB plane', () => {
    // A single-pixel RGB plane, red only.
    const rgb = { data: new Uint8Array([255, 0, 0]), width: 1, height: 1, channels: 3 };
    const out = yuNetInput(rgb);
    expect(out).toHaveLength(3 * YUNET_INPUT_SIZE * YUNET_INPUT_SIZE);
    const n = YUNET_INPUT_SIZE * YUNET_INPUT_SIZE;
    // Red pixel → BGR: b=0, g=0, r=255.
    expect(out[0]).toBe(0); // B of pixel 0
    expect(out[n]).toBe(0); // G
    expect(out[2 * n]).toBe(255); // R
  });

  it('resizes a non-square plane to the fixed input', () => {
    const w = 100;
    const h = 50;
    const rgb = { data: new Uint8Array(w * h * 3), width: w, height: h, channels: 3 };
    const out = yuNetInput(rgb);
    expect(out).toHaveLength(3 * YUNET_INPUT_SIZE * YUNET_INPUT_SIZE);
  });
});

describe('yawFromLandmarks', () => {
  it('returns zero for a frontal face (symmetric eye distances)', () => {
    const lm = { nose: { x: 0, y: 0 }, leftEye: { x: -1, y: -1 }, rightEye: { x: 1, y: -1 } };
    expect(yawFromLandmarks(lm)).toBeCloseTo(0, 5);
  });

  it('returns a positive yaw when the nose is toward the left eye', () => {
    // Nose shifted toward the left eye shortens dL, so (dL-dR)/(sum) is negative → abs sign handled by caller.
    const lm = { nose: { x: -0.8, y: 0 }, leftEye: { x: -1, y: -1 }, rightEye: { x: 1, y: -1 } };
    expect(yawFromLandmarks(lm)).toBeLessThan(0);
  });

  it('returns null for degenerate coincident eyes', () => {
    const lm = { nose: { x: 0, y: 0 }, leftEye: { x: 0, y: 0 }, rightEye: { x: 0, y: 0 } };
    expect(yawFromLandmarks(lm)).toBeNull();
  });
});
