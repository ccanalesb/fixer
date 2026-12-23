import { describe, expect, it } from 'vitest';
import { eyeStateInput } from '../src/imaging/eye-state-detector.js';
import type { Plane } from '../src/imaging/pil-resample.js';

const SIZE = 128;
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
      for (let c = 0; c < channels; c += 1) {
        data[base + c] = fill(x, y, c);
      }
    }
  }
  return { data, width, height, channels };
}

describe('eyeStateInput', () => {
  it('crops a known region to 128x128 and writes values into CHW slots', () => {
    const plane = makePlane(
      200,
      200,
      (x, y, c) => (c === 0 ? x : c === 1 ? y : (x + y) & 255),
      3,
    );
    const box = { x: 17, y: 31, w: SIZE, h: SIZE };
    const out = eyeStateInput(plane, box);

    expect(out).toHaveLength(3 * PIXELS);

    const check = (col: number, row: number): void => {
      const i = row * SIZE + col;
      const srcX = 17 + col;
      const srcY = 31 + row;
      expect(out[i]).toBeCloseTo(srcX / 255, 6);
      expect(out[PIXELS + i]).toBeCloseTo(srcY / 255, 6);
      expect(out[2 * PIXELS + i]).toBeCloseTo(((srcX + srcY) & 255) / 255, 6);
    };

    check(0, 0);
    check(SIZE - 1, 0);
    check(0, SIZE - 1);
    check(SIZE - 1, SIZE - 1);
    check(42, 77);
  });

  it('clamps the box to the image bounds without out-of-range reads', () => {
    const plane = makePlane(
      SIZE,
      SIZE,
      (x, y, c) => (c === 0 ? x : c === 1 ? y : 255 - x),
      3,
    );

    const out = eyeStateInput(plane, { x: -40, y: -40, w: SIZE + 80, h: SIZE + 80 });
    expect(out).toHaveLength(3 * PIXELS);
    expect(out.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)).toBe(true);

    const sample = 5 * SIZE + 7;
    expect(out[sample]).toBeCloseTo(7 / 255, 6);
    expect(out[PIXELS + sample]).toBeCloseTo(5 / 255, 6);
    expect(out[2 * PIXELS + sample]).toBeCloseTo((255 - 7) / 255, 6);

    const last = PIXELS - 1;
    expect(out[last]).toBeCloseTo(127 / 255, 6);
    expect(out[PIXELS + last]).toBeCloseTo(127 / 255, 6);
    expect(out[2 * PIXELS + last]).toBeCloseTo((255 - 127) / 255, 6);

    const rightOverhanging = eyeStateInput(plane, { x: 0, y: 0, w: SIZE + 50, h: SIZE + 50 });
    expect(rightOverhanging[last]).toBeCloseTo(127 / 255, 6);
  });

  it('scales RGB bytes to [0,1] in R, G, B plane order', () => {
    const red = makePlane(SIZE, SIZE, (_x, _y, c) => (c === 0 ? 255 : 0), 3);
    const redOut = eyeStateInput(red, { x: 0, y: 0, w: SIZE, h: SIZE });

    expect(redOut.subarray(0, PIXELS).every((v) => v === 1)).toBe(true);
    expect(redOut.subarray(PIXELS, 2 * PIXELS).every((v) => v === 0)).toBe(true);
    expect(redOut.subarray(2 * PIXELS).every((v) => v === 0)).toBe(true);

    const green = makePlane(SIZE, SIZE, (_x, _y, c) => (c === 1 ? 255 : 0), 3);
    const greenOut = eyeStateInput(green, { x: 0, y: 0, w: SIZE, h: SIZE });

    expect(greenOut.subarray(0, PIXELS).every((v) => v === 0)).toBe(true);
    expect(greenOut.subarray(PIXELS, 2 * PIXELS).every((v) => v === 1)).toBe(true);
    expect(greenOut.subarray(2 * PIXELS).every((v) => v === 0)).toBe(true);
  });

  it('does not throw for degenerate or empty boxes', () => {
    const plane = makePlane(SIZE, SIZE, (x) => x, 3);

    const boxes = [
      { x: 10, y: 10, w: 0, h: 10 },
      { x: 10, y: 10, w: 10, h: 0 },
      { x: 500, y: 500, w: 10, h: 10 },
      { x: -20, y: -20, w: 10, h: 10 },
      { x: 50, y: 50, w: -10, h: -10 },
    ];

    for (const box of boxes) {
      let out!: Float32Array;
      expect(() => {
        out = eyeStateInput(plane, box);
      }).not.toThrow();
      expect(out).toHaveLength(3 * PIXELS);
      expect(out.every((v) => v === 0)).toBe(true);
    }
  });
});
