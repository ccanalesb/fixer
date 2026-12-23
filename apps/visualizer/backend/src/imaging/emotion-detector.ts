/**
 * Per-face emotion detector for EmotiEffLib's `enet_b0_8` (8-class facial expression).
 *
 * Normalization is NOT folded into the ONNX graph, so the caller must preprocess exactly as
 * EmotiEffLib does: RGB bytes /255 → [0,1], then `(x − mean) / std` with ImageNet mean
 * `[0.485, 0.456, 0.406]` and std `[0.229, 0.224, 0.225]`, resized to 224×224, in CHW float32.
 * The output is 8 raw logits; softmax turns them into a probability distribution over the eight
 * expression classes. No BGR swap — the model is trained on RGB.
 */
import * as ort from 'onnxruntime-node';
import { decodePlaneFromFile } from './decode-plane.js';
import { pilResize, type Plane } from './pil-resample.js';

const INPUT_SIZE = 224;
const INPUT_PIXELS = INPUT_SIZE * INPUT_SIZE;

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

/** The eight expression classes in the model's output order. */
export const EMOTION_CLASSES = [
  'anger',
  'contempt',
  'disgust',
  'fear',
  'happiness',
  'neutral',
  'sadness',
  'surprise',
] as const;

/** The eight softmax probabilities, in `EMOTION_CLASSES` order. */
export interface EmotionScores {
  anger: number;
  contempt: number;
  disgust: number;
  fear: number;
  happiness: number;
  neutral: number;
  sadness: number;
  surprise: number;
}

/** The dominant expression and its probability. */
export interface EmotionReadout extends EmotionScores {
  dominant: (typeof EMOTION_CLASSES)[number];
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function clampedBounds(
  rgb: Plane,
  box: { x: number; y: number; w: number; h: number },
): { x0: number; y0: number; x1: number; y1: number } | null {
  if (rgb.width <= 0 || rgb.height <= 0) return null;
  if (!Number.isFinite(box.x) || !Number.isFinite(box.y) || !Number.isFinite(box.w) || !Number.isFinite(box.h)) {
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

/** Crop `box` from an RGB plane, resize to 224×224, normalize, and return CHW float32. */
export function emotionInput(rgb: Plane, box: { x: number; y: number; w: number; h: number }): Float32Array {
  const out = new Float32Array(3 * INPUT_PIXELS);
  const bounds = clampedBounds(rgb, box);
  if (!bounds) return out;

  const { x0, y0, x1, y1 } = bounds;
  const width = x1 - x0;
  const height = y1 - y0;
  const { channels } = rgb;
  const cropped = new Uint8Array(width * height * channels);
  for (let y = 0; y < height; y += 1) {
    const srcStart = ((y0 + y) * rgb.width + x0) * channels;
    cropped.set(rgb.data.subarray(srcStart, srcStart + width * channels), y * width * channels);
  }
  const img = pilResize({ data: cropped, width, height, channels }, INPUT_SIZE, INPUT_SIZE, 'bicubic');

  for (let i = 0; i < INPUT_PIXELS; i += 1) {
    const p = i * img.channels;
    const r = img.data[p]!;
    const g = img.channels >= 2 ? img.data[p + 1]! : r;
    const b = img.channels >= 3 ? img.data[p + 2]! : r;
    out[i] = (r / 255 - MEAN[0]!) / STD[0]!;
    out[INPUT_PIXELS + i] = (g / 255 - MEAN[1]!) / STD[1]!;
    out[2 * INPUT_PIXELS + i] = (b / 255 - MEAN[2]!) / STD[2]!;
  }
  return out;
}

function softmax(logits: number[]): number[] {
  const max = Math.max(...logits);
  const exp = logits.map((l) => Math.exp(l - max));
  const sum = exp.reduce((s, e) => s + e, 0);
  return exp.map((e) => e / sum);
}

/** Decode one preview, run `enet_b0_8` on the face box, and return the eight emotion probabilities. */
export async function detectEmotion(
  session: ort.InferenceSession,
  imagePath: string | Buffer,
  box: { x: number; y: number; w: number; h: number },
): Promise<EmotionReadout> {
  const plane = await decodePlaneFromFile(imagePath, { colourspace: 'srgb', removeAlpha: true });
  const input = emotionInput(plane, box);
  const tensor = new ort.Tensor('float32', input, [1, 3, INPUT_SIZE, INPUT_SIZE]);
  const outputs = await session.run({ input: tensor });
  const output = outputs['output'] ?? outputs[session.outputNames[0] ?? 'output'];
  if (!output) throw new Error('emotion model returned no output tensor');
  const logits = Array.from(output.data as Float32Array);
  const probs = softmax(logits);
  let dominantIdx = 0;
  for (let i = 1; i < probs.length; i += 1) if (probs[i]! > probs[dominantIdx]!) dominantIdx = i;
  return {
    anger: probs[0]!,
    contempt: probs[1]!,
    disgust: probs[2]!,
    fear: probs[3]!,
    happiness: probs[4]!,
    neutral: probs[5]!,
    sadness: probs[6]!,
    surprise: probs[7]!,
    dominant: EMOTION_CLASSES[dominantIdx]!,
  };
}
