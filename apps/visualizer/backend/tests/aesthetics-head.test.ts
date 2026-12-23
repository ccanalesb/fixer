import { describe, expect, it } from 'vitest';
import { l2Normalize768 } from '../src/imaging/aesthetics-head.js';

describe('l2Normalize768', () => {
  it('returns a unit vector', () => {
    const v = new Float32Array([3, 4, 0, 0, 0, 0, 0, 0]);
    // Pad to 768 for the real shape, but the math is checked on the first entries.
    const padded = new Float32Array(768);
    padded[0] = 3;
    padded[1] = 4;
    const out = l2Normalize768(padded);
    expect(out[0]).toBeCloseTo(0.6, 6);
    expect(out[1]).toBeCloseTo(0.8, 6);
    let sum = 0;
    for (let i = 0; i < out.length; i += 1) sum += out[i]! * out[i]!;
    expect(sum).toBeCloseTo(1, 5);
  });

  it('does not divide by zero on a zero vector', () => {
    const out = l2Normalize768(new Float32Array(768));
    expect(out.every((v) => v === 0)).toBe(true);
  });
});
