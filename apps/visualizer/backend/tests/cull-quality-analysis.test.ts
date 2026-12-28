/**
 * Quality pass analysis: the focus, exposure, hash and descriptor measures over raw buffers, the
 * capture-time reader, and the exposure score.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import {
  appearanceDescriptor,
  differenceHash,
  exifDateTimeOriginal,
  exposureStats,
  laplacianVariance,
  scoreExposure,
  tenengrad,
} from '../src/cull/quality/analysis.js';

/** A flat grey buffer: zero gradient everywhere. */
function flat(side: number, value = 128): Uint8Array {
  return new Uint8Array(side * side).fill(value);
}

/** A two-pixel checkerboard: maximum local contrast. */
function checker(side: number): Uint8Array {
  const out = new Uint8Array(side * side);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) out[y * side + x] = (x + y) % 2 ? 255 : 0;
  return out;
}

/** A small valid TIFF block with IFD0 pointing at an Exif sub-IFD that holds DateTimeOriginal. */
function tiffWithDateTimeOriginal(date: string, little = true): Buffer {
  const u16 = (v: number): Buffer => {
    const b = Buffer.alloc(2);
    if (little) b.writeUInt16LE(v);
    else b.writeUInt16BE(v);
    return b;
  };
  const u32 = (v: number): Buffer => {
    const b = Buffer.alloc(4);
    if (little) b.writeUInt32LE(v);
    else b.writeUInt32BE(v);
    return b;
  };
  const header = Buffer.concat([Buffer.from(little ? 'II*\0' : 'MM\0*', 'latin1'), u32(8)]);
  // IFD0 at offset 8: one entry, ExifIFD pointer (0x8769, LONG, count 1), pointing at offset 26.
  const ifd0 = Buffer.concat([u16(1), u16(0x8769), u16(4), u32(1), u32(26), u32(0)]);
  // Exif IFD at offset 26: one entry, DateTimeOriginal (0x9003, ASCII, count 20), value at offset 44.
  const exifIfd = Buffer.concat([u16(1), u16(0x9003), u16(2), u32(20), u32(44), u32(0)]);
  const value = Buffer.from(`${date}\0`, 'latin1');
  const pad = Buffer.alloc(20 - value.length);
  return Buffer.concat([header, ifd0, exifIfd, value, pad]);
}

describe('laplacianVariance', () => {
  it('is zero on a flat frame and grows with local contrast', () => {
    expect(laplacianVariance(flat(8), 8, 8)).toBe(0);
    const sharp = laplacianVariance(checker(8), 8, 8);
    const soft = laplacianVariance(Uint8Array.from(checker(8), (v, i) => Math.round((v + (i % 8 ? 128 : 0)) / 2)), 8, 8);
    expect(sharp).toBeGreaterThan(soft);
    expect(soft).toBeGreaterThan(0);
  });

  it('returns zero for a frame with no interior pixels', () => {
    expect(laplacianVariance(flat(2), 2, 2)).toBe(0);
  });
});

describe('tenengrad', () => {
  it('is zero on a flat frame and positive on a step edge', () => {
    const edge = new Uint8Array(8 * 8);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) edge[y * 8 + x] = x < 4 ? 0 : 255;
    expect(tenengrad(flat(8), 8, 8)).toBe(0);
    expect(tenengrad(edge, 8, 8)).toBeGreaterThan(0);
  });
});

describe('exposureStats', () => {
  const rgb = (side: number, r: number, g: number, b: number): Uint8Array => {
    const out = new Uint8Array(side * side * 3);
    for (let i = 0; i < side * side; i++) {
      out[i * 3] = r;
      out[i * 3 + 1] = g;
      out[i * 3 + 2] = b;
    }
    return out;
  };

  it('counts fully clipped white as highlight clip and near-black as shadow clip', () => {
    const white = exposureStats(rgb(4, 255, 255, 255), 4, 4);
    expect(white.highlightClip).toBe(1);
    expect(white.shadowClip).toBe(0);
    expect(white.medianLuma).toBe(255);
    const black = exposureStats(rgb(4, 0, 0, 0), 4, 4);
    expect(black.shadowClip).toBe(1);
    expect(black.highlightClip).toBe(0);
  });

  it('reports no colourfulness for grey and some for a saturated frame', () => {
    expect(exposureStats(rgb(4, 120, 120, 120), 4, 4).colorfulness).toBe(0);
    expect(exposureStats(rgb(4, 200, 60, 40), 4, 4).colorfulness).toBeGreaterThan(0);
  });

  it('puts a mid-grey frame at median 120 and a wide spread over two tones', () => {
    const mid = exposureStats(rgb(4, 120, 120, 120), 4, 4);
    expect(mid.meanLuma).toBeCloseTo(120, 5);
    expect(mid.stdLuma).toBeCloseTo(0, 5);
    const split = new Uint8Array(4 * 4 * 3);
    for (let i = 0; i < 8; i++) split.fill(60, i * 3, i * 3 + 3);
    for (let i = 8; i < 16; i++) split.fill(180, i * 3, i * 3 + 3);
    const two = exposureStats(split, 4, 4);
    expect(two.meanLuma).toBeCloseTo(120, 5);
    expect(two.stdLuma).toBeCloseTo(60, 5);
  });
});

describe('differenceHash', () => {
  it('is a 16-hex-digit hash that is stable and equal for identical frames', () => {
    const a = differenceHash(checker(16), 16, 16);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(differenceHash(checker(16), 16, 16)).toBe(a);
  });

  it('gives different hashes to a left-bright and a right-bright frame', () => {
    const leftBright = new Uint8Array(18 * 16);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 18; x++) leftBright[y * 18 + x] = x < 9 ? 255 : 0;
    const rightBright = new Uint8Array(18 * 16);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 18; x++) rightBright[y * 18 + x] = x < 9 ? 0 : 255;
    expect(differenceHash(leftBright, 18, 16)).not.toBe(differenceHash(rightBright, 18, 16));
  });
});

describe('appearanceDescriptor', () => {
  it('is 48 normalized cell means with identical corners on a flat frame', () => {
    const flatRgb = new Uint8Array(8 * 8 * 3).fill(51);
    const d = appearanceDescriptor(flatRgb, 8, 8);
    expect(d).toHaveLength(48);
    expect(new Set(d)).toEqual(new Set([0.2]));
  });
});

describe('exifDateTimeOriginal', () => {
  it('reads DateTimeOriginal from a little-endian Exif block', () => {
    expect(exifDateTimeOriginal(tiffWithDateTimeOriginal('2024:05:06 07:08:09', true))).toBe('2024:05:06 07:08:09');
  });

  it('reads DateTimeOriginal from a big-endian Exif block', () => {
    expect(exifDateTimeOriginal(tiffWithDateTimeOriginal('2024:05:06 07:08:09', false))).toBe('2024:05:06 07:08:09');
  });

  it('returns null without Exif or without the tag', () => {
    expect(exifDateTimeOriginal(undefined)).toBeNull();
    expect(exifDateTimeOriginal(Buffer.from('not a tiff'))).toBeNull();
    const noTag = Buffer.concat([Buffer.from('II*\0', 'latin1'), Buffer.from([8, 0, 0, 0, 0, 0])]);
    expect(exifDateTimeOriginal(noTag)).toBeNull();
  });
});

describe('scoreExposure', () => {
  const stats = {
    medianLuma: 120,
    highlightClip: 0,
    shadowClip: 0,
    stdLuma: 0,
  } as Parameters<typeof scoreExposure>[0];

  it('gives a mid-tone flat frame 100 and penalizes a dark or clipped one', () => {
    expect(scoreExposure(stats)).toBe(100);
    expect(scoreExposure({ ...stats, medianLuma: 40 })).toBeLessThan(100);
    expect(scoreExposure({ ...stats, highlightClip: 0.1 })).toBeLessThan(100);
  });

  it('rewards contrast up to a cap', () => {
    const dark = { ...stats, medianLuma: 40 };
    expect(scoreExposure({ ...dark, stdLuma: 60 })).toBeGreaterThan(scoreExposure({ ...dark, stdLuma: 0 }));
    expect(scoreExposure({ ...dark, stdLuma: 200 })).toBe(scoreExposure({ ...dark, stdLuma: 60 }));
  });
});

describe('analyzeImageFile', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'lt-quality-analysis-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('gives a sharp checkerboard a higher sharpness than a flat frame and reports its working size', async () => {
    const { analyzeImageFile } = await import('../src/cull/quality/analysis.js');
    const flatPath = join(dir, 'flat.png');
    await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 128, g: 128, b: 128 } } })
      .png()
      .toFile(flatPath);
    const checkerRaw = Buffer.alloc(64 * 64 * 3);
    for (let i = 0; i < 64 * 64; i++) {
      const v = ((i % 64) + Math.floor(i / 64)) % 2 ? 255 : 0;
      checkerRaw[i * 3] = v;
      checkerRaw[i * 3 + 1] = v;
      checkerRaw[i * 3 + 2] = v;
    }
    const checkerPath = join(dir, 'checker.png');
    await sharp(checkerRaw, { raw: { width: 64, height: 64, channels: 3 } }).png().toFile(checkerPath);

    const flatResult = await analyzeImageFile(flatPath);
    const checkerResult = await analyzeImageFile(checkerPath);
    expect(flatResult.analysis.laplacian).toBe(0);
    expect(checkerResult.analysis.laplacian).toBeGreaterThan(flatResult.analysis.laplacian);
    expect(checkerResult.analysis.sharpness).toBeGreaterThan(flatResult.analysis.sharpness);
    expect(flatResult.analysis.workingWidth).toBe(64);
    expect(flatResult.analysis.workingHeight).toBe(64);
    expect(flatResult.dateTimeOriginal).toBeNull();
  });
});
