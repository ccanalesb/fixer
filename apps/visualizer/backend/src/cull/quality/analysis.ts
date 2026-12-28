/**
 * Preview analysis for the Cull module's deterministic quality pass: a 1024 px upright working copy
 * without alpha, focus measures (Laplacian variance, Tenengrad), exposure and colour statistics, a
 * 64-bit difference hash and a 4×4 appearance descriptor.
 *
 * Every measure is plain double-precision arithmetic over the raw 8-bit buffers, so the same preview
 * yields the same numbers on every run.
 */
import sharp from '../../imaging/sharp.js';

/** Bumped when any measure changes; stored analyses from another version are re-made. */
export const ANALYZER_VERSION = 'v1';

/** Focus class: below the blur cut, below the soft cut, or sharp. */
export const SHARPNESS = { BLUR: 1, SOFT: 2, SHARP: 3 } as const;
export type SharpnessScore = 1 | 2 | 3;

const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));

export interface ExposureStats {
  meanLuma: number;
  medianLuma: number;
  stdLuma: number;
  p05: number;
  p95: number;
  /** Share of pixels whose three channels are all at or near the top of the range. */
  highlightClip: number;
  /** Share of pixels whose three channels are all at or near the bottom of the range. */
  shadowClip: number;
  colorfulness: number;
  meanSaturation: number;
  meanR: number;
  meanG: number;
  meanB: number;
}

export interface QualityAnalysis extends ExposureStats {
  laplacian: number;
  tenengrad: number;
  /** Log-scaled 0..100 focus score, calibrated on 1024 px working copies. */
  sharpness: number;
  dhash: string;
  descriptor: number[];
  workingWidth: number;
  workingHeight: number;
}

interface RawPlane {
  data: Buffer;
  info: { width: number; height: number; channels?: number };
}

/** Resize to a working copy bounded by `maxSide` (default 1024) and return the grey and RGB raw buffers. */
async function workingBuffers(
  path: string,
  maxSide = 1024,
): Promise<{ gray: RawPlane; rgb: RawPlane; exif: Buffer | undefined }> {
  const base = sharp(path, { failOn: 'none' })
    .rotate()
    .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true });
  const [gray, rgb, meta] = await Promise.all([
    base.clone().removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true }),
    base.clone().removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true }),
    sharp(path, { failOn: 'none' }).metadata(),
  ]);
  return { gray, rgb, exif: meta.exif };
}

/**
 * Laplacian variance on the greyscale working copy: one pass over the interior pixels,
 * `v = left + right + up + down − 4·centre`.
 */
export function laplacianVariance(gray: Uint8Array, width: number, height: number): number {
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const i = row + x;
      const v = gray[i - 1]! + gray[i + 1]! + gray[i - width]! + gray[i + width]! - 4 * gray[i]!;
      sum += v;
      sumSq += v * v;
      n++;
    }
  }
  if (!n) return 0;
  const mean = sum / n;
  return Math.max(0, sumSq / n - mean * mean);
}

/** Sobel gradient energy on the greyscale working copy: a second, noise-robust focus measure. */
export function tenengrad(gray: Uint8Array, width: number, height: number): number {
  let sum = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const gx =
        -gray[i - width - 1]! -
        2 * gray[i - 1]! -
        gray[i + width - 1]! +
        gray[i - width + 1]! +
        2 * gray[i + 1]! +
        gray[i + width + 1]!;
      const gy =
        -gray[i - width - 1]! -
        2 * gray[i - width]! -
        gray[i - width + 1]! +
        gray[i + width - 1]! +
        2 * gray[i + width]! +
        gray[i + width + 1]!;
      sum += gx * gx + gy * gy;
      n++;
    }
  }
  return n ? sum / n : 0;
}

/** Exposure histogram statistics on the RGB working copy (Rec.709 luma). */
export function exposureStats(rgb: Uint8Array, width: number, height: number): ExposureStats {
  const hist = new Float64Array(256);
  let sum = 0;
  let sumSq = 0;
  let highlightClip = 0;
  let shadowClip = 0;
  let satSum = 0;
  let rg = 0;
  let yb = 0;
  let rgSq = 0;
  let ybSq = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  const n = width * height;
  for (let i = 0; i < rgb.length; i += 3) {
    const r = rgb[i]!;
    const g = rgb[i + 1]!;
    const b = rgb[i + 2]!;
    sumR += r;
    sumG += g;
    sumB += b;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    hist[Math.min(255, Math.max(0, Math.round(luma)))]!++;
    sum += luma;
    sumSq += luma * luma;
    if (r >= 250 && g >= 250 && b >= 250) highlightClip++;
    if (r <= 5 && g <= 5 && b <= 5) shadowClip++;
    const rgg = r - g;
    const ybb = 0.5 * (r + g) - b;
    rg += rgg;
    yb += ybb;
    rgSq += rgg * rgg;
    ybSq += ybb * ybb;
    satSum += Math.max(r, g, b) - Math.min(r, g, b);
  }
  const mean = sum / n;
  const variance = Math.max(0, sumSq / n - mean * mean);
  const std = Math.sqrt(variance);
  const colorfulness =
    Math.sqrt(Math.max(0, rgSq / n - (rg / n) ** 2) + Math.max(0, ybSq / n - (yb / n) ** 2)) +
    0.3 * Math.sqrt(Math.max(0, (rg / n) ** 2 + (yb / n) ** 2));
  const pct = (p: number): number => {
    const target = n * p;
    let acc = 0;
    for (let i = 0; i < 256; i++) {
      acc += hist[i]!;
      if (acc >= target) return i;
    }
    return 255;
  };
  return {
    meanLuma: mean,
    medianLuma: pct(0.5),
    stdLuma: std,
    p05: pct(0.05),
    p95: pct(0.95),
    highlightClip: highlightClip / n,
    shadowClip: shadowClip / n,
    colorfulness,
    meanSaturation: satSum / n / 255,
    meanR: Math.round((sumR / n) * 100) / 100,
    meanG: Math.round((sumG / n) * 100) / 100,
    meanB: Math.round((sumB / n) * 100) / 100,
  };
}

/**
 * 64-bit difference hash from the greyscale buffer: a 9×8 box-sampled grid, one bit per horizontal
 * neighbour pair (left cell brighter than right).
 */
export function differenceHash(gray: Uint8Array, width: number, height: number): string {
  const gw = 9;
  const gh = 8;
  const cells = new Float64Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const x0 = Math.floor((x * width) / gw);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / gw));
      const y0 = Math.floor((y * height) / gh);
      const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / gh));
      let s = 0;
      let c = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          s += gray[yy * width + xx]!;
          c++;
        }
      }
      cells[y * gw + x] = s / c;
    }
  }
  let bits = 0n;
  let idx = 0;
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw - 1; x++) {
      if (cells[y * gw + x]! > cells[y * gw + x + 1]!) bits |= 1n << BigInt(idx);
      idx++;
    }
  }
  return bits.toString(16).padStart(16, '0');
}

/** Normalized 4×4 RGB grid: a compact appearance descriptor for duplicate similarity. */
export function appearanceDescriptor(rgb: Uint8Array, width: number, height: number): number[] {
  const gw = 4;
  const gh = 4;
  const out = new Float32Array(gw * gh * 3);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const x0 = Math.floor((x * width) / gw);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / gw));
      const y0 = Math.floor((y * height) / gh);
      const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / gh));
      let r = 0;
      let g = 0;
      let b = 0;
      let c = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * width + xx) * 3;
          r += rgb[i]!;
          g += rgb[i + 1]!;
          b += rgb[i + 2]!;
          c++;
        }
      }
      const o = (y * gw + x) * 3;
      out[o] = r / c / 255;
      out[o + 1] = g / c / 255;
      out[o + 2] = b / c / 255;
    }
  }
  return Array.from(out, (v) => Math.round(v * 10000) / 10000);
}

/**
 * The capture time (EXIF `DateTimeOriginal`, `YYYY:MM:DD HH:MM:SS`) from a JPEG's EXIF block, or
 * `null` when the file has none. A minimal TIFF-IFD reader: IFD0 followed by the Exif sub-IFD.
 */
export function exifDateTimeOriginal(exif: Buffer | undefined): string | null {
  if (!exif || exif.length < 14) return null;
  const littleStart = exif.indexOf(Buffer.from('II*\0', 'latin1'));
  const bigStart = exif.indexOf(Buffer.from('MM\0*', 'latin1'));
  const start = littleStart >= 0 ? littleStart : bigStart;
  if (start < 0) return null;
  const little = littleStart >= 0;
  const ifdOffset = little ? exif.readUInt32LE(start + 4) : exif.readUInt32BE(start + 4);
  let found: string | null = null;

  const readString = (entryOffset: number): string | null => {
    const type = little ? exif.readUInt16LE(entryOffset + 2) : exif.readUInt16BE(entryOffset + 2);
    const count = little ? exif.readUInt32LE(entryOffset + 4) : exif.readUInt32BE(entryOffset + 4);
    if (type !== 2) return null;
    const size = count;
    const valueOffset = entryOffset + 8;
    let dataAt = valueOffset;
    if (size > 4) {
      const ptr = little ? exif.readUInt32LE(valueOffset) : exif.readUInt32BE(valueOffset);
      dataAt = start + ptr;
    }
    if (dataAt < 0 || dataAt + size > exif.length) return null;
    return exif.toString('latin1', dataAt, dataAt + size).replace(/\0+$/, '').trim();
  };

  const parseIfd = (ifdAt: number): void => {
    const base = start + ifdAt;
    if (base + 2 > exif.length) return;
    const count = little ? exif.readUInt16LE(base) : exif.readUInt16BE(base);
    let exifPointer: number | null = null;
    for (let i = 0; i < count; i++) {
      const entryOffset = base + 2 + i * 12;
      if (entryOffset + 12 > exif.length) break;
      const tag = little ? exif.readUInt16LE(entryOffset) : exif.readUInt16BE(entryOffset);
      if (tag === 0x8769) {
        const ptr = little ? exif.readUInt32LE(entryOffset + 8) : exif.readUInt32BE(entryOffset + 8);
        exifPointer = ptr;
        continue;
      }
      if (tag === 0x9003 && found === null) {
        const value = readString(entryOffset);
        if (value) found = value;
      }
    }
    if (exifPointer !== null && exifPointer > 0 && start + exifPointer < exif.length) parseIfd(exifPointer);
  };

  parseIfd(ifdOffset);
  return found;
}

const round2 = (v: number): number => Math.round(v * 100) / 100;

/** Analyze one image file end to end: working copy, measures, hash, descriptor, capture time. */
export async function analyzeImageFile(
  path: string,
): Promise<{ analysis: QualityAnalysis; dateTimeOriginal: string | null }> {
  const { gray, rgb, exif } = await workingBuffers(path, 1024);
  const lap = laplacianVariance(gray.data, gray.info.width, gray.info.height);
  const ten = tenengrad(gray.data, gray.info.width, gray.info.height);
  const stats = exposureStats(rgb.data, rgb.info.width, rgb.info.height);
  return {
    analysis: {
      laplacian: round2(lap),
      tenengrad: round2(ten),
      sharpness: Math.round(clamp((Math.log1p(lap) - Math.log1p(1.5)) / (Math.log1p(600) - Math.log1p(1.5))) * 10000) / 100,
      ...stats,
      dhash: differenceHash(gray.data, gray.info.width, gray.info.height),
      descriptor: appearanceDescriptor(rgb.data, rgb.info.width, rgb.info.height),
      workingWidth: gray.info.width,
      workingHeight: gray.info.height,
    },
    dateTimeOriginal: exifDateTimeOriginal(exif),
  };
}

/** 0..100 exposure quality: a mid-tone median scores best, clipping and flat contrast cost. */
export function scoreExposure(a: ExposureStats): number {
  const medianPenalty = Math.abs(a.medianLuma - 120) / 120;
  const clipPenalty = Math.min(1, a.highlightClip * 12 + a.shadowClip * 12);
  const contrastScore = clamp(a.stdLuma / 60, 0, 1);
  return Math.round(clamp(1 - 0.62 * medianPenalty - 0.55 * clipPenalty + 0.22 * contrastScore) * 1000) / 10;
}
