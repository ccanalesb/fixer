/**
 * A run that meets an AI helper failure pauses or waits instead of failing.
 *
 * Pausing keeps everything the run did and its checkpoint; the photos still to do wait
 * for Retry, Retry when the limit resets, or Switch model for this run. A limit that
 * resets soon makes the run wait and go on by itself, without holding the job queue.
 */
import type { AiFailure, AiFailureLayer } from '../providers/ai-failure.js';
import { ProviderRegistry } from '../providers/registry.js';
import type { ProviderWhere } from '../providers/where.js';

/** Thrown by a pass when the AI helper, not a photo, failed. */
export class RunInterruptedError extends Error {
  readonly failure: AiFailure;

  constructor(failure: AiFailure) {
    super(failure.detail);
    this.name = 'RunInterruptedError';
    this.failure = failure;
  }
}

/** Job metadata key of a paused run. */
export const AI_PAUSE_META_KEY = 'ai_pause';
/** Job metadata key of a waiting run. */
export const AI_WAIT_META_KEY = 'ai_wait';

/** A limit that resets within this long is waited for; a longer one pauses the run. */
export const MAX_AUTO_WAIT_SECONDS = 60 * 60;
/** How long to wait when the provider hit its limit without saying for how long. */
export const DEFAULT_LIMIT_WAIT_SECONDS = 60;

export interface AiPause {
  layer: AiFailureLayer;
  /** What failed, in the photographer's words. */
  message: string;
  provider_id: string | null;
  provider_name: string | null;
  model: string | null;
  detail: string;
  /** For a limit: when the provider said it resets. */
  resets_at: string | null;
  paused_at: string;
}

export interface AiWait {
  /** `culling_model`: the culling model is still being prepared on this Mac. */
  reason: 'limit' | 'ai_helper' | 'culling_model';
  /** For a limit: when the run goes on. */
  until: string | null;
  provider_id: string | null;
  provider_name: string | null;
  /** For the culling model: the model being prepared. */
  model?: string | null;
  since: string;
}

/**
 * Thrown before any photo is culled when a culling stage's model is still being prepared in this
 * app: nothing else runs on a photo before culling, so the run waits for the model.
 */
export class CullingModelPreparingError extends Error {
  readonly model: string;

  constructor(model: string) {
    super(`${model} is still being prepared on this Mac`);
    this.name = 'CullingModelPreparingError';
    this.model = model;
  }
}

export function cullingModelWait(model: string, nowMs: number = Date.now()): AiWait {
  return {
    reason: 'culling_model',
    until: null,
    provider_id: null,
    provider_name: null,
    model,
    since: new Date(nowMs).toISOString(),
  };
}

function providerFacts(providerId: string | null): { name: string | null; where: ProviderWhere | null } {
  if (!providerId) return { name: null, where: null };
  try {
    const registry = new ProviderRegistry();
    return {
      name: registry.providerConfig(providerId)?.name ?? providerId,
      where: registry.hasProvider(providerId) ? registry.providerWhere(providerId) : null,
    };
  } catch {
    return { name: providerId, where: null };
  }
}

/** One sentence naming what failed. */
export function aiFailureMessage(
  failure: Pick<AiFailure, 'layer' | 'model'>,
  provider: { name: string | null; where: ProviderWhere | null },
): string {
  const name = provider.name ?? 'The AI service';
  switch (failure.layer) {
    case 'address':
      return provider.where === 'this_mac'
        ? `${name} isn't answering on this Mac; it may have been closed.`
        : `Fixer can't reach ${name} at its address.`;
    case 'not_answering':
      return `${name} took too long to answer.`;
    case 'key':
      return `${name} refused the key.`;
    case 'billing':
      return `${name} asks for payment: the account has no credits left, or billing is not set up.`;
    case 'model':
      return failure.model
        ? `${name} doesn't offer ${failure.model}, or it can't read photos.`
        : 'No model Fixer can use reads photos.';
    case 'limit':
      return `${name} has reached its limit for your key.`;
    case 'consent':
      return `You haven't agreed to send photos to ${name}.`;
  }
}

export type Interruption =
  | { kind: 'paused'; pause: AiPause }
  | { kind: 'waiting'; wait: AiWait };

/** Whether a failure pauses the run or makes it wait, and what it records. */
export function interruptionFor(failure: AiFailure, nowMs: number = Date.now()): Interruption {
  const provider = providerFacts(failure.provider_id);
  const now = new Date(nowMs).toISOString();
  if (failure.layer === 'limit') {
    const seconds = failure.retry_after_s ?? DEFAULT_LIMIT_WAIT_SECONDS;
    const at = new Date(nowMs + Math.ceil(seconds) * 1000).toISOString();
    if (seconds <= MAX_AUTO_WAIT_SECONDS) {
      return {
        kind: 'waiting',
        wait: { reason: 'limit', until: at, provider_id: failure.provider_id, provider_name: provider.name, since: now },
      };
    }
    return {
      kind: 'paused',
      pause: {
        layer: 'limit',
        message: aiFailureMessage(failure, provider),
        provider_id: failure.provider_id,
        provider_name: provider.name,
        model: failure.model,
        detail: failure.detail,
        resets_at: at,
        paused_at: now,
      },
    };
  }
  return {
    kind: 'paused',
    pause: {
      layer: failure.layer,
      message: aiFailureMessage(failure, provider),
      provider_id: failure.provider_id,
      provider_name: provider.name,
      model: failure.model,
      detail: failure.detail,
      resets_at: null,
      paused_at: now,
    },
  };
}

const record = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

export function readAiPause(meta: Record<string, unknown> | null | undefined): AiPause | null {
  const v = record(meta?.[AI_PAUSE_META_KEY]);
  return v && typeof v.layer === 'string' ? (v as unknown as AiPause) : null;
}

export function readAiWait(meta: Record<string, unknown> | null | undefined): AiWait | null {
  const v = record(meta?.[AI_WAIT_META_KEY]);
  return v && (v.reason === 'limit' || v.reason === 'ai_helper' || v.reason === 'culling_model')
    ? (v as unknown as AiWait)
    : null;
}
