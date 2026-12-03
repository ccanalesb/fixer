/**
 * Runs API — what Fixer is doing and has done, in the shape Activity and the
 * results page read. Stop and Resume are the jobs API's cancel and retry.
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
import { Run, RunsListQuery, RunsListResponse } from './schemas/runs.js';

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
