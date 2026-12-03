/**
 * AI helpers API models.
 */
import { z } from '@hono/zod-openapi';
import { ProviderWhere } from './providers.js';

/** What failed in a photo test: an AI helper layer, no photo to send, or an answer that was not a description. */
export const AiHelperTestLayer = z
  .enum(['address', 'not_answering', 'key', 'billing', 'model', 'limit', 'consent', 'photo', 'answer'])
  .openapi('AiHelperTestLayer');

export const AiHelperLastTest = z
  .object({
    ok: z.boolean(),
    layer: AiHelperTestLayer.nullable(),
    message: z.string().nullable(),
    answer: z.string().nullable(),
    image_key: z.string().nullable(),
    tested_at: z.string(),
  })
  .openapi('AiHelperLastTest');

export const AiHelpersStatus = z
  .object({
    describe: z.object({
      provider_id: z.string().nullable(),
      provider_name: z.string().nullable(),
      model: z.string().nullable(),
      where: ProviderWhere.nullable(),
      enabled: z.boolean(),
      /** An online provider photos may not be sent to yet. */
      needs_consent: z.boolean(),
      /** Whether any provider Fixer may use can read photos. */
      reads_photos: z.boolean(),
      /** The last photo test of this provider and model; null when none. */
      last_test: AiHelperLastTest.nullable(),
    }),
    online_providers: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        photo_consent_at: z.string().nullable(),
        describes: z.boolean(),
      }),
    ),
  })
  .openapi('AiHelpersStatus');

export const AiHelperTestBody = z
  .object({
    provider_id: z.string().nullish(),
    model: z.string().nullish(),
    /** Make it the describe model when it answers. */
    save: z.boolean().optional(),
  })
  .openapi('AiHelperTestBody');

export const AiHelperTestResult = z
  .object({
    ok: z.boolean(),
    provider_id: z.string().nullable(),
    provider_name: z.string().nullable(),
    model: z.string().nullable(),
    answer: z.string().nullable(),
    image_key: z.string().nullable(),
    layer: AiHelperTestLayer.nullable(),
    message: z.string().nullable(),
    tested_at: z.string(),
    saved: z.boolean(),
  })
  .openapi('AiHelperTestResult');

export const ProviderConsentBody = z
  .object({ given: z.boolean() })
  .openapi('ProviderConsentBody');
