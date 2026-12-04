/** Setup on Home (`/api/onboarding*`): the step, the choices, laya-base's offer and the starting scopes. */
import { z } from '@hono/zod-openapi';
import { ONBOARDING_STEPS } from '../../onboarding/state.js';
import { NotReadyError, StartWorkResponse, WorkScope } from './review-and-start.js';

export const OnboardingStep = z.enum(ONBOARDING_STEPS).openapi('OnboardingStep');

export const OnboardingCapabilities = z
  .object({ cull: z.boolean(), describe: z.boolean(), score: z.boolean(), rediscover: z.boolean() })
  .openapi('OnboardingCapabilities');

export const OnboardingState = z
  .object({
    step: OnboardingStep,
    capabilities: OnboardingCapabilities,
    scope_choice: z.string().nullable(),
    first_run_id: z.string().nullable(),
    /** True while setup is reopened from Home or AI helpers: the archive step is left out. */
    reopened: z.boolean(),
  })
  .openapi('OnboardingState');

export const LayaBaseOffer = z
  .object({
    /** Whether Fixer can offer it; when not, setup offers adding one's own culling model. */
    offered: z.boolean(),
    status: z.enum(['not_added', 'preparing', 'ready']),
    job_id: z.string().nullable(),
    last_error: z.string().nullable(),
    name: z.string(),
    repository: z.string(),
    source_url: z.string(),
    licence: z.string(),
    licence_url: z.string(),
    licence_terms: z.string(),
    download_mb: z.number().int(),
    tools: z.string(),
  })
  .openapi('LayaBaseOffer');

export const OnboardingChanges = z
  .object({ capabilities: z.boolean(), ai: z.boolean(), criteria: z.boolean(), scope: z.boolean() })
  .openapi('OnboardingChanges');

export const OnboardingResponse = z
  .object({
    /** Null for a library that never went through setup. */
    state: OnboardingState.nullable(),
    /** Whether Home shows setup's steps. */
    active: z.boolean(),
    laya_base: LayaBaseOffer,
    /** While reopened: which choices differ from when setup opened. */
    changes: OnboardingChanges.nullable(),
  })
  .openapi('OnboardingResponse');

export const OnboardingUpdate = z
  .object({
    step: OnboardingStep.optional(),
    capabilities: OnboardingCapabilities.optional(),
    scope_choice: z.string().nullable().optional(),
  })
  .openapi('OnboardingUpdate');

export const OnboardingReopen = z
  .object({ at: z.enum(['capabilities', 'ai']) })
  .openapi('OnboardingReopen');

export const StartingScope = z
  .object({
    id: z.string(),
    label: z.string(),
    detail: z.string(),
    photos: z.number().int(),
    scope: WorkScope,
  })
  .openapi('StartingScope');

export const StartingScopesResponse = z.object({ scopes: z.array(StartingScope) }).openapi('StartingScopesResponse');

export const LayaBaseNotOffered = z
  .object({ error: z.string(), code: z.literal('not_offered') })
  .openapi('LayaBaseNotOffered');

export const OnboardingStartResponse = StartWorkResponse;
export const OnboardingNotReady = NotReadyError;
