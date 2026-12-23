/**
 * The aesthetics annotation signal's detector: CLIP ViT-L/14 image embedding (768-d) followed by the
 * LAION `AestheticsPredictorV2Linear` head, producing a per-photo aesthetic score on the AVA 1–10 scale.
 *
 * The vision tower is loaded through transformers.js exactly like the existing CLIP ViT-B/32 path
 * (`clip-embed.ts`), reusing `clipPixelValues` for preprocessing — the ViT-L/14 tower takes the same
 * 224×224 ImageNet-standardised RGB input. The head is a 3.7 MB ONNX graph run with `onnxruntime-node`.
 * Aesthetics is an annotation signal: it never filters and never changes the verdict.
 */
import * as ort from 'onnxruntime-node';
import { CLIPVisionModelWithProjection, Tensor, env } from '@huggingface/transformers';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { clipCacheDir } from '../config.js';
import { CLIP_PIXEL_VALUES_SHAPE, clipPixelValues } from './clip-preprocess.js';
import { decodePlaneFromFile } from './decode-plane.js';
import { aestheticsHeadScore, l2Normalize768 } from './aesthetics-head.js';

/** The transformers.js export of the CLIP ViT-L/14 vision tower (768-d image embeddings). */
export const AESTHETICS_VISION_MODEL_ID = 'Xenova/clip-vit-large-patch14';

let modelPromise: Promise<VisionModel> | null = null;
let envConfigured = false;

type VisionModel = Awaited<ReturnType<typeof CLIPVisionModelWithProjection.from_pretrained>>;

function configureClipEnv(): void {
  if (envConfigured) return;
  env.allowLocalModels = false;
  env.cacheDir = clipCacheDir();
  envConfigured = true;
}

function getVisionModel(): Promise<VisionModel> {
  if (modelPromise === null) {
    configureClipEnv();
    modelPromise = CLIPVisionModelWithProjection.from_pretrained(AESTHETICS_VISION_MODEL_ID, {
      dtype: 'fp32',
    }).catch((err: unknown) => {
      modelPromise = null;
      throw err;
    });
  }
  return modelPromise;
}

/** Load the aesthetics head ONNX session once per process. */
function loadHeadSession(headPath: string): Promise<ort.InferenceSession> {
  return ort.InferenceSession.create(headPath, {
    executionProviders: ['cpu'],
    graphOptimizationLevel: 'all',
  });
}

/** Score one already-decoded RGB plane: embed with ViT-L/14, then the aesthetics head. */
export async function scoreAesthetics(
  rgb: { data: Uint8Array; width: number; height: number; channels: number },
  headSession: ort.InferenceSession,
): Promise<number> {
  const model = await getVisionModel();
  const pixelValues = new Tensor('float32', clipPixelValues(rgb), [...CLIP_PIXEL_VALUES_SHAPE]);
  const { image_embeds } = await model({ pixel_values: pixelValues });
  const embedding = l2Normalize768(new Float32Array(image_embeds.data as Float32Array));
  return aestheticsHeadScore(headSession, embedding);
}

/** Decode an image file to RGB and score it. The head session is loaded once by the caller. */
export async function detectAesthetics(
  headSession: ort.InferenceSession,
  imagePath: string | Buffer,
): Promise<number> {
  const plane = await decodePlaneFromFile(imagePath, { colourspace: 'srgb', removeAlpha: true });
  return scoreAesthetics(plane, headSession);
}

/** Whether the head ONNX file exists under the signal models dir. */
export function headModelOnDisk(signalModelsDir: string): boolean {
  return existsSync(join(signalModelsDir, 'aesthetics', 'aesthetics_predictor.onnx'));
}

/** Re-export for the job so it can load the head with the same session options. */
export { loadHeadSession };
