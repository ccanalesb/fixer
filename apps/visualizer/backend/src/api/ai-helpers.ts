/**
 * AI helpers API — who answers each task, its last test with a photo, Test again,
 * and the photographer's agreement to send photos to online providers.
 *
 * Culling models keep their own API (`/culling-models`); this covers describe and
 * score, which share one model.
 */
import { createRoute, z } from '@hono/zod-openapi';
import { existsSync } from 'node:fs';
import { config } from '../config.js';
import { lastDescribeTest, testDescribeHelper } from '../ai-helpers/photo-test.js';
import { openLibraryDb, type Db } from '../db/connection.js';
import { initJobsDb } from '../db/jobs/jobs.js';
import { resolveOpenLibraryPaths } from '../open-library.js';
import { ProviderRegistry } from '../providers/registry.js';
import { resolveModel } from '../providers/resolution.js';
import { createOpenApiApp } from './openapi.js';
import { jsonBody, withValidationError } from './route-helpers.js';
import { AiHelpersStatus, AiHelperTestBody, AiHelperTestResult } from './schemas/ai-helpers.js';

export const aiHelpersRoutes = createOpenApiApp();

function withJobsDb<T>(fn: (db: Db) => T): T {
  const db = initJobsDb(config.VISUALIZER_DB);
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

/** The open library, writable (a test may cache the photo it sends), or null when there is none. */
async function withOptionalLibraryDb<T>(fn: (db: Db | null) => Promise<T>): Promise<T> {
  let path: string | null = null;
  try {
    path = resolveOpenLibraryPaths().libraryDbPath;
  } catch {
    path = null;
  }
  if (!path || !existsSync(path)) return fn(null);
  const db = openLibraryDb(path);
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}

const statusRoute = createRoute({
  method: 'get',
  path: '/ai-helpers/',
  tags: ['ai-helpers'],
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(AiHelpersStatus) },
  }),
});

aiHelpersRoutes.openapi(statusRoute, async (c) => {
  const registry = new ProviderRegistry();
  let providerId: string | null = null;
  let model: string | null = null;
  try {
    const resolved = await resolveModel({ registry });
    if (registry.hasProvider(resolved.providerId)) {
      providerId = resolved.providerId;
      model = resolved.model;
    }
  } catch {
    // Nothing configured yet: the page says so.
  }
  const cfg = providerId ? registry.providerConfig(providerId) : undefined;
  const test = withJobsDb((db) => lastDescribeTest(db));
  const lastTest =
    test && test.provider_id === providerId && test.model === model
      ? {
          ok: test.ok,
          layer: test.layer,
          message: test.message,
          answer: test.answer,
          image_key: test.image_key,
          tested_at: test.tested_at,
        }
      : null;
  const providers = await registry.listProviders();
  return c.json(
    {
      describe: {
        provider_id: providerId,
        provider_name: cfg?.name ?? null,
        model,
        where: providerId ? registry.providerWhere(providerId) : null,
        enabled: providerId ? registry.isEnabled(providerId) : false,
        needs_consent: providerId ? registry.needsPhotoConsent(providerId) : false,
        reads_photos: await registry.hasPhotoReadingProvider(),
        last_test: lastTest as z.infer<typeof AiHelpersStatus>['describe']['last_test'],
      },
      online_providers: providers
        .filter((p) => p.protocol !== 'system_one' && p.where === 'online')
        .map((p) => ({ id: p.id, name: p.name, photo_consent_at: p.photo_consent_at, describes: p.id === providerId })),
    },
    200,
  );
});

const testRoute = createRoute({
  method: 'post',
  path: '/ai-helpers/describe/test',
  tags: ['ai-helpers'],
  summary: 'Send one of your photos to the describe model, or to a model being chosen',
  request: { body: { content: jsonBody(AiHelperTestBody) } },
  responses: withValidationError({
    200: { description: 'The answer, or the layer that failed', content: jsonBody(AiHelperTestResult) },
  }),
});

aiHelpersRoutes.openapi(testRoute, async (c) => {
  const body = c.req.valid('json');
  const jobsDb = initJobsDb(config.VISUALIZER_DB);
  try {
    const result = await withOptionalLibraryDb((libraryDb) =>
      testDescribeHelper({
        libraryDb,
        jobsDb,
        providerId: body.provider_id ?? null,
        model: body.model ?? null,
        save: Boolean(body.save),
      }),
    );
    return c.json(result as z.infer<typeof AiHelperTestResult>, 200);
  } finally {
    jobsDb.close();
  }
});
