import { describe, expect, it } from 'vitest';
import { emotionInput } from '../src/imaging/emotion-detector.js';
import type { Plane } from '../src/imaging/pil-resample.js';

const SIZE = 224;
const PIXELS = SIZE * SIZE;

function makePlane(
  width: number,
  height: number,
  fill: (x: number, y: number, channel: number) => number,
  channels = 3,
): Plane {
  const data = new Uint8Array(width * height * channels);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const base = (y * width + x) * channels;
      for (let c = 0; c < channels; c += 1) data[base + c] = fill(x, y, c);
    }
  }
  return { data, width, height, channels };
}

describe('emotionInput', () => {
  it('normalizes RGB bytes with ImageNet mean/std in CHW order', () => {
    // A single pure-red plane (255,0,0) → R channel = (1 - 0.485)/0.229, G/B = (0 - mean)/std.
    const plane = makePlane(SIZE, SIZE, (_x, _y, c) => (c === 0 ? 255 : 0), 3);
    const out = emotionInput(plane, { x: 0, y: 0, w: SIZE, h: SIZE });

    expect(out).toHaveLength(3 * PIXELS);
    const r = (255 / 255 - 0.485) / 0.229;
    const g = (0 / 255 - 0.456) / 0.224;
    const b = (0 / 255 - 0.406) / 0.225;

    expect(out[0]).toBeCloseTo(r, 6);
    expect(out[PIXELS]).toBeCloseTo(g, 6);
    expect(out[2 * PIXELS]).toBeCloseTo(b, 6);
  });

  it('clamps the box to image bounds without reading out of range', () => {
    const plane = makePlane(SIZE, SIZE, (x, y, c) => (c === 0 ? x : y), 3);
    const out = emotionInput(plane, { x: -50, y: -50, w: SIZE + 100, h: SIZE + 100 });
    expect(out).toHaveLength(3 * PIXELS);
    expect(out.every((v) => Number.isFinite(v))).toBe(true);
  });

  it('does not throw for a degenerate box', () => {
    const plane = makePlane(SIZE, SIZE, (x) => x, 3);
    const out = emotionInput(plane, { x: 0, y: 0, w: 0, h: 0 });
    expect(out).toHaveLength(3 * PIXELS);
    expect(out.every((v) => v === 0)).toBe(true);
  });
});
