/**
 * Per-face eye/occlusion attribute detector for FaceAttribNet.
 *
 * The ONNX graph expects RGB float32 in [0,1] at 128×128. Its own opening nodes apply
 * `(image - 0.5) / 0.50196`, so the preprocessing here only crops, resizes, and scales
 * bytes to [0,1] — no further normalization and no BGR swap.
 *
 * The five outputs are independent sigmoid probabilities, not a softmax:
 *   0 left_eye_open, 1 right_eye_open, 2 eyeglasses, 3 mask, 4 sunglasses.
 */
import * as ort from 'onnxruntime-node';
import { decodePlaneFromFile } from './decode-plane.js';
import { pilResize, type Plane } from './pil-resample.js';

const INPUT_SIZE = 128;
const INPUT_PIXELS = INPUT_SIZE * INPUT_SIZE;

export interface EyeStateScores {
  leftEyeOpen: number;
  rightEyeOpen: number;
  eyeglasses: number;
  mask: number;
  sunglasses: number;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

interface CropBounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function clampedCropBounds(
  rgb: Plane,
  box: { x: number; y: number; w: number; h: number },
): CropBounds | null {
  if (rgb.width <= 0 || rgb.height <= 0) return null;
  if (
    !Number.isFinite(box.x) ||
    !Number.isFinite(box.y) ||
    !Number.isFinite(box.w) ||
    !Number.isFinite(box.h)
  ) {
    return null;
  }
  if (box.w <= 0 || box.h <= 0) return null;

  const x0 = clamp(Math.floor(box.x), 0, rgb.width);
  const y0 = clamp(Math.floor(box.y), 0, rgb.height);
  const x1 = clamp(Math.ceil(box.x + box.w), 0, rgb.width);
  const y1 = clamp(Math.ceil(box.y + box.h), 0, rgb.height);

  if (x1 <= x0 || y1 <= y0) return null;
  return { x0, y0, x1, y1 };
}

function cropPlane(rgb: Plane, bounds: CropBounds): Plane {
  const { x0, y0, x1, y1 } = bounds;
  const width = x1 - x0;
  const height = y1 - y0;
  const { channels } = rgb;
  const data = new Uint8Array(width * height * channels);

  for (let y = 0; y < height; y += 1) {
    const srcStart = ((y0 + y) * rgb.width + x0) * channels;
    const dstStart = y * width * channels;
    data.set(rgb.data.subarray(srcStart, srcStart + width * channels), dstStart);
  }

  return { data, width, height, channels };
}

/**
 * Crop `box` from an RGB plane, clamp it to the image bounds, resize to 128×128, and
 * return CHW float32 RGB in [0,1] (R plane, G plane, B plane).
 */
export function eyeStateInput(
  rgb: Plane,
  box: { x: number; y: number; w: number; h: number },
): Float32Array {
  const out = new Float32Array(3 * INPUT_PIXELS);
  const bounds = clampedCropBounds(rgb, box);
  if (!bounds) return out;

  const cropped = cropPlane(rgb, bounds);
  const img = pilResize(cropped, INPUT_SIZE, INPUT_SIZE, 'bicubic');
  const { data, channels } = img;

  for (let i = 0; i < INPUT_PIXELS; i += 1) {
    const p = i * channels;
    const r = data[p]!;
    const g = channels >= 2 ? data[p + 1]! : r;
    const b = channels >= 3 ? data[p + 2]! : r;

    out[i] = r / 255;
    out[INPUT_PIXELS + i] = g / 255;
    out[2 * INPUT_PIXELS + i] = b / 255;
  }

  return out;
}

/**
 * Decode one preview, run FaceAttribNet on the face box, and map its five probability
 * outputs. `session` is loaded by the caller so it can be reused across photos.
 */
export async function detectEyeState(
  session: ort.InferenceSession,
  imagePath: string | Buffer,
  box: { x: number; y: number; w: number; h: number },
): Promise<EyeStateScores> {
  const plane = await decodePlaneFromFile(imagePath, { colourspace: 'srgb', removeAlpha: true });
  const input = eyeStateInput(plane, box);
  const tensor = new ort.Tensor('float32', input, [1, 3, INPUT_SIZE, INPUT_SIZE]);
  const outputs = await session.run({ image: tensor });

  const output = outputs['probability'] ?? outputs[session.outputNames[0] ?? 'probability'];
  if (!output) {
    throw new Error('FaceAttribNet returned no probability tensor');
  }

  const data = output.data as Float32Array;
  if (data.length < 5) {
    throw new Error(`FaceAttribNet returned ${data.length} values; expected 5`);
  }

  return {
    leftEyeOpen: data[0]!,
    rightEyeOpen: data[1]!,
    eyeglasses: data[2]!,
    mask: data[3]!,
    sunglasses: data[4]!,
  };
}
