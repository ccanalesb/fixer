/**
 * The faces+pose signal's detector: decode a preview, run YuNet, and reduce its faces to a per-photo
 * `{face_count, max_abs_yaw}` readout. The ONNX session is passed in (loaded by the job once), so the
 * preprocessing and reduction stay pure and testable without a model.
 *
 * YuNet is trained on BGR 0–255 at a fixed 640×640 input; the decoded plane is RGB, so the
 * preprocessing resizes to 640×640 and swaps R↔B.
 */
import * as ort from 'onnxruntime-node';
import { decodePlaneFromFile } from './decode-plane.js';
import { pilResize, type Plane } from './pil-resample.js';
import { decodeYuNet, YUNET_INPUT_SIZE } from './yunet.js';
import { faceYaw } from './face-pose.js';

export interface FacesPoseReadout {
  faceCount: number;
  /** The largest absolute yaw (degrees) across detected faces, or null when no face was judged. */
  maxAbsYaw: number | null;
  /** The largest face's box in image pixels, or null when no face was detected. Eye state crops this. */
  dominantBox: { x: number; y: number; w: number; h: number } | null;
}

/** Resize an RGB plane to the fixed YuNet input and return it as BGR float32, 0–255. */
export function yuNetInput(rgb: Plane): Float32Array {
  const size = YUNET_INPUT_SIZE;
  const img = rgb.width === size && rgb.height === size ? rgb : pilResize(rgb, size, size, 'bicubic');
  const n = size * size;
  const out = new Float32Array(3 * n);
  const { data, channels } = img;
  for (let i = 0; i < n; i += 1) {
    const r = data[i * channels]!;
    const g = channels >= 2 ? data[i * channels + 1]! : r;
    const b = channels >= 3 ? data[i * channels + 2]! : r;
    // BGR order, values 0..255.
    out[i] = b;
    out[n + i] = g;
    out[2 * n + i] = r;
  }
  return out;
}

/**
 * Run YuNet over one preview and reduce the faces. `session` is the loaded YuNet session; the caller
 * owns its lifecycle so a batch job reuses it across photos.
 */
export async function detectFacesPose(
  session: ort.InferenceSession,
  imagePath: string | Buffer,
  opts: { scoreThreshold?: number; nmsThreshold?: number } = {},
): Promise<FacesPoseReadout> {
  const plane = await decodePlaneFromFile(imagePath, { colourspace: 'srgb', removeAlpha: true });
  const input = yuNetInput(plane);
  const tensor = new ort.Tensor('float32', input, [1, 3, YUNET_INPUT_SIZE, YUNET_INPUT_SIZE]);
  const out = await session.run({ input: tensor });

  const outputs: Record<string, Float32Array> = {};
  for (const name of session.outputNames) {
    const t = out[name];
    if (t) outputs[name] = t.data as Float32Array;
  }

  // YuNet boxes are in 640×640 input coordinates; scale back to the source plane's pixels.
  const scaleX = plane.width / YUNET_INPUT_SIZE;
  const scaleY = plane.height / YUNET_INPUT_SIZE;

  const faces = decodeYuNet(outputs, opts);
  let maxAbsYaw: number | null = null;
  let dominant: { x: number; y: number; w: number; h: number } | null = null;
  let dominantArea = 0;
  for (const face of faces) {
    const yaw = faceYaw(face.landmarks);
    if (yaw !== null) {
      const a = Math.abs(yaw);
      if (maxAbsYaw === null || a > maxAbsYaw) maxAbsYaw = a;
    }
    const area = face.box.w * face.box.h;
    if (area > dominantArea) {
      dominantArea = area;
      dominant = {
        x: face.box.x * scaleX,
        y: face.box.y * scaleY,
        w: face.box.w * scaleX,
        h: face.box.h * scaleY,
      };
    }
  }
  return { faceCount: faces.length, maxAbsYaw, dominantBox: dominant };
}
