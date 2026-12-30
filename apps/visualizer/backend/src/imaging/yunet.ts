/**
 * YuNet face-detector decode (OpenCV Zoo `face_detection_yunet`). Pure: takes the twelve raw output
 * tensors already produced by the ONNX runtime and returns decoded faces, so the math is tested without
 * a model in the loop.
 *
 * The model runs at a fixed 640×640 input and predicts per-stride grids over the three strides
 * {8, 16, 32}. Each grid cell yields a classification score, an objectness score, a box regression and
 * five keypoints; the decode and NMS here match OpenCV's `FaceDetectorYN::postProcess`.
 */

export const YUNET_STRIDES = [8, 16, 32] as const;
export type YuNetStride = (typeof YUNET_STRIDES)[number];

export const YUNET_INPUT_SIZE = 640;

export interface YuNetFace {
  box: { x: number; y: number; w: number; h: number };
  /** Right eye, left eye, nose tip, right mouth corner, left mouth corner. */
  landmarks: { x: number; y: number }[];
  score: number;
}

/** The twelve raw output tensors, keyed by the model's output names. */
export type YuNetOutputs = Record<string, Float32Array>;

export interface YuNetDecodeOptions {
  scoreThreshold?: number;
  nmsThreshold?: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function strideTensorName(kind: string, stride: number): string {
  return `${kind}_${stride}`;
}

/** IoU of two axis-aligned boxes in `[x1, y1, x2, y2]` form; zero-area boxes contribute zero. */
function iou(a: number[], b: number[]): number {
  const x1 = Math.max(a[0]!, b[0]!);
  const y1 = Math.max(a[1]!, b[1]!);
  const x2 = Math.min(a[2]!, b[2]!);
  const y2 = Math.min(a[3]!, b[3]!);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const areaA = Math.max(0, a[2]! - a[0]!) * Math.max(0, a[3]! - a[1]!);
  const areaB = Math.max(0, b[2]! - b[0]!) * Math.max(0, b[3]! - b[1]!);
  const union = areaA + areaB - inter;
  return union <= 0 ? 0 : inter / union;
}

/** Greedy NMS: keep a face unless it overlaps an already-kept, higher-scored face at or above `thr`. */
export function nmsYuNet(faces: YuNetFace[], thr: number): YuNetFace[] {
  const sorted = [...faces].sort((a, b) => b.score - a.score);
  const kept: YuNetFace[] = [];
  for (const f of sorted) {
    const box = [f.box.x, f.box.y, f.box.x + f.box.w, f.box.y + f.box.h];
    if (kept.some((k) => iou(box, [k.box.x, k.box.y, k.box.x + k.box.w, k.box.y + k.box.h]) >= thr)) {
      continue;
    }
    kept.push(f);
  }
  return kept;
}

/**
 * Decode YuNet's raw outputs into faces. Each stride contributes `rows = cols = 640 / stride` cells;
 * the cell's score is `sqrt(cls · obj)`, its centre is the cell plus the box offset times the stride,
 * its size is the exp'd box regression times the stride, and its landmarks are the keypoint offsets
 * plus the cell, times the stride.
 */
export function decodeYuNet(outputs: YuNetOutputs, opts: YuNetDecodeOptions = {}): YuNetFace[] {
  const scoreThreshold = opts.scoreThreshold ?? 0.6;
  const nmsThreshold = opts.nmsThreshold ?? 0.3;
  const faces: YuNetFace[] = [];

  for (const stride of YUNET_STRIDES) {
    const cols = YUNET_INPUT_SIZE / stride;
    const rows = YUNET_INPUT_SIZE / stride;
    const cls = outputs[strideTensorName('cls', stride)];
    const obj = outputs[strideTensorName('obj', stride)];
    const bbox = outputs[strideTensorName('bbox', stride)];
    const kps = outputs[strideTensorName('kps', stride)];
    if (!cls || !obj || !bbox || !kps) continue;

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const idx = r * cols + c;
        const clsScore = clamp(cls[idx]!, 0, 1);
        const objScore = clamp(obj[idx]!, 0, 1);
        const score = Math.sqrt(clsScore * objScore);
        if (score < scoreThreshold) continue;

        const cx = (c + bbox[idx * 4 + 0]!) * stride;
        const cy = (r + bbox[idx * 4 + 1]!) * stride;
        const w = Math.exp(bbox[idx * 4 + 2]!) * stride;
        const h = Math.exp(bbox[idx * 4 + 3]!) * stride;
        const x = cx - w / 2;
        const y = cy - h / 2;

        const landmarks: { x: number; y: number }[] = [];
        for (let n = 0; n < 5; n += 1) {
          landmarks.push({
            x: (kps[idx * 10 + 2 * n]! + c) * stride,
            y: (kps[idx * 10 + 2 * n + 1]! + r) * stride,
          });
        }

        faces.push({ box: { x, y, w, h }, landmarks, score });
      }
    }
  }

  return nmsYuNet(faces, nmsThreshold);
}
