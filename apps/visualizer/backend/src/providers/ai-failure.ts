/**
 * Which layer of an AI helper failed, when the failure is the helper's and not one
 * photo's: a run pauses on these (or waits, for a limit) instead of marking photo
 * after photo failed.
 */
import {
  AuthenticationError,
  BillingError,
  ConsentMissingError,
  ImageRefusedError,
  ModelNotFoundError,
  ModelUnavailableError,
  ProviderConnectionError,
  ProviderError,
  ProviderTimeoutError,
  RateLimitError,
} from './errors.js';
import type { StageKind } from '../cull/types.js';
import { NO_PHOTO_PROVIDER_LEFT } from './fallback.js';
import { resolveModel } from './resolution.js';

export const AI_FAILURE_LAYERS = [
  'address',
  'not_answering',
  'key',
  'billing',
  'model',
  'limit',
  'consent',
  'answer',
] as const;
export type AiFailureLayer = (typeof AI_FAILURE_LAYERS)[number];

export interface AiFailure {
  layer: AiFailureLayer;
  /** The provider's error, for Technical details. */
  detail: string;
  provider_id: string | null;
  model: string | null;
  /** Seconds until the provider takes requests again, when it said. */
  retry_after_s: number | null;
  /** The culling stage whose model failed; absent for the describe and score model. */
  stage?: StageKind | null;
}

const layerOf = (e: ProviderError): AiFailureLayer | null => {
  if (e instanceof RateLimitError) return 'limit';
  if (e instanceof ProviderConnectionError) return 'address';
  if (e instanceof ProviderTimeoutError) return 'not_answering';
  if (e instanceof AuthenticationError) return 'key';
  if (e instanceof BillingError) return 'billing';
  if (e instanceof ConsentMissingError) return 'consent';
  if (e instanceof ModelNotFoundError || e instanceof ModelUnavailableError || e instanceof ImageRefusedError) {
    return 'model';
  }
  if (e.message === NO_PHOTO_PROVIDER_LEFT) return 'model';
  return null;
};

/** The helper-level failure behind `e`, or null when it belongs to one photo (or is not an AI error). */
export function aiFailureOf(e: unknown): AiFailure | null {
  if (!(e instanceof ProviderError)) return null;
  const layer = layerOf(e);
  if (layer === null) return null;
  return {
    layer,
    detail: `${e.name}: ${e.message}`.slice(0, 500),
    provider_id: e.provider,
    model: e.model,
    retry_after_s: e.retryAfter,
  };
}

/**
 * The AI answered photo after photo, but with nothing Fixer could use. Named after the
 * model the run asked for; null ids when there is none left to name.
 */
export async function unusableAnswersFailure(opts: {
  detail: string;
  providerId: string | null;
  model: string | null;
}): Promise<AiFailure> {
  const asked = await resolveModel({
    providerId: opts.providerId,
    model: opts.model,
    allowNamedProviderFallback: true,
  }).catch(() => null);
  return {
    layer: 'answer',
    detail: opts.detail.slice(0, 500),
    provider_id: asked?.providerId ?? opts.providerId,
    model: asked?.model ?? opts.model,
    retry_after_s: null,
  };
}
