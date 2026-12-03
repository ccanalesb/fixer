/**
 * Providers API — list providers, manage models, fallback order and defaults.
 *
 * A fresh `ProviderRegistry` per request: `providers.json` is user-editable on disk,
 * and a long-lived registry would serve a stale copy after edits.
 *
 * These routes read `providers.json` and `visualizer.db`, never `library.db`.
 */
import { createRoute, z } from '@hono/zod-openapi';
import { existsSync } from 'node:fs';
import { config } from '../config.js';
import { resolveOpenLibraryPaths } from '../open-library.js';
import { openDb, openLibraryDb, type Db } from '../db/connection.js';
import {
  countPhotosForProviderAddressChange,
  cullingStagesUsingProvider,
} from '../providers/cull-stage-usage.js';
import {
  addUserModel,
  clearModelImageRefusal,
  DuplicateUserModelError,
  listProviderModels,
  updateProviderModelName,
} from '../db/jobs/provider-models.js';
import {
  ProviderAddressConflictError,
  ProviderRegistry,
  UnknownProviderError,
} from '../providers/registry.js';
import { createOpenApiApp } from './openapi.js';
import { ProviderConsentBody } from './schemas/ai-helpers.js';
import { jsonBody, withValidationError } from './route-helpers.js';
import { ErrorBody } from './schemas/errors.js';
import {
  DescriptionModelsResponse,
  FallbackOrderResponse,
  Provider,
  ProviderAddressChangeImpact,
  ProviderCreateBody,
  ProviderDefaults,
  ProviderDeletedResponse,
  ProviderHealthResponse,
  ProviderListResponse,
  ProviderModel,
  ProviderModelsListResponse,
  ProviderMutationResponse,
  ProviderOfferedModelsResponse,
  ProviderReorderSuccessResponse,
  ProviderUpdateBody,
} from './schemas/providers.js';

export const providersRoutes = createOpenApiApp();

/**
 * Open `visualizer.db` for a single operation.
 *
 * Not middleware: only three of the eight provider routes touch it, and the
 * middleware would have to be mounted on a prefix shared with the ones that do not.
 */
function withJobsDb<T>(write: boolean, fn: (db: Db) => T): T {
  const db = openDb(config.VISUALIZER_DB, { readonly: !write, vec: false });
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

/** Returns `null` for an absent or unparseable JSON body. */
async function readJson(c: { req: { json: () => Promise<unknown> } }): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return null;
  }
}

// --- providers --------------------------------------------------------------

const listRoute = createRoute({
  method: 'get',
  path: '/providers/',
  tags: ['providers'],
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(ProviderListResponse) },
  }),
});

providersRoutes.openapi(listRoute, async (c) =>
  c.json(await new ProviderRegistry().listProviders(), 200),
);

const createRouteDef = createRoute({
  method: 'post',
  path: '/providers/',
  tags: ['providers'],
  request: { body: { content: jsonBody(ProviderCreateBody) } },
  responses: withValidationError({
    201: { description: 'Created', content: jsonBody(Provider) },
    400: { description: 'Bad Request', content: jsonBody(ErrorBody) },
    409: { description: 'Conflict', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(createRouteDef, async (c) => {
  const registry = new ProviderRegistry();
  const data = await readJson(c);
  const parsed = ProviderCreateBody.safeParse(data);
  if (!parsed.success) {
    return c.json({ error: 'Invalid provider body' }, 400);
  }
  try {
    const body = parsed.data;
    const protocol = body.protocol ?? 'openai';
    if (protocol === 'system_one' && body.auth.mode === 'none') {
      return c.json({ error: 'A System One server needs an API key: add the one it gave you.' }, 400);
    }
    const created = await registry.createProvider({
      name: body.name,
      base_url: body.base_url,
      protocol,
      model_ids: body.models,
      auth: {
        mode: body.auth.mode,
        header_name: body.auth.header_name ?? undefined,
        key: body.auth.key ?? undefined,
      },
      extra_headers: body.extra_headers ?? undefined,
    });
    return c.json(created, 201);
  } catch (e) {
    if (e instanceof ProviderAddressConflictError) return c.json({ error: e.message }, 409);
    if (e instanceof RangeError) return c.json({ error: e.message }, 400);
    throw e;
  }
});

const fallbackOrderGetRoute = createRoute({
  method: 'get',
  path: '/providers/fallback-order',
  tags: ['providers'],
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(FallbackOrderResponse) },
    400: { description: 'Bad Request', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(fallbackOrderGetRoute, (c) =>
  c.json({ order: new ProviderRegistry().fallbackOrder }, 200),
);

const fallbackOrderPutRoute = createRoute({
  method: 'put',
  path: '/providers/fallback-order',
  tags: ['providers'],
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(FallbackOrderResponse) },
    400: { description: 'Bad Request', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(fallbackOrderPutRoute, async (c) => {
  const registry = new ProviderRegistry();
  const data = await readJson(c);
  if (!data || typeof data !== 'object' || !('order' in data)) {
    return c.json({ error: 'order is required' }, 400);
  }
  try {
    registry.updateFallbackOrder((data as { order: unknown }).order);
  } catch (e) {
    if (e instanceof RangeError) return c.json({ error: e.message }, 400);
    throw e;
  }
  return c.json({ order: registry.fallbackOrder }, 200);
});

const defaultsGetRoute = createRoute({
  method: 'get',
  path: '/providers/defaults',
  tags: ['providers'],
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(ProviderDefaults) },
    400: { description: 'Bad Request', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(defaultsGetRoute, (c) =>
  c.json(new ProviderRegistry().defaults as z.infer<typeof ProviderDefaults>, 200),
);

const defaultsPutRoute = createRoute({
  method: 'put',
  path: '/providers/defaults',
  tags: ['providers'],
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(ProviderDefaults) },
    400: { description: 'Bad Request', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(defaultsPutRoute, async (c) => {
  const registry = new ProviderRegistry();
  const data = await readJson(c);
  if (!data) return c.json({ error: 'body is required' }, 400);
  try {
    registry.updateDefaults(data);
  } catch (e) {
    if (e instanceof RangeError) return c.json({ error: e.message }, 400);
    throw e;
  }
  return c.json(registry.defaults as z.infer<typeof ProviderDefaults>, 200);
});

// --- description model selector ---------------------------------------------

const descriptionModelsRoute = createRoute({
  method: 'get',
  path: '/providers/models/description',
  tags: ['providers'],
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(DescriptionModelsResponse) },
  }),
});

/** Every user-configured model across every describing provider, for the description selector. */
providersRoutes.openapi(descriptionModelsRoute, async (c) => {
  const registry = new ProviderRegistry();
  const result: z.infer<typeof DescriptionModelsResponse>['models'] = [];

  for (const provider of await registry.listProviders()) {
    const pid = provider.id;
    if (registry.providerConfig(pid)?.protocol === 'system_one') continue;
    const modelsList = await registry.listModels(pid);

    const seen = new Set<string>();
    for (const m of modelsList) {
      if (seen.has(m.id)) continue;
      if (m.vision === false) continue;
      seen.add(m.id);
      result.push({
        provider_id: pid,
        provider_name: provider.name,
        model_id: m.id,
        model_name: m.name ?? m.id,
        tool_calling: Boolean(provider.tool_calling),
      });
    }
  }

  const defaults = registry.defaults.description ?? { provider: undefined, model: undefined };
  return c.json(
    {
      models: result,
      default_provider: defaults.provider ?? null,
      default_model: defaults.model ?? null,
    },
    200,
  );
});

// --- per-provider -----------------------------------------------------------

const updateRouteDef = createRoute({
  method: 'put',
  path: '/providers/{provider_id}',
  tags: ['providers'],
  request: {
    params: z.object({ provider_id: z.string() }),
    body: { content: jsonBody(ProviderUpdateBody) },
  },
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(ProviderMutationResponse) },
    400: { description: 'Bad Request', content: jsonBody(ErrorBody) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(updateRouteDef, async (c) => {
  const registry = new ProviderRegistry();
  const providerId = c.req.valid('param').provider_id;
  const data = await readJson(c);
  const parsed = ProviderUpdateBody.safeParse(data);
  if (!parsed.success) {
    return c.json({ error: 'Invalid provider body' }, 400);
  }
  try {
    const body = parsed.data;
    const updated = await registry.updateProvider(providerId, {
      name: body.name ?? undefined,
      base_url: body.base_url ?? undefined,
      enabled: body.enabled ?? undefined,
      extra_headers: body.extra_headers ?? undefined,
      auth: body.auth
        ? {
            mode: body.auth.mode ?? undefined,
            header_name: body.auth.header_name ?? undefined,
            key: body.auth.key ?? undefined,
            clear_key: body.auth.clear_key ?? undefined,
          }
        : undefined,
    });
    return c.json(
      {
        provider: updated.provider,
        defaults_notice: updated.defaultsNotice ?? undefined,
      },
      200,
    );
  } catch (e) {
    if (e instanceof UnknownProviderError) return c.json({ error: e.message }, 404);
    if (e instanceof RangeError) return c.json({ error: e.message }, 400);
    throw e;
  }
});

const deleteRouteDef = createRoute({
  method: 'delete',
  path: '/providers/{provider_id}',
  tags: ['providers'],
  request: { params: z.object({ provider_id: z.string() }) },
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(ProviderDeletedResponse) },
    400: { description: 'Bad Request', content: jsonBody(ErrorBody) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(deleteRouteDef, async (c) => {
  const registry = new ProviderRegistry();
  const providerId = c.req.valid('param').provider_id;
  try {
    const { defaultsNotice } = await registry.deleteProvider(providerId);
    return c.json(
      { deleted: true, defaults_notice: defaultsNotice ?? undefined },
      200,
    );
  } catch (e) {
    if (e instanceof UnknownProviderError) return c.json({ error: e.message }, 404);
    if (e instanceof RangeError) return c.json({ error: e.message }, 400);
    throw e;
  }
});

const probeRouteDef = createRoute({
  method: 'post',
  path: '/providers/{provider_id}/probe',
  tags: ['providers'],
  request: { params: z.object({ provider_id: z.string() }) },
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(Provider) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(probeRouteDef, async (c) => {
  const registry = new ProviderRegistry();
  const providerId = c.req.valid('param').provider_id;
  if (!registry.hasProvider(providerId)) {
    return c.json({ error: `Unknown provider: ${providerId}` }, 404);
  }
  await registry.runAndPersistAddressProbe(providerId);
  const list = await registry.listProviders();
  const row = list.find((p) => p.id === providerId);
  return c.json(row!, 200);
});

const consentRouteDef = createRoute({
  method: 'put',
  path: '/providers/{provider_id}/consent',
  tags: ['providers'],
  summary: 'Agree to send photos to an online provider, or withdraw it',
  request: { params: z.object({ provider_id: z.string() }), body: { content: jsonBody(ProviderConsentBody) } },
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(Provider) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(consentRouteDef, async (c) => {
  const registry = new ProviderRegistry();
  const providerId = c.req.valid('param').provider_id;
  if (!registry.hasProvider(providerId)) {
    return c.json({ error: `Unknown provider: ${providerId}` }, 404);
  }
  registry.setPhotoConsent(providerId, c.req.valid('json').given);
  const row = (await registry.listProviders()).find((p) => p.id === providerId);
  return c.json(row!, 200);
});

const addressChangeImpactRoute = createRoute({
  method: 'get',
  path: '/providers/{provider_id}/address-change-impact',
  tags: ['providers'],
  request: { params: z.object({ provider_id: z.string() }) },
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(ProviderAddressChangeImpact) },
    400: { description: 'Bad Request', content: jsonBody(ErrorBody) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(addressChangeImpactRoute, async (c) => {
  const registry = new ProviderRegistry();
  const providerId = c.req.valid('param').provider_id;
  const cfg = registry.providerConfig(providerId);
  if (!cfg) {
    return c.json({ error: `Unknown provider: ${providerId}` }, 404);
  }
  if (cfg.protocol !== 'system_one') {
    return c.json({ error: 'Only System One providers have culling address-change impact' }, 400);
  }
  const stages = cullingStagesUsingProvider(providerId).map((s) => ({
    kind: s.kind,
    name: s.name,
  }));
  let photos = 0;
  const { libraryDbPath } = resolveOpenLibraryPaths();
  if (existsSync(libraryDbPath)) {
    const db = openLibraryDb(libraryDbPath, { readonly: true });
    try {
      photos = countPhotosForProviderAddressChange(db, providerId);
    } finally {
      db.close();
    }
  }
  return c.json({ stages, photos }, 200);
});

const healthRoute = createRoute({
  method: 'get',
  path: '/providers/{provider_id}/health',
  tags: ['providers'],
  request: { params: z.object({ provider_id: z.string() }) },
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(ProviderHealthResponse) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(healthRoute, async (c) => {
  const registry = new ProviderRegistry();
  const providerId = c.req.valid('param').provider_id;
  if (!registry.hasProvider(providerId)) {
    return c.json({ error: 'Unknown provider' }, 404);
  }
  // Asked now and kept, so the provider's card says what the server answers today.
  const probe = await registry.runAndPersistAddressProbe(providerId);
  return probe.answered
    ? c.json({ reachable: true }, 200)
    : c.json({ reachable: false, error: probe.error ?? undefined }, 200);
});

const modelsOrderRoute = createRoute({
  method: 'put',
  path: '/providers/{provider_id}/models/order',
  tags: ['providers'],
  request: { params: z.object({ provider_id: z.string() }) },
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(ProviderReorderSuccessResponse) },
    400: { description: 'Bad Request', content: jsonBody(ErrorBody) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(modelsOrderRoute, async (c) => {
  const registry = new ProviderRegistry();
  const data = await readJson(c);
  if (!data || typeof data !== 'object' || !('order' in data)) {
    return c.json({ error: 'order is required' }, 400);
  }
  try {
    registry.reorderModels(c.req.valid('param').provider_id, (data as { order: unknown }).order);
    return c.json({ success: true }, 200);
  } catch (e) {
    if (e instanceof UnknownProviderError) return c.json({ error: e.message }, 404);
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});

// --- model list and creation ------------------------------------------------

const modelsListRoute = createRoute({
  method: 'get',
  path: '/providers/{provider_id}/models',
  tags: ['providers'],
  request: { params: z.object({ provider_id: z.string() }) },
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(ProviderModelsListResponse) },
    201: { description: 'Created', content: jsonBody(ProviderModel) },
    400: { description: 'Bad Request', content: jsonBody(ErrorBody) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
    409: { description: 'Conflict', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(modelsListRoute, async (c) => {
  const registry = new ProviderRegistry();
  const providerId = c.req.valid('param').provider_id;
  if (!registry.hasProvider(providerId)) {
    return c.json({ error: `Unknown provider: ${providerId}` }, 404);
  }

  const modelsList = await registry.listModels(providerId);
  return c.json(modelsList as z.infer<typeof ProviderModelsListResponse>, 200);
});

const offeredModelsRoute = createRoute({
  method: 'get',
  path: '/providers/{provider_id}/models/offered',
  tags: ['providers'],
  request: { params: z.object({ provider_id: z.string() }) },
  responses: withValidationError({
    200: { description: 'The models the provider\'s server lists, asked now', content: jsonBody(ProviderOfferedModelsResponse) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(offeredModelsRoute, async (c) => {
  const registry = new ProviderRegistry();
  const providerId = c.req.valid('param').provider_id;
  if (!registry.hasProvider(providerId)) {
    return c.json({ error: `Unknown provider: ${providerId}` }, 404);
  }
  return c.json(await registry.listOfferedModels(providerId), 200);
});

const modelsCreateRoute = createRoute({
  method: 'post',
  path: '/providers/{provider_id}/models',
  tags: ['providers'],
  request: { params: z.object({ provider_id: z.string() }) },
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(ProviderModelsListResponse) },
    201: { description: 'Created', content: jsonBody(ProviderModel) },
    400: { description: 'Bad Request', content: jsonBody(ErrorBody) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
    409: { description: 'Conflict', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(modelsCreateRoute, async (c) => {
  const registry = new ProviderRegistry();
  const providerId = c.req.valid('param').provider_id;
  if (!registry.hasProvider(providerId)) {
    return c.json({ error: `Unknown provider: ${providerId}` }, 404);
  }

  const data = await readJson(c);
  if (!data || typeof data !== 'object') {
    return c.json({ error: 'id and name are required' }, 400);
  }
  const body = data as Record<string, unknown>;
  const modelId = body.id;
  const modelName = body.name;
  if (typeof modelId !== 'string' || !modelId.trim()) {
    return c.json({ error: 'id must be a non-empty string' }, 400);
  }
  if (typeof modelName !== 'string' || !modelName.trim()) {
    return c.json({ error: 'name must be a non-empty string' }, 400);
  }
  // Defaults to true, but an explicit non-boolean is rejected rather than coerced.
  if ('vision' in body && typeof body.vision !== 'boolean') {
    return c.json({ error: 'vision must be a boolean' }, 400);
  }
  const vision = 'vision' in body ? (body.vision as boolean) : true;

  try {
    withJobsDb(true, (db) => addUserModel(db, providerId, modelId, modelName, vision));
  } catch (e) {
    if (e instanceof DuplicateUserModelError) return c.json({ error: e.message }, 409);
    throw e;
  }
  return c.json({ id: modelId, name: modelName, vision, source: 'user' as const }, 201);
});

// --- model update and image-refusal retry -----------------------------------

async function readModelEntry(
  registry: ProviderRegistry,
  providerId: string,
  modelId: string,
): Promise<z.infer<typeof ProviderModel> | null> {
  const models = await registry.listModels(providerId);
  const found = models.find((m) => m.id === modelId);
  if (!found) return null;
  return {
    id: found.id,
    name: found.name,
    source: found.source ?? 'config',
    vision: found.vision,
    image_refused_reason:
      typeof found.image_refused_reason === 'string' || found.image_refused_reason === null
        ? found.image_refused_reason
        : undefined,
  };
}

async function patchModel(
  providerId: string,
  modelId: string,
  name: string,
): Promise<{ status: 200 | 404; body: z.infer<typeof ProviderModel> | { error: string } }> {
  const registry = new ProviderRegistry();
  if (!registry.hasProvider(providerId)) {
    return { status: 404, body: { error: `Unknown provider: ${providerId}` } };
  }
  const updated = withJobsDb(true, (db) => updateProviderModelName(db, providerId, modelId, name));
  if (!updated) return { status: 404, body: { error: 'Model not found' } };
  const entry = await readModelEntry(registry, providerId, modelId);
  if (!entry) return { status: 404, body: { error: 'Model not found' } };
  return { status: 200, body: entry };
}

const modelPatchRoute = createRoute({
  method: 'patch',
  path: '/providers/{provider_id}/models/{model_id}',
  tags: ['providers'],
  request: { params: z.object({ provider_id: z.string(), model_id: z.string() }) },
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(ProviderModel) },
    400: { description: 'Bad Request', content: jsonBody(ErrorBody) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(modelPatchRoute, async (c) => {
  const data = await readJson(c);
  if (!data || typeof data !== 'object' || !('name' in data)) {
    return c.json({ error: 'name is required' }, 400);
  }
  const name = (data as { name: unknown }).name;
  if (typeof name !== 'string' || !name.trim()) {
    return c.json({ error: 'name must be a non-empty string' }, 400);
  }
  const result = await patchModel(c.req.valid('param').provider_id, c.req.valid('param').model_id, name.trim());
  return result.status === 200
    ? c.json(result.body as z.infer<typeof ProviderModel>, 200)
    : c.json(result.body as { error: string }, 404);
});

providersRoutes.patch('/providers/:provider_id/models/:model_id{.+}', async (c) => {
  const data = await readJson(c);
  if (!data || typeof data !== 'object' || !('name' in data)) {
    return c.json({ error: 'name is required' }, 400);
  }
  const name = (data as { name: unknown }).name;
  if (typeof name !== 'string' || !name.trim()) {
    return c.json({ error: 'name must be a non-empty string' }, 400);
  }
  const result = await patchModel(c.req.param('provider_id'), c.req.param('model_id'), name.trim());
  return c.json(result.body, result.status);
});

async function retryModelImages(
  providerId: string,
  modelId: string,
): Promise<{ status: 200 | 404; body: z.infer<typeof ProviderModel> | { error: string } }> {
  const registry = new ProviderRegistry();
  if (!registry.hasProvider(providerId)) {
    return { status: 404, body: { error: `Unknown provider: ${providerId}` } };
  }
  const hadMark = withJobsDb(true, (db) => {
    const rows = listProviderModels(db, providerId);
    const row = rows.find((r) => r.model_id === modelId);
    if (!row || !row.image_refused_at) return false;
    return clearModelImageRefusal(db, providerId, modelId);
  });
  if (!hadMark) return { status: 404, body: { error: 'Model not found or not marked' } };
  const entry = await readModelEntry(registry, providerId, modelId);
  if (!entry) return { status: 404, body: { error: 'Model not found' } };
  return { status: 200, body: entry };
}

const modelRetryImagesRoute = createRoute({
  method: 'post',
  path: '/providers/{provider_id}/models/{model_id}/retry-images',
  tags: ['providers'],
  request: { params: z.object({ provider_id: z.string(), model_id: z.string() }) },
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(ProviderModel) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
  }),
});

providersRoutes.openapi(modelRetryImagesRoute, async (c) => {
  const result = await retryModelImages(
    c.req.valid('param').provider_id,
    c.req.valid('param').model_id,
  );
  return result.status === 200
    ? c.json(result.body as z.infer<typeof ProviderModel>, 200)
    : c.json(result.body as { error: string }, 404);
});

providersRoutes.post('/providers/:provider_id/models/:model_id{.+}/retry-images', async (c) => {
  const result = await retryModelImages(c.req.param('provider_id'), c.req.param('model_id'));
  return c.json(result.body, result.status);
});

// --- model deletion ---------------------------------------------------------

/** Delete a model row from `visualizer.db`. */
async function deleteModel(
  providerId: string,
  modelId: string,
): Promise<{ status: 200 | 404; body: { deleted: true } | { error: string } }> {
  const registry = new ProviderRegistry();
  if (!registry.hasProvider(providerId)) {
    return { status: 404, body: { error: `Unknown provider: ${providerId}` } };
  }
  if (registry.removeModel(providerId, modelId)) {
    return { status: 200, body: { deleted: true } };
  }
  return { status: 404, body: { error: 'Model not found' } };
}

const modelDeleteRoute = createRoute({
  method: 'delete',
  path: '/providers/{provider_id}/models/{model_id}',
  tags: ['providers'],
  request: { params: z.object({ provider_id: z.string(), model_id: z.string() }) },
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(ProviderDeletedResponse) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
  }),
});

/**
 * Registered twice: OpenAPI derives `{model_id}` as a single segment, but model ids
 * contain slashes (`meta/llama-4-maverick-…`). The greedy plain route below handles
 * requests; the `openapi()` registration puts the path in the document.
 */
providersRoutes.openapi(modelDeleteRoute, async (c) => {
  const result = await deleteModel(c.req.valid('param').provider_id, c.req.valid('param').model_id);
  return result.status === 200
    ? c.json(result.body as { deleted: true }, 200)
    : c.json(result.body as { error: string }, 404);
});

providersRoutes.delete('/providers/:provider_id/models/:model_id{.+}', async (c) => {
  const result = await deleteModel(c.req.param('provider_id'), c.req.param('model_id'));
  return c.json(result.body, result.status);
});
