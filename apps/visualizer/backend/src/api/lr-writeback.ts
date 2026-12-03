/**
 * Lightroom Classic write-back settings and per-photo detail.
 */
import { createRoute, z } from '@hono/zod-openapi';
import { config } from '../config.js';
import { buildWritebackPhotoDetail, undoWritebackKind } from '../lightroom/writeback.js';
import type { WritebackKind } from '../lightroom/writeback-types.js';
import { countWritebackByStatus } from '../db/library/lr-writeback-state.js';
import {
  activePipelineProfileSlugs,
  activePipelineProfiles,
  getLrWritebackSettings,
  patchLrWritebackSettings,
} from '../db/library/lr-writeback-settings.js';
import { getActiveJobs, getJob, initJobsDb } from '../db/jobs/jobs.js';
import { listRunPhotoKeys } from '../db/library/run-photos.js';
import { runOfCurrentWrite, summarizeRunWrites } from '../db/library/lr-writeback-writes.js';
import { previewLrWriteback } from '../lightroom/writeback-preview.js';
import { undoRunWrites } from '../lightroom/writeback-undo.js';
import { isPhotoRunType } from '../runs/run-view.js';
import { PART_OF_RUN_META_KEY, RUN_NAME_META_KEY } from '../jobs/handlers/run-scope.js';
import type { Db } from '../db/connection.js';
import {
  LR_WRITEBACK_JOB_TYPE,
  cancelActiveLrWritebackJobs,
  enqueueLrWritebackWrite,
  findActiveLrWritebackJob,
} from '../jobs/handlers/lr-writeback.js';
import { compactJobPayload } from './schemas/jobs.js';
import { describeCatalogWriteStatus } from '../utils/catalog-write-status.js';
import { previewFolderWritebackTurnOn } from '../folder/writeback-turn-on-preview.js';
import { getLibraryMeta } from '../db/library/bootstrap.js';
import { CATALOG_KIND_META_KEY } from '../catalog-library.js';
import { HttpError } from '../utils/responses.js';
import { emitJobEvent } from '../websocket/events.js';
import { libraryDb, type LibraryEnv } from './library-db.js';
import { createOpenApiApp } from './openapi.js';
import { jsonBody, withValidationError } from './route-helpers.js';
import { ErrorBody } from './schemas/errors.js';
import {
  LrWritebackPhotoDetailSchema,
  LrWritebackPreviewSchema,
  LrWritebackRunUndoSchema,
  LrWritebackRunWritesSchema,
  LrWritebackScopeBody,
  LrWritebackSettingsPatchSchema,
  LrWritebackSettingsSchema,
  LrWritebackWriteResponse,
} from './schemas/lr-writeback.js';

export const lrWritebackRoutes = createOpenApiApp<LibraryEnv>();

lrWritebackRoutes.use('/cull/lightroom-writeback/*', libraryDb({ writeForMethods: ['PATCH', 'POST'] }));

function withJobsDb<T>(fn: (db: Db) => T): T {
  const db = initJobsDb(config.VISUALIZER_DB);
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

function settingsPayload(db: import('../db/connection.js').Db) {
  const settings = getLrWritebackSettings(db);
  const counts = countWritebackByStatus(db);
  const status = describeCatalogWriteStatus(db);
  return {
    write_stars: settings.write_stars,
    write_reject: settings.write_reject,
    stars_profile_slug: settings.stars_profile_slug,
    active_profile_slugs: activePipelineProfileSlugs(db),
    active_profiles: activePipelineProfiles(db),
    catalog_kind:
      getLibraryMeta(db, CATALOG_KIND_META_KEY) === 'folder' ? ('folder' as const) : ('lightroom' as const),
    catalog_write_available: status.available,
    catalog_write_unavailable_reason: status.reason,
    catalog_path: status.path,
    counts: {
      stars: {
        pending: counts.stars.pending,
        written: counts.stars.written,
        skipped: counts.stars.skipped,
      },
      reject: {
        pending: counts.reject.pending,
        written: counts.reject.written,
        skipped: counts.reject.skipped,
      },
    },
  };
}

const getSettingsRoute = createRoute({
  method: 'get',
  path: '/cull/lightroom-writeback/settings',
  tags: ['cull'],
  responses: withValidationError({
    200: { description: 'Write-back settings', content: jsonBody(LrWritebackSettingsSchema) },
  }),
});

lrWritebackRoutes.openapi(getSettingsRoute, (c) => {
  const db = c.get('libraryDb');
  return c.json(settingsPayload(db), 200);
});

const patchSettingsRoute = createRoute({
  method: 'patch',
  path: '/cull/lightroom-writeback/settings',
  tags: ['cull'],
  request: { body: { content: jsonBody(LrWritebackSettingsPatchSchema) } },
  responses: withValidationError({
    200: { description: 'Updated settings', content: jsonBody(LrWritebackSettingsSchema) },
  }),
});

lrWritebackRoutes.openapi(patchSettingsRoute, (c) => {
  const db = c.get('libraryDb');
  const body = c.req.valid('json');
  const before = getLrWritebackSettings(db);

  const turningStarsOff = body.write_stars === false && before.write_stars;
  const turningRejectOff = body.write_reject === false && before.write_reject;
  const turningAnyOff = turningStarsOff || turningRejectOff;

  patchLrWritebackSettings(db, body);

  if (turningAnyOff) {
    withJobsDb((jobsDb) => cancelActiveLrWritebackJobs(jobsDb));
  }

  return c.json(settingsPayload(db), 200);
});

/**
 * The photos a write covers: a run's own photos when it recorded them, every
 * decided photo for a run that decides the whole archive (a re-decide) or when no
 * run is named, or the photos asked for.
 */
function resolveWriteScope(
  db: Db,
  jobsDb: Db,
  body: { run_id?: string; image_keys?: string[] },
): { runId: string | null; imageKeys: string[] | undefined } {
  if (body.image_keys?.length) return { runId: body.run_id ?? null, imageKeys: [...new Set(body.image_keys)] };
  if (!body.run_id) return { runId: null, imageKeys: undefined };
  const job = getJob(jobsDb, body.run_id, { logsLimit: 0 });
  if (!job) throw new HttpError(404, 'Run not found');
  if (isPhotoRunType(job.type)) return { runId: job.id, imageKeys: listRunPhotoKeys(db, job.id) };
  return { runId: job.id, imageKeys: undefined };
}

const previewRoute = createRoute({
  method: 'post',
  path: '/cull/lightroom-writeback/preview',
  tags: ['cull'],
  request: { body: { content: jsonBody(LrWritebackScopeBody) } },
  responses: withValidationError({
    200: {
      description: 'What a write would change; nothing is written',
      content: jsonBody(LrWritebackPreviewSchema),
    },
    404: { description: 'Run not found', content: jsonBody(ErrorBody) },
  }),
});

lrWritebackRoutes.openapi(previewRoute, async (c) => {
  const db = c.get('libraryDb');
  const body = c.req.valid('json');
  const scope = withJobsDb((jobsDb) => resolveWriteScope(db, jobsDb, body));
  return c.json(await previewLrWriteback(db, { imageKeys: scope.imageKeys, kinds: body.kinds }), 200);
});

const writeRoute = createRoute({
  method: 'post',
  path: '/cull/lightroom-writeback/write',
  tags: ['cull'],
  request: { body: { content: jsonBody(LrWritebackScopeBody) } },
  responses: withValidationError({
    200: { description: 'The confirmed write, queued', content: jsonBody(LrWritebackWriteResponse) },
    400: { description: 'Nothing to write', content: jsonBody(ErrorBody) },
    404: { description: 'Run not found', content: jsonBody(ErrorBody) },
    409: { description: 'A write is already queued or running', content: jsonBody(ErrorBody) },
  }),
});

lrWritebackRoutes.openapi(writeRoute, (c) => {
  const db = c.get('libraryDb');
  const body = c.req.valid('json');
  const settings = getLrWritebackSettings(db);
  const kinds = (body.kinds ?? ['stars', 'reject']).filter((k) =>
    k === 'stars' ? settings.write_stars : settings.write_reject,
  );
  if (kinds.length === 0) {
    throw new HttpError(400, 'Allow Fixer to write stars or the reject in Settings first.');
  }
  const jobId = withJobsDb((jobsDb) => {
    if (findActiveLrWritebackJob(jobsDb)) {
      throw new HttpError(409, 'Fixer is already writing. Wait for it to finish, then preview again.');
    }
    const scope = resolveWriteScope(db, jobsDb, body);
    if (scope.imageKeys && scope.imageKeys.length === 0) throw new HttpError(400, 'This run has no photos to write.');
    const id = enqueueLrWritebackWrite(jobsDb, {
      runId: scope.runId,
      imageKeys: scope.imageKeys,
      kinds: body.kinds ? kinds : null,
    });
    const job = getJob(jobsDb, id);
    if (job) emitJobEvent('job_created', compactJobPayload(job as unknown as Record<string, unknown>) as never);
    return id;
  });
  return c.json({ job_id: jobId }, 200);
});

const runWritesRoute = createRoute({
  method: 'get',
  path: '/cull/lightroom-writeback/runs/{run_id}',
  tags: ['cull'],
  request: { params: z.object({ run_id: z.string() }) },
  responses: withValidationError({
    200: { description: 'What the run wrote to Lightroom or the files', content: jsonBody(LrWritebackRunWritesSchema) },
  }),
});

lrWritebackRoutes.openapi(runWritesRoute, (c) => {
  const db = c.get('libraryDb');
  const runId = c.req.valid('param').run_id;
  const writing = withJobsDb((jobsDb) =>
    getActiveJobs(jobsDb).some(
      (j) => j.type === LR_WRITEBACK_JOB_TYPE && (j.id === runId || j.metadata?.[PART_OF_RUN_META_KEY] === runId),
    ),
  );
  return c.json({ run_id: runId, ...summarizeRunWrites(db, runId), writing }, 200);
});

const runUndoPreviewRoute = createRoute({
  method: 'get',
  path: '/cull/lightroom-writeback/runs/{run_id}/undo-preview',
  tags: ['cull'],
  request: { params: z.object({ run_id: z.string() }) },
  responses: withValidationError({
    200: {
      description: 'What undoing everything the run wrote would put back; nothing is written',
      content: jsonBody(LrWritebackRunUndoSchema),
    },
  }),
});

lrWritebackRoutes.openapi(runUndoPreviewRoute, async (c) => {
  const db = c.get('libraryDb');
  const runId = c.req.valid('param').run_id;
  const status = describeCatalogWriteStatus(db);
  const outcome = await undoRunWrites(db, status.path, runId, {
    apply: false,
    unavailableReason: status.available ? null : (status.reason ?? 'The catalog cannot be read right now.'),
  });
  return c.json(outcome, 200);
});

const runUndoRoute = createRoute({
  method: 'post',
  path: '/cull/lightroom-writeback/runs/{run_id}/undo',
  tags: ['cull'],
  request: { params: z.object({ run_id: z.string() }) },
  responses: withValidationError({
    200: { description: 'What undo put back', content: jsonBody(LrWritebackRunUndoSchema) },
    400: { description: 'The catalog cannot be written now', content: jsonBody(ErrorBody) },
    409: { description: 'A write is queued or running', content: jsonBody(ErrorBody) },
  }),
});

lrWritebackRoutes.openapi(runUndoRoute, async (c) => {
  const db = c.get('libraryDb');
  const runId = c.req.valid('param').run_id;
  const status = describeCatalogWriteStatus(db);
  if (!status.available || !status.path) {
    throw new HttpError(400, status.reason ?? 'Catalog unavailable for write-back.');
  }
  if (withJobsDb((jobsDb) => Boolean(findActiveLrWritebackJob(jobsDb)))) {
    throw new HttpError(409, 'Fixer is writing right now. Wait for it to finish, then undo.');
  }
  return c.json(await undoRunWrites(db, status.path, runId, { apply: true }), 200);
});

const photoDetailRoute = createRoute({
  method: 'get',
  path: '/cull/lightroom-writeback/photos/{image_key}',
  tags: ['cull'],
  request: { params: z.object({ image_key: z.string() }) },
  responses: withValidationError({
    200: { description: 'Per-photo write-back readout', content: jsonBody(LrWritebackPhotoDetailSchema) },
  }),
});

lrWritebackRoutes.openapi(photoDetailRoute, async (c) => {
  const db = c.get('libraryDb');
  const imageKey = c.req.valid('param').image_key;
  const settings = getLrWritebackSettings(db);
  const status = describeCatalogWriteStatus(db);
  if (!status.available || !status.path) {
    throw new HttpError(400, status.reason ?? 'Catalog unavailable for write-back.');
  }
  const detail = await buildWritebackPhotoDetail(db, status.path, imageKey, settings);
  const ref = (kind: WritebackKind) => {
    const id = runOfCurrentWrite(db, imageKey, kind);
    if (!id) return null;
    const job = withJobsDb((jobsDb) => getJob(jobsDb, id, { logsLimit: 0 }));
    const name = job?.metadata?.[RUN_NAME_META_KEY];
    return { id, name: typeof name === 'string' && name.trim() ? name : null, type: job?.type ?? null };
  };
  return c.json({ ...detail, written_by: { stars: ref('stars'), reject: ref('reject') } }, 200);
});

const turnOnPreviewRoute = createRoute({
  method: 'get',
  path: '/cull/lightroom-writeback/turn-on-preview',
  tags: ['cull'],
  request: {
    query: z.object({ kind: z.enum(['stars', 'reject']) }),
  },
  responses: withValidationError({
    200: {
      description: 'Dry-run file counts for turning a switch on',
      content: jsonBody(
        z
          .object({
            new_sidecar: z.number().int(),
            update_sidecar: z.number().int(),
            embedded: z.number().int(),
          })
          .strict(),
      ),
    },
  }),
});

lrWritebackRoutes.openapi(turnOnPreviewRoute, async (c) => {
  const db = c.get('libraryDb');
  const kind = c.req.valid('query').kind;
  if (getLibraryMeta(db, CATALOG_KIND_META_KEY) !== 'folder') {
    return c.json({ new_sidecar: 0, update_sidecar: 0, embedded: 0 }, 200);
  }
  const preview = await previewFolderWritebackTurnOn(db, kind);
  return c.json(preview, 200);
});

const undoRoute = createRoute({
  method: 'post',
  path: '/cull/lightroom-writeback/photos/{image_key}/undo',
  tags: ['cull'],
  request: {
    params: z.object({ image_key: z.string() }),
    body: { content: jsonBody(z.object({ kind: z.enum(['stars', 'reject']) }).strict()) },
  },
  responses: withValidationError({
    200: { description: 'Undo result', content: jsonBody(z.object({ ok: z.boolean(), reason: z.string().optional() })) },
    400: { description: 'Cannot undo', content: jsonBody(ErrorBody) },
  }),
});

lrWritebackRoutes.openapi(undoRoute, async (c) => {
  const db = c.get('libraryDb');
  const imageKey = c.req.valid('param').image_key;
  const { kind } = c.req.valid('json');
  const status = describeCatalogWriteStatus(db);
  if (!status.available || !status.path) {
    throw new HttpError(400, status.reason ?? 'Catalog unavailable for write-back.');
  }
  const path = status.path;
  const result = await undoWritebackKind(db, path, imageKey, kind as WritebackKind);
  if (!result.ok) throw new HttpError(400, result.reason ?? 'Undo failed.');
  return c.json(result, 200);
});
