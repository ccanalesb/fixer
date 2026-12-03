/**
 * Review and start: the one way to start work on many photos.
 *
 * The request is kept as a draft while it is edited, planned before it runs (counts, reuse, models,
 * readiness, estimate), and started as one job whose choices prefill the next request.
 */
import { createRoute } from '@hono/zod-openapi';
import {
  jobForRequest,
  normalizeWorkRequest,
  type RunStage,
  type WorkRequest,
  type WorkScope,
} from '../review-and-start/request.js';
import { listPhotoFolders } from '../review-and-start/folders.js';
import { draftForCriteria } from '../review-and-start/criteria-draft.js';
import { draftForNewShoot, findNewShoot } from '../review-and-start/new-shoot.js';
import { runName, runProfiles } from './criteria.js';
import { planWorkRequest, type WorkPlan as WorkPlanResult } from '../review-and-start/plan.js';
import type { Db } from '../db/connection.js';
import {
  currentWorkRequest,
  discardDraft,
  recordStarted,
  sameChoicesAsLast,
  saveDraft,
  saveSameAsLastDraft,
} from '../review-and-start/store.js';
import { enqueueJob } from './jobs.js';
import { libraryDb, type LibraryEnv } from './library-db.js';
import { createOpenApiApp } from './openapi.js';
import { jsonBody, withValidationError } from './route-helpers.js';
import {
  ArchiveRestResponse,
  CriteriaDraftRequest,
  NewShootResponse,
  NoCheckedPhotosError,
  NoNewShootError,
  NotReadyError,
  PhotoFoldersResponse,
  StartWorkRequest,
  StartWorkResponse,
  WorkPlan,
  WorkRequest as WorkRequestSchema,
  WorkRequestResponse,
} from './schemas/review-and-start.js';

export const reviewAndStartRoutes = createOpenApiApp<LibraryEnv>();

reviewAndStartRoutes.use('/review-and-start', libraryDb());
reviewAndStartRoutes.use('/review-and-start/*', libraryDb({ writeForMethods: ['PUT', 'DELETE', 'POST'] }));

/** The request a single stage runs: only that capability, the rest of the choices unchanged. */
function forStage(request: WorkRequest, stage: RunStage): WorkRequest {
  if (stage === 'all') return request;
  return { ...request, describe: stage === 'describe', score: stage === 'score' };
}

const getRoute = createRoute({
  method: 'get',
  path: '/review-and-start',
  tags: ['review-and-start'],
  responses: withValidationError({
    200: { description: 'The draft, else the last choices, else the defaults', content: jsonBody(WorkRequestResponse) },
  }),
});

reviewAndStartRoutes.openapi(getRoute, (c) => c.json(currentWorkRequest(c.get('libraryDb')), 200));

const putDraftRoute = createRoute({
  method: 'put',
  path: '/review-and-start/draft',
  tags: ['review-and-start'],
  request: { body: { content: jsonBody(WorkRequestSchema) } },
  responses: withValidationError({
    200: { description: 'Draft kept', content: jsonBody(WorkRequestResponse) },
  }),
});

reviewAndStartRoutes.openapi(putDraftRoute, (c) => {
  const db = c.get('libraryDb');
  saveDraft(db, normalizeWorkRequest(c.req.valid('json')));
  return c.json(currentWorkRequest(db), 200);
});

const deleteDraftRoute = createRoute({
  method: 'delete',
  path: '/review-and-start/draft',
  tags: ['review-and-start'],
  responses: withValidationError({
    200: { description: 'Draft discarded; the request the next visit opens with', content: jsonBody(WorkRequestResponse) },
  }),
});

reviewAndStartRoutes.openapi(deleteDraftRoute, (c) => {
  const db = c.get('libraryDb');
  discardDraft(db);
  return c.json(currentWorkRequest(db), 200);
});

const planRoute = createRoute({
  method: 'post',
  path: '/review-and-start/plan',
  tags: ['review-and-start'],
  request: { body: { content: jsonBody(WorkRequestSchema) } },
  responses: withValidationError({
    200: { description: 'What the request would do, without running it', content: jsonBody(WorkPlan) },
  }),
});

reviewAndStartRoutes.openapi(planRoute, async (c) => {
  const plan = await planWorkRequest(c.get('libraryDb'), normalizeWorkRequest(c.req.valid('json')));
  return c.json(plan, 200);
});

const startRoute = createRoute({
  method: 'post',
  path: '/review-and-start/start',
  tags: ['review-and-start'],
  request: { body: { content: jsonBody(StartWorkRequest) } },
  responses: withValidationError({
    201: { description: 'Started', content: jsonBody(StartWorkResponse) },
    409: { description: 'A chosen capability cannot run', content: jsonBody(NotReadyError) },
  }),
});

/** Start a request as one job once its plan says everything it needs can run; else what cannot. */
export async function startWork(
  db: Db,
  request: WorkRequest,
  stage: RunStage = 'all',
): Promise<{ job: ReturnType<typeof enqueueJob> } | { error: string; code: 'not_ready'; plan: WorkPlanResult }> {
  const plan = await planWorkRequest(db, forStage(request, stage));
  if (!plan.ready) {
    const message = [plan.cull.readiness, plan.describe.readiness, plan.score.readiness].find((r) => !r.ready)?.message;
    return { error: message ?? 'Something this run needs cannot run yet.', code: 'not_ready', plan };
  }
  const { type, metadata } = jobForRequest(request, stage);
  const job = enqueueJob(type, metadata);
  recordStarted(db, request);
  return { job };
}

reviewAndStartRoutes.openapi(startRoute, async (c) => {
  const body = c.req.valid('json');
  const started = await startWork(c.get('libraryDb'), normalizeWorkRequest(body.request), body.stage);
  if ('error' in started) return c.json(started, 409);
  return c.json(started, 201);
});

const foldersRoute = createRoute({
  method: 'get',
  path: '/review-and-start/folders',
  tags: ['review-and-start'],
  responses: withValidationError({
    200: { description: 'Folders that hold photos, with how many', content: jsonBody(PhotoFoldersResponse) },
  }),
});

reviewAndStartRoutes.openapi(foldersRoute, (c) => c.json({ folders: listPhotoFolders(c.get('libraryDb')) }, 200));

const newShootRoute = createRoute({
  method: 'get',
  path: '/review-and-start/new-shoot',
  tags: ['review-and-start'],
  responses: withValidationError({
    200: { description: 'Photos found on sync since the last run', content: jsonBody(NewShootResponse) },
  }),
});

reviewAndStartRoutes.openapi(newShootRoute, (c) =>
  c.json({ shoot: findNewShoot(c.get('libraryDb'))?.shoot ?? null }, 200),
);

const draftNewShootRoute = createRoute({
  method: 'post',
  path: '/review-and-start/new-shoot',
  tags: ['review-and-start'],
  responses: withValidationError({
    200: {
      description: 'Draft kept: the last run\'s choices with the new shoot as the scope',
      content: jsonBody(WorkRequestResponse),
    },
    404: { description: 'No photos were found since the last run', content: jsonBody(NoNewShootError) },
  }),
});

reviewAndStartRoutes.openapi(draftNewShootRoute, (c) => {
  const db = c.get('libraryDb');
  if (!draftForNewShoot(db)) {
    return c.json({ error: 'No new photos were found since the last run.', code: 'no_new_shoot' as const }, 404);
  }
  return c.json(currentWorkRequest(db), 200);
});

const ARCHIVE_REST_SCOPE: WorkScope = { kind: 'all', folder: null, date_filter: null, image_keys: null, label: null };

const archiveRestRoute = createRoute({
  method: 'post',
  path: '/review-and-start/archive-rest/plan',
  tags: ['review-and-start'],
  responses: withValidationError({
    200: { description: 'The last run\'s choices on the whole archive, and what they would do', content: jsonBody(ArchiveRestResponse) },
  }),
});

reviewAndStartRoutes.openapi(archiveRestRoute, async (c) => {
  const request = sameChoicesAsLast(c.get('libraryDb'), ARCHIVE_REST_SCOPE);
  return c.json({ request, plan: await planWorkRequest(c.get('libraryDb'), request) }, 200);
});

const draftArchiveRestRoute = createRoute({
  method: 'post',
  path: '/review-and-start/archive-rest',
  tags: ['review-and-start'],
  responses: withValidationError({
    200: { description: 'Draft kept: the last run\'s choices on the whole archive', content: jsonBody(WorkRequestResponse) },
  }),
});

reviewAndStartRoutes.openapi(draftArchiveRestRoute, (c) => {
  const db = c.get('libraryDb');
  saveSameAsLastDraft(db, ARCHIVE_REST_SCOPE);
  return c.json(currentWorkRequest(db), 200);
});

const draftCriteriaRoute = createRoute({
  method: 'post',
  path: '/review-and-start/draft/criteria',
  tags: ['review-and-start'],
  request: { body: { content: jsonBody(CriteriaDraftRequest) } },
  responses: withValidationError({
    200: {
      description: 'Draft kept: photos already checked, to decide again or run again under the current criteria',
      content: jsonBody(WorkRequestResponse),
    },
    404: { description: 'No photos have been checked', content: jsonBody(NoCheckedPhotosError) },
  }),
});

reviewAndStartRoutes.openapi(draftCriteriaRoute, (c) => {
  const db = c.get('libraryDb');
  const body = c.req.valid('json');
  const choice = { run_id: body.run_id, redecide_only: body.redecide_only, perspective_slug: body.perspective_slug ?? null };
  if (!draftForCriteria(db, choice, runName, runProfiles)) {
    return c.json({ error: 'No photos have been checked yet.', code: 'no_checked_photos' as const }, 404);
  }
  return c.json(currentWorkRequest(db), 200);
});
