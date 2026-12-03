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
import { NO_PHOTO_PROVIDER_LEFT } from './fallback.js';

export type AiFailureLayer = 'address' | 'not_answering' | 'key' | 'billing' | 'model' | 'limit' | 'consent';

export interface AiFailure {
  layer: AiFailureLayer;
  /** The provider's error, for Technical details. */
  detail: string;
  provider_id: string | null;
  model: string | null;
  /** Seconds until the provider takes requests again, when it said. */
  retry_after_s: number | null;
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
