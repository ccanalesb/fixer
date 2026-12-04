/**
 * Runs API — what Fixer is doing and has done, in the shape Activity and the
 * results page read. Stop, Resume and Retry are the jobs API's cancel and retry; a
 * paused run can also wait for its limit to reset, or switch model for this run.
 */
import { createRoute, z } from '@hono/zod-openapi';
import { existsSync } from 'node:fs';
import { config } from '../config.js';
import { openLibraryDb, type Db } from '../db/connection.js';
import { getJob, initJobsDb, listFollowUpJobs, listRunJobs } from '../db/jobs/jobs.js';
import { resolveOpenLibraryPaths } from '../open-library.js';
import { buildRunView } from '../runs/run-view.js';
import { paginatedBody } from '../utils/responses.js';
import { createOpenApiApp } from './openapi.js';
import { jsonBody, withValidationError } from './route-helpers.js';
import { ErrorBody } from './schemas/errors.js';
import { Run, RunSwitchModelBody, RunsListQuery, RunsListResponse } from './schemas/runs.js';
import { compactJobPayload } from './schemas/jobs.js';
import { transitionSwitchModel, transitionWaitForLimit } from '../jobs/transitions.js';
import { ProviderRegistry } from '../providers/registry.js';
import { emitJobEvent } from '../websocket/events.js';

export const runsRoutes = createOpenApiApp();

/** The open library, read-only, or null when there is none yet. */
function withOptionalLibraryDb<T>(fn: (db: Db | null) => T): T {
  let path: string | null = null;
  try {
    path = resolveOpenLibraryPaths().libraryDbPath;
  } catch {
    path = null;
  }
  if (!path || !existsSync(path)) return fn(null);
  const db = openLibraryDb(path, { readonly: true });
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

function withJobsDb<T>(fn: (db: Db) => T): T {
  const db = initJobsDb(config.VISUALIZER_DB);
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

const toInt = (raw: string | undefined, fallback: number): number =>
  raw !== undefined && /^\s*[+-]?\d+\s*$/.test(raw) ? Number.parseInt(raw.trim(), 10) : fallback;

const listRoute = createRoute({
  method: 'get',
  path: '/runs/',
  tags: ['runs'],
  request: { query: RunsListQuery },
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(RunsListResponse) },
  }),
});

runsRoutes.openapi(listRoute, (c) => {
  const q = c.req.valid('query');
  const limit = Math.max(1, Math.min(toInt(q.limit, 50), 200));
  const offset = Math.max(0, toInt(q.offset, 0));
  return withJobsDb((jobsDb) =>
    withOptionalLibraryDb((libDb) => {
      const { jobs, total } = listRunJobs(jobsDb, { active: q.state !== 'past', limit, offset });
      const data = jobs.map((job) =>
        buildRunView(job, { libraryDb: libDb, followUps: listFollowUpJobs(jobsDb, job.id) }),
      );
      return c.json(paginatedBody(data, total, offset, limit), 200);
    }),
  );
});

const detailRoute = createRoute({
  method: 'get',
  path: '/runs/{run_id}',
  tags: ['runs'],
  request: { params: z.object({ run_id: z.string() }) },
  responses: withValidationError({
    200: { description: 'OK', content: jsonBody(Run) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
  }),
});

runsRoutes.openapi(detailRoute, (c) => {
  const runId = c.req.valid('param').run_id;
  return withJobsDb((jobsDb) => {
    const job = getJob(jobsDb, runId, { logsLimit: 0 });
    if (!job) return c.json({ error: 'Run not found' }, 404);
    return withOptionalLibraryDb((libDb) =>
      c.json(
        buildRunView(job, { libraryDb: libDb, followUps: listFollowUpJobs(jobsDb, job.id), detail: true }),
        200,
      ),
    );
  });
});

/** Broadcast a run's new state and answer with its view. */
function settledRun(jobsDb: Db, runId: string): z.infer<typeof Run> | null {
  const job = getJob(jobsDb, runId);
  if (!job) return null;
  emitJobEvent('job_updated', compactJobPayload(job as unknown as Record<string, unknown>) as never);
  return withOptionalLibraryDb((libDb) =>
    buildRunView(job, { libraryDb: libDb, followUps: listFollowUpJobs(jobsDb, job.id), detail: true }),
  );
}

const waitForLimitRoute = createRoute({
  method: 'post',
  path: '/runs/{run_id}/wait-for-limit',
  tags: ['runs'],
  summary: 'Retry when the limit resets',
  request: { params: z.object({ run_id: z.string() }) },
  responses: withValidationError({
    200: { description: 'The run waits and goes on by itself', content: jsonBody(Run) },
    400: { description: 'Not paused on a limit', content: jsonBody(ErrorBody) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
  }),
});

runsRoutes.openapi(waitForLimitRoute, (c) => {
  const runId = c.req.valid('param').run_id;
  return withJobsDb((jobsDb) => {
    const outcome = transitionWaitForLimit(jobsDb, runId);
    if (outcome.job === null) return c.json({ error: 'Run not found' }, 404);
    if (outcome.edge === 'invalid') return c.json({ error: outcome.reason ?? 'Cannot wait' }, 400);
    return c.json(settledRun(jobsDb, runId)!, 200);
  });
});

const switchModelRoute = createRoute({
  method: 'post',
  path: '/runs/{run_id}/switch-model',
  tags: ['runs'],
  summary: 'Switch model for this run, and continue it',
  request: { params: z.object({ run_id: z.string() }), body: { content: jsonBody(RunSwitchModelBody) } },
  responses: withValidationError({
    200: { description: 'The run continues with the model', content: jsonBody(Run) },
    400: { description: 'The run cannot switch model', content: jsonBody(ErrorBody) },
    404: { description: 'Not Found', content: jsonBody(ErrorBody) },
    409: { description: 'Photos may not be sent to that provider yet', content: jsonBody(ErrorBody) },
  }),
});

runsRoutes.openapi(switchModelRoute, (c) => {
  const runId = c.req.valid('param').run_id;
  const { provider_id: providerId, model } = c.req.valid('json');
  const registry = new ProviderRegistry();
  if (!registry.hasProvider(providerId)) return c.json({ error: `Unknown provider: ${providerId}` }, 400);
  if (registry.needsPhotoConsent(providerId)) {
    const name = registry.providerConfig(providerId)?.name ?? providerId;
    return c.json({ error: `Agree to send photos to ${name} first` }, 409);
  }
  return withJobsDb((jobsDb) => {
    const outcome = transitionSwitchModel(jobsDb, runId, providerId, model);
    if (outcome.job === null) return c.json({ error: 'Run not found' }, 404);
    if (outcome.edge === 'invalid') return c.json({ error: outcome.reason ?? 'Cannot switch model' }, 400);
    return c.json(settledRun(jobsDb, runId)!, 200);
  });
});
