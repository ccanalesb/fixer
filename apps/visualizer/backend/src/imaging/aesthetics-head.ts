/**
 * The aesthetics annotation signal's scoring head — the LAION `AestheticsPredictorV2Linear`
 * (Apache-2.0), a small MLP over L2-normalised CLIP ViT-L/14 image embeddings (768-d).
 *
 * The head is a pure function over a 768-d embedding: normalise to a unit vector, then a linear stack
 * 768→1024→128→64→16→1 producing an aesthetic score on the AVA 1–10 scale. It never filters — the
 * value is shown as a percentile until calibrated.
 */
import * as ort from 'onnxruntime-node';

export const AESTHETICS_EMBED_DIM = 768;

/** L2-normalise a 768-d CLIP image embedding to a unit vector (the head expects this). */
export function l2Normalize768(v: Float32Array): Float32Array {
  let sum = 0;
  for (let i = 0; i < v.length; i += 1) sum += v[i]! * v[i]!;
  const norm = Math.sqrt(sum) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i += 1) out[i] = v[i]! / norm;
  return out;
}

/**
 * Score one already-L2-normalised 768-d embedding with the loaded head session, returning the AVA
 * aesthetic score. The session is passed in (loaded once by the caller) so this stays testable.
 */
export async function aestheticsHeadScore(session: ort.InferenceSession, embedding768: Float32Array): Promise<number> {
  const tensor = new ort.Tensor('float32', embedding768, [1, AESTHETICS_EMBED_DIM]);
  const outputs = await session.run({ [session.inputNames[0]!]: tensor });
  const output = outputs[session.outputNames[0]!];
  if (!output) throw new Error('aesthetics head returned no score');
  return (output.data as Float32Array)[0]!;
}
