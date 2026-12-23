/**
 * YuNet decode: the cell math, the `sqrt(cls·obj)` score, landmark decode and NMS — against synthetic
 * tensors, no model in the loop.
 */
import { describe, expect, it } from 'vitest';
import { decodeYuNet, nmsYuNet, YUNET_INPUT_SIZE, YUNET_STRIDES, type YuNetFace } from '../src/imaging/yunet.js';

/** A zero-filled set of the twelve output tensors, at the model's 640×640 shape. */
function emptyOutputs(): Record<string, Float32Array> {
  const out: Record<string, Float32Array> = {};
  for (const s of YUNET_STRIDES) {
    const n = (YUNET_INPUT_SIZE / s) * (YUNET_INPUT_SIZE / s);
    out[`cls_${s}`] = new Float32Array(n);
    out[`obj_${s}`] = new Float32Array(n);
    out[`bbox_${s}`] = new Float32Array(n * 4);
    out[`kps_${s}`] = new Float32Array(n * 10);
  }
  return out;
}

describe('decodeYuNet', () => {
  it('returns no faces when every score is below the threshold', () => {
    expect(decodeYuNet(emptyOutputs(), { scoreThreshold: 0.6 })).toEqual([]);
  });

  it('decodes a single high-score cell to its expected box and score', () => {
    const out = emptyOutputs();
    const stride = 8;
    const cols = YUNET_INPUT_SIZE / stride;
    // Cell (r=2, c=3), idx = r*cols + c.
    const r = 2;
    const c = 3;
    const idx = r * cols + c;
    out[`cls_${stride}`]![idx] = 0.64;
    out[`obj_${stride}`]![idx] = 0.25; // score = sqrt(0.16) = 0.4
    // bbox offsets: cx offset 0.5, cy offset -0.25, w log 0, h log ln(2)
    out[`bbox_${stride}`]![idx * 4 + 0] = 0.5;
    out[`bbox_${stride}`]![idx * 4 + 1] = -0.25;
    out[`bbox_${stride}`]![idx * 4 + 2] = 0;
    out[`bbox_${stride}`]![idx * 4 + 3] = Math.log(2);

    const faces = decodeYuNet(out, { scoreThreshold: 0.3 });
    expect(faces).toHaveLength(1);
    const f = faces[0]!;
    expect(f.score).toBeCloseTo(0.4, 5);
    const cx = (c + 0.5) * stride;
    const cy = (r - 0.25) * stride;
    const w = 1 * stride;
    const h = 2 * stride;
    expect(f.box.x).toBeCloseTo(cx - w / 2, 5);
    expect(f.box.y).toBeCloseTo(cy - h / 2, 5);
    expect(f.box.w).toBeCloseTo(w, 5);
    expect(f.box.h).toBeCloseTo(h, 5);
  });

  it('decodes landmarks at the same cell as offset + cell, times stride', () => {
    const out = emptyOutputs();
    const stride = 16;
    const cols = YUNET_INPUT_SIZE / stride;
    const idx = 0;
    out[`cls_${stride}`]![idx] = 1;
    out[`obj_${stride}`]![idx] = 1;
    out[`kps_${stride}`]![idx * 10 + 0] = 0.5; // right eye x
    out[`kps_${stride}`]![idx * 10 + 1] = -0.25; // right eye y

    const faces = decodeYuNet(out, { scoreThreshold: 0.6 });
    expect(faces).toHaveLength(1);
    expect(faces[0]!.landmarks[0]!.x).toBeCloseTo(0.5 * stride, 5);
    expect(faces[0]!.landmarks[0]!.y).toBeCloseTo(-0.25 * stride, 5);
  });

  it('uses the configured score threshold', () => {
    const out = emptyOutputs();
    const idx = 0;
    out.cls_8![idx] = 0.64;
    out.obj_8![idx] = 0.25; // score 0.4
    expect(decodeYuNet(out, { scoreThreshold: 0.6 })).toHaveLength(0);
    expect(decodeYuNet(out, { scoreThreshold: 0.3 })).toHaveLength(1);
  });
});

describe('nmsYuNet', () => {
  const face = (x: number, y: number, w: number, h: number, score: number): YuNetFace => ({
    box: { x, y, w, h },
    landmarks: [],
    score,
  });

  it('suppresses an overlapping lower-score box', () => {
    const a = face(0, 0, 10, 10, 0.9);
    const b = face(1, 1, 10, 10, 0.8); // IoU with a is high
    const kept = nmsYuNet([b, a], 0.3);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toBe(a);
  });

  it('keeps two well-separated boxes', () => {
    const a = face(0, 0, 10, 10, 0.9);
    const b = face(50, 50, 10, 10, 0.8);
    expect(nmsYuNet([a, b], 0.3)).toHaveLength(2);
  });
});
