/**
 * Criteria API: culling profiles, the Forecast and perspectives on one page, each saved the same way as a
 * new version that applies from the next run, and the effect of a draft before it is saved.
 */
import { createRoute, z } from '@hono/zod-openapi';
import { config } from '../config.js';
import { CRITERION_KINDS, type CriterionKind } from '../criteria/content.js';
import { criteriaEffect } from '../criteria/effect.js';
import { latestCheckedScope } from '../criteria/made-under.js';
import { criteriaOverview, criterionHistory } from '../criteria/overview.js';
import { saveCriteriaDraft, validateCriteriaDraft, type CriteriaDraft } from '../criteria/save.js';
import { readRunProfileChoice, type RunProfileChoice } from '../cull/run-pipeline.js';
import type { Db } from '../db/connection.js';
import { getJob, initJobsDb } from '../db/jobs/jobs.js';
import { RUN_NAME_META_KEY } from '../jobs/handlers/run-scope.js';
import { libraryDb, type LibraryEnv } from './library-db.js';
import { createOpenApiApp } from './openapi.js';
import { jsonBody, withValidationError } from './route-helpers.js';
import { ErrorBody } from './schemas/errors.js';
import {
  CriteriaEffectRequest,
  CriteriaEffectResponse,
  CriteriaOverview,
  CriteriaValidationError,
  CriterionHistory,
  SaveCriteriaRequest,
  SaveCriteriaResponse,
} from './schemas/criteria.js';

export const criteriaRoutes = createOpenApiApp<LibraryEnv>();

criteriaRoutes.use('/criteria', libraryDb());
criteriaRoutes.use('/criteria/*', libraryDb({ writeForMethods: ['POST'] }));

function runMetadata(jobId: string | null): Record<string, unknown> {
  if (jobId === null) return {};
  const jobs = initJobsDb(config.VISUALIZER_DB);
  try {
    return getJob(jobs, jobId)?.metadata ?? {};
  } finally {
    jobs.close();
  }
}

/** The run's name as Activity shows it, or null when it has none or no run is given. */
export function runName(jobId: string | null): string | null {
  const name = runMetadata(jobId)[RUN_NAME_META_KEY];
  return typeof name === 'string' && name.trim() !== '' ? name : null;
}

/** The culling profiles the run chose for itself; none chosen when no run is given. */
export function runProfiles(jobId: string | null): RunProfileChoice {
  return readRunProfileChoice(runMetadata(jobId));
}

const overviewRoute = createRoute({
  method: 'get',
  path: '/criteria',
  tags: ['criteria'],
  responses: withValidationError({
    200: { description: 'Every criterion at its current version, and the photos already checked', content: jsonBody(CriteriaOverview) },
  }),
});

criteriaRoutes.openapi(overviewRoute, (c) => {
  const overview = criteriaOverview(c.get('libraryDb'));
  return c.json({ ...overview, checked: { ...overview.checked, name: runName(overview.checked.job_id) } }, 200);
});

const historyRoute = createRoute({
  method: 'get',
  path: '/criteria/history/{kind}/{subject}',
  tags: ['criteria'],
  request: { params: z.object({ kind: z.enum(CRITERION_KINDS), subject: z.string() }) },
  responses: withValidationError({
    200: { description: 'Every version, newest first', content: jsonBody(CriterionHistory) },
    404: { description: 'No such criterion', content: jsonBody(ErrorBody) },
  }),
});

criteriaRoutes.openapi(historyRoute, (c) => {
  const { kind, subject } = c.req.valid('param');
  const history = criterionHistory(c.get('libraryDb'), kind as CriterionKind, subject);
  if (!history) return c.json({ error: 'resource not found' }, 404);
  return c.json(history, 200);
});

function problems(db: Db, draft: CriteriaDraft) {
  const errors = validateCriteriaDraft(db, draft);
  return errors.length ? { error: errors.map((e) => e.message).join('; '), validation_errors: errors } : null;
}

const effectRoute = createRoute({
  method: 'post',
  path: '/criteria/effect',
  tags: ['criteria'],
  request: { body: { content: jsonBody(CriteriaEffectRequest) } },
  responses: withValidationError({
    200: { description: 'What the draft would do to photos already checked; nothing is saved', content: jsonBody(CriteriaEffectResponse) },
    400: { description: 'The draft cannot be saved', content: jsonBody(CriteriaValidationError) },
  }),
});

criteriaRoutes.openapi(effectRoute, (c) => {
  const db = c.get('libraryDb');
  const { draft } = c.req.valid('json');
  const invalid = problems(db, draft);
  if (invalid) return c.json(invalid, 400);
  const scope = latestCheckedScope(db);
  const effect = criteriaEffect(db, draft, scope.keys);
  return c.json(
    {
      scope: { job_id: scope.job_id, name: runName(scope.job_id), photos: effect.photos },
      instant: effect.instant,
      answers_needed: effect.answers_needed,
      scores_needed: effect.scores_needed,
      estimate: effect.estimate,
      forecast_questions: effect.forecast_questions,
      with_forecast_update: effect.with_forecast_update,
    },
    200,
  );
});

const saveRoute = createRoute({
  method: 'post',
  path: '/criteria/save',
  tags: ['criteria'],
  request: { body: { content: jsonBody(SaveCriteriaRequest) } },
  responses: withValidationError({
    200: { description: 'Saved; it applies from the next run', content: jsonBody(SaveCriteriaResponse) },
    400: { description: 'The draft cannot be saved', content: jsonBody(CriteriaValidationError) },
  }),
});

criteriaRoutes.openapi(saveRoute, (c) => {
  const db = c.get('libraryDb');
  const { draft, note, update_forecast } = c.req.valid('json');
  const invalid = problems(db, draft);
  if (invalid) return c.json(invalid, 400);
  return c.json(saveCriteriaDraft(db, draft, { note, updateForecast: update_forecast }), 200);
});
