/**
 * Cull review API — filtered photos list, a photo's decision, Keep and Set aside, user actions.
 */
import { createRoute, z } from '@hono/zod-openapi';
import { config } from '../config.js';
import {
  batchDescribeScoreCompletion,
  buildProfileRowReadout,
  describeScoreCompletion,
  resolveFilteringProfile,
  scoreForecastByQuestion,
} from '../cull/review.js';
import { SCORE_FORECAST_STAGE_KEY } from '../cull/stage-specs.js';
import { readCurrentStages } from '../cull/stages.js';
import { getCurrentPipelineSetting } from '../db/library/cull-pipeline.js';
import { getCullVerdict } from '../db/library/cull-verdicts.js';
import { getCullReviewSummary, listCullReviewPhotos } from '../db/library/cull-review.js';
import {
  countQualityByBucket,
  getLatestQualityRun,
  getQualityPreferences,
  loadQualityResults,
  saveQualityPreferences,
} from '../db/library/cull-quality.js';
import { qualityOutcomeApiShape } from './quality-shape.js';
import { libraryWrite } from '../db/library/write.js';
import { loadCurrentStageAnswers, loadStageAnswersAt } from '../db/library/cull-stages.js';
import { getForecastQuestions } from '../db/library/score-forecast-questions.js';
import { listPerspectives } from '../db/library/scores.js';
import {
  listCullUserActions,
  recordCullUserAction,
  withdrawShouldHaveBeenFiltered,
} from '../db/library/cull-user-actions.js';
import { isSentByHand, userDecision } from '../db/library/sent-by-hand.js';
import { loadPhotoDecision } from '../db/library/photo-decisions.js';
import { decidingCriterion } from '../cull/deciding-criterion.js';
import { ProviderRegistry } from '../providers/registry.js';
import {
  addJobLog,
  createJob,
  getJob,
  getWaitingJobs,
  initJobsDb,
  updateJobField,
} from '../db/jobs/jobs.js';
import type { Db } from '../db/connection.js';
import { AI_WAIT_META_KEY, readAiWait, type AiWait } from '../jobs/interruption.js';
import { transitionJob } from '../jobs/lifecycle.js';
import { RUN_NAME_META_KEY } from '../jobs/handlers/run-scope.js';
import { batchKeysWithSendWork } from '../jobs/handlers/work-keys.js';
import { emitJobEvent } from '../websocket/events.js';
import { clampPagination, errorNotFound } from '../utils/responses.js';
import { libraryDb, type LibraryEnv } from './library-db.js';
import { createOpenApiApp } from './openapi.js';
import { jsonBody, redirectToTrailingSlash, withValidationError } from './route-helpers.js';
import { ErrorBody } from './schemas/errors.js';
import {
  CullQualityPreferencesPatch,
  CullQualityPreferencesResponse,
  CullQualitySummaryResponse,
  CullReviewDetail,
  CullReviewListResponse,
  CullReviewSummaryResponse,
  CullUserActionSchema,
} from './schemas/cull-review.js';
import { compactJobPayload } from './schemas/jobs.js';

export const cullReviewRoutes = createOpenApiApp<LibraryEnv>();

cullReviewRoutes.use('/cull/*', libraryDb({ writeForMethods: ['POST', 'DELETE', 'PUT'] }));
redirectToTrailingSlash(cullReviewRoutes, '/cull');

/** Not catalog image keys — must not match `/cull/photos/{image_key}`. */
const RESERVED_CULL_PHOTO_KEYS = new Set(['keep', 'set-aside']);

function thumbnailUrl(imageKey: string): string {
  return `/api/images/catalog/${encodeURIComponent(imageKey)}/thumbnail`;
}

function pipelineFallbackProfile(db: import('../db/connection.js').Db): string {
  const { config: pipe } = getCurrentPipelineSetting(db);
  return pipe.culling_profiles[0]?.profile_slug ?? 'default';
}

function shapeReviewRow(
  db: import('../db/connection.js').Db,
  row: {
    image_key: string;
    filename: string;
    date_taken: string | null;
    filtered_by: import('../cull/types.js').StageKind | null;
    filtered_by_signal: string | null;
    filtered_by_stage_key: string | null;
    score_forecast_p8: number | null;
  },
  answersByStage: Record<string, Record<string, number[]>>,
  completionByKey: Map<string, import('../db/library/cull-completion.js').DescribeScoreCompletion>,
  sendWorkKeys: Set<string>,
) {
  const profile = resolveFilteringProfile(db, row.filtered_by_stage_key, pipelineFallbackProfile(db));
  const profileBlock = profile
    ? buildProfileRowReadout(profile, profile.definition, profile.rule, answersByStage)
    : { slug: '', name: '', level_sets: [] };
  return {
    image_key: row.image_key,
    filename: row.filename,
    date_taken: row.date_taken,
    filtered_by: row.filtered_by as 'culling_profile' | 'score_forecast' | null,
    filtered_by_signal: row.filtered_by_signal,
    score_forecast_p8: row.score_forecast_p8,
    profile: profileBlock,
    completion: completionByKey.get(row.image_key) ?? 'none',
    needs_send_work: sendWorkKeys.has(row.image_key),
    thumbnail_url: thumbnailUrl(row.image_key),
  };
}

const summaryRoute = createRoute({
  method: 'get',
  path: '/cull/summary',
  tags: ['cull'],
  responses: withValidationError({
    200: { description: 'Cull review header stats', content: jsonBody(CullReviewSummaryResponse) },
  }),
});

cullReviewRoutes.openapi(summaryRoute, (c) => {
  const db = c.get('libraryDb');
  return c.json(getCullReviewSummary(db), 200);
});

const qualitySummaryRoute = createRoute({
  method: 'get',
  path: '/cull/quality',
  tags: ['cull'],
  responses: withValidationError({
    200: { description: 'The latest Cull quality run and the bucket counts of the current outcomes', content: jsonBody(CullQualitySummaryResponse) },
  }),
});

function runPrefs(run: { prefs_json: string }): { cull_type: 'auto' | 'assisted' | 'manual' | null; category: string | null } {
  try {
    const parsed = JSON.parse(run.prefs_json) as { cull_type?: unknown; category?: unknown };
    const cull_type =
      parsed.cull_type === 'auto' || parsed.cull_type === 'assisted' || parsed.cull_type === 'manual'
        ? parsed.cull_type
        : null;
    const category = typeof parsed.category === 'string' ? parsed.category : null;
    return { cull_type, category };
  } catch {
    return { cull_type: null, category: null };
  }
}

cullReviewRoutes.openapi(qualitySummaryRoute, (c) => {
  const db = c.get('libraryDb');
  const run = getLatestQualityRun(db);
  const prefs = getQualityPreferences(db);
  return c.json(
    {
      last_run: run
        ? {
            run_id: run.run_id,
            job_id: run.job_id,
            finished_at: run.finished_at,
            total: run.total,
            skipped: run.skipped,
            median_lap: run.median_lap,
            blur_cut: run.blur_cut,
            soft_cut: run.soft_cut,
            duplicate_groups: run.duplicate_groups,
            selected_count: run.selected_count,
            ...runPrefs(run),
          }
        : null,
      prefs: {
        cull_type: prefs.cull_type,
        category: prefs.category,
        ai_threshold: prefs.ai_threshold,
        ai_threshold_c2t: prefs.ai_threshold_c2t,
      },
      counts: countQualityByBucket(db),
    },
    200,
  );
});

const qualityPreferencesRoute = createRoute({
  method: 'get',
  path: '/cull/quality/preferences',
  tags: ['cull'],
  responses: withValidationError({
    200: { description: "The library's cull preferences", content: jsonBody(CullQualityPreferencesResponse) },
  }),
});

cullReviewRoutes.openapi(qualityPreferencesRoute, (c) => {
  const db = c.get('libraryDb');
  const prefs = getQualityPreferences(db);
  return c.json(
    {
      prefs: {
        cull_type: prefs.cull_type,
        category: prefs.category,
        ai_threshold: prefs.ai_threshold,
        ai_threshold_c2t: prefs.ai_threshold_c2t,
      },
    },
    200,
  );
});

const qualityPreferencesPutRoute = createRoute({
  method: 'put',
  path: '/cull/quality/preferences',
  tags: ['cull'],
  request: { body: { content: jsonBody(CullQualityPreferencesPatch) } },
  responses: withValidationError({
    200: { description: 'Updated cull preferences', content: jsonBody(CullQualityPreferencesResponse) },
  }),
});

cullReviewRoutes.openapi(qualityPreferencesPutRoute, (c) => {
  const db = c.get('libraryDb');
  const patch = c.req.valid('json');
  const next = libraryWrite(db, () => saveQualityPreferences(db, patch));
  return c.json(
    {
      prefs: {
        cull_type: next.cull_type,
        category: next.category,
        ai_threshold: next.ai_threshold,
        ai_threshold_c2t: next.ai_threshold_c2t,
      },
    },
    200,
  );
});

const listRoute = createRoute({
  method: 'get',
  path: '/cull/photos/',
  tags: ['cull'],
  request: {
    query: z.object({
      tab: z.enum(['all', 'culling_profile', 'score_forecast']).optional(),
      limit: z.string().optional(),
      offset: z.string().optional(),
    }),
  },
  responses: withValidationError({
    200: { description: 'Filtered photos for review', content: jsonBody(CullReviewListResponse) },
  }),
});

cullReviewRoutes.openapi(listRoute, (c) => {
  const db = c.get('libraryDb');
  const tab = (c.req.query('tab') ?? 'all') as 'all' | 'culling_profile' | 'score_forecast';
  const { limit, offset } = clampPagination(c.req.query('limit'), c.req.query('offset'), 50);
  const { rows, total } = listCullReviewPhotos(db, tab, limit, offset);
  const { stages } = readCurrentStages(db);
  const keys = rows.map((r) => r.image_key);
  const answers = loadCurrentStageAnswers(db, stages, keys);
  const completionByKey = batchDescribeScoreCompletion(db, keys);
  const sendWorkKeys = batchKeysWithSendWork(db, keys);
  const data = rows.map((r) =>
    shapeReviewRow(db, r, answers.get(r.image_key) ?? {}, completionByKey, sendWorkKeys),
  );
  return c.json({ data, total, limit, offset }, 200);
});

const imageKeysBody = { content: jsonBody(z.object({ image_keys: z.array(z.string()).min(1) }).strict()) };

/** Job metadata: the run describes and scores photos the photographer kept. */
const KEPT_BY_YOU_META_KEY = 'kept_by_you';
const KEPT_PHOTOS_RUN_NAME = 'Photos you kept';

/** Whether a description or score asked for now has a model to answer it. */
async function aiHelperReady(): Promise<boolean> {
  try {
    return await new ProviderRegistry().hasPhotoReadingProvider();
  } catch {
    return false;
  }
}

/** The run that describes and scores photos kept by hand. */
function queueKeptPhotosRun(jobsDb: Db, imageKeys: string[]): string {
  return createJob(jobsDb, 'batch_analyze', {
    image_type: 'catalog',
    image_keys: imageKeys,
    force_describe: false,
    force_score: false,
    [RUN_NAME_META_KEY]: KEPT_PHOTOS_RUN_NAME,
  });
}

/**
 * With no AI helper that reads photos, kept photos join one run that waits for one and
 * then goes on by itself.
 */
function queueKeptPhotosWaitingForAiHelper(jobsDb: Db, imageKeys: string[]): string {
  const existing = getWaitingJobs(jobsDb).find(
    (j) => j.type === 'batch_analyze' && readAiWait(j.metadata)?.reason === 'ai_helper' && j.metadata[KEPT_BY_YOU_META_KEY] === true,
  );
  if (existing) {
    const before = Array.isArray(existing.metadata['image_keys']) ? (existing.metadata['image_keys'] as string[]) : [];
    updateJobField(jobsDb, existing.id, 'metadata', {
      ...existing.metadata,
      image_keys: [...new Set([...before, ...imageKeys])],
    });
    return existing.id;
  }
  const jobId = queueKeptPhotosRun(jobsDb, imageKeys);
  const wait: AiWait = {
    reason: 'ai_helper',
    until: null,
    provider_id: null,
    provider_name: null,
    since: new Date().toISOString(),
  };
  const job = getJob(jobsDb, jobId, { logsLimit: 0 })!;
  updateJobField(jobsDb, jobId, 'metadata', { ...job.metadata, [KEPT_BY_YOU_META_KEY]: true, [AI_WAIT_META_KEY]: wait });
  transitionJob(jobsDb, jobId, 'queue_waiting_for_helper', job.status);
  addJobLog(jobsDb, jobId, 'info', 'Waiting for an AI helper that can read photos');
  return jobId;
}

const keepRoute = createRoute({
  method: 'post',
  path: '/cull/photos/keep',
  tags: ['cull'],
  request: { body: imageKeysBody },
  responses: withValidationError({
    200: {
      description: 'Kept by you, in any AI state',
      content: jsonBody(
        z.object({
          kept: z.array(z.string()),
          job_id: z
            .string()
            .nullable()
            .openapi({ description: 'The describe and score run for photos missing them; it waits when no AI helper reads photos' }),
          waiting_for_ai_helper: z
            .number()
            .int()
            .openapi({ description: 'Photos whose description or score waits until an AI helper can read photos' }),
        }),
      ),
    },
  }),
});

cullReviewRoutes.openapi(keepRoute, async (c) => {
  const db = c.get('libraryDb');
  const keys = [...new Set(c.req.valid('json').image_keys)];
  // A Fixer reject already in Lightroom stays until the photographer removes it from a preview.
  for (const key of keys) {
    if (userDecision(db, key) === 'kept') continue;
    recordCullUserAction(db, key, 'sent_by_hand');
  }
  const workKeys = [...batchKeysWithSendWork(db, keys)];
  let jobId: string | null = null;
  let waiting = 0;
  if (workKeys.length > 0) {
    const ready = await aiHelperReady();
    const jobsDb = initJobsDb(config.VISUALIZER_DB);
    try {
      jobId = ready ? queueKeptPhotosRun(jobsDb, workKeys) : queueKeptPhotosWaitingForAiHelper(jobsDb, workKeys);
      const job = getJob(jobsDb, jobId);
      if (job) emitJobEvent(ready ? 'job_created' : 'job_updated', compactJobPayload(job as unknown as Record<string, unknown>) as never);
    } finally {
      jobsDb.close();
    }
    if (!ready) waiting = workKeys.length;
  }
  return c.json({ kept: keys, job_id: jobId, waiting_for_ai_helper: waiting }, 200);
});

const setAsideRoute = createRoute({
  method: 'post',
  path: '/cull/photos/set-aside',
  tags: ['cull'],
  request: { body: imageKeysBody },
  responses: withValidationError({
    200: {
      description: 'Set aside by you; nothing is written to Lightroom',
      content: jsonBody(z.object({ set_aside: z.array(z.string()) })),
    },
  }),
});

cullReviewRoutes.openapi(setAsideRoute, (c) => {
  const db = c.get('libraryDb');
  const keys = [...new Set(c.req.valid('json').image_keys)];
  for (const key of keys) {
    if (userDecision(db, key) !== 'set_aside') recordCullUserAction(db, key, 'set_aside_by_hand');
  }
  return c.json({ set_aside: keys }, 200);
});

const detailRoute = createRoute({
  method: 'get',
  path: '/cull/photos/{image_key}',
  tags: ['cull'],
  request: { params: z.object({ image_key: z.string() }) },
  responses: withValidationError({
    200: { description: "One photo's decision, in any culling state", content: jsonBody(CullReviewDetail) },
    404: { description: 'Not found', content: jsonBody(ErrorBody) },
  }),
});

cullReviewRoutes.openapi(detailRoute, (c) => {
  const db = c.get('libraryDb');
  const imageKey = c.req.param('image_key');
  if (RESERVED_CULL_PHOTO_KEYS.has(imageKey)) return errorNotFound(c, 'image');
  const image = db.prepare('SELECT filename FROM images WHERE key = ?').get(imageKey) as { filename: string } | undefined;
  const v = getCullVerdict(db, imageKey);
  if (!image && !v) return errorNotFound(c, 'image');
  const { pipeline: pipe, stages } = readCurrentStages(db);
  // The answers the photo was decided with; a decision made before verdicts named their stage versions reads the current ones.
  const answers = v
    ? { ...loadCurrentStageAnswers(db, stages, [imageKey]).get(imageKey), ...loadStageAnswersAt(db, imageKey, v.stage_version_ids) }
    : {};
  const profile = v ? resolveFilteringProfile(db, v.filtered_by_stage_key, pipelineFallbackProfile(db)) : null;
  const profileBlock = profile
    ? buildProfileRowReadout(profile, profile.definition, profile.rule, answers)
    : { slug: '', name: '', level_sets: [] };
  const sfAnswers = answers[SCORE_FORECAST_STAGE_KEY] ?? {};
  const actions = listCullUserActions(db, imageKey).map((a) => ({ action: a.action, acted_at: a.acted_at }));
  const sentByHand = isSentByHand(db, imageKey);
  const needs_send_work = batchKeysWithSendWork(db, [imageKey]).has(imageKey);
  const qualityRow = loadQualityResults(db, [imageKey]).get(imageKey);
  return c.json(
    {
      image_key: imageKey,
      filename: image?.filename ?? imageKey,
      filtered_by: v?.filtered_by ?? null,
      filtered_by_signal: v?.filtered_by_signal ?? null,
      score_forecast_p8: v?.score_forecast_p8 ?? null,
      profile: profileBlock,
      score_forecast: scoreForecastByQuestion(
        sfAnswers,
        pipe.config.score_forecast,
        getForecastQuestions(db).questions,
        Object.fromEntries(listPerspectives(db).map((p) => [p.slug, p.display_name])),
      ),
      user_actions: actions,
      completion: describeScoreCompletion(db, imageKey),
      needs_send_work,
      sent_by_hand: sentByHand,
      verdict: v?.verdict ?? ('none' as const),
      ...loadPhotoDecision(db, imageKey),
      criterion: v ? decidingCriterion(db, v) : null,
      quality: qualityRow ? qualityOutcomeApiShape(qualityRow) : null,
    },
    200,
  );
});

const actionRoute = createRoute({
  method: 'post',
  path: '/cull/photos/{image_key}/actions',
  tags: ['cull'],
  request: {
    params: z.object({ image_key: z.string() }),
    body: { content: jsonBody(z.object({ action: CullUserActionSchema }).strict()) },
  },
  responses: withValidationError({
    200: {
      description: 'Recorded',
      content: jsonBody(z.object({ ok: z.literal(true), verdict: z.string(), user_action: CullUserActionSchema })),
    },
  }),
});

cullReviewRoutes.openapi(actionRoute, async (c) => {
  const db = c.get('libraryDb');
  const imageKey = c.req.param('image_key');
  const { action } = c.req.valid('json');
  recordCullUserAction(db, imageKey, action);
  const v = getCullVerdict(db, imageKey);
  return c.json({ ok: true as const, verdict: v?.verdict ?? 'none', user_action: action }, 200);
});

const withdrawActionRoute = createRoute({
  method: 'delete',
  path: '/cull/photos/{image_key}/actions/{action}',
  tags: ['cull'],
  request: {
    params: z.object({ image_key: z.string(), action: z.enum(['should_have_been_filtered']) }),
  },
  responses: withValidationError({
    200: {
      description: 'Withdrawn',
      content: jsonBody(z.object({ ok: z.literal(true), removed: z.number().int() })),
    },
  }),
});

cullReviewRoutes.openapi(withdrawActionRoute, async (c) => {
  const db = c.get('libraryDb');
  const { image_key: imageKey } = c.req.valid('param');
  const removed = withdrawShouldHaveBeenFiltered(db, imageKey);
  return c.json({ ok: true as const, removed }, 200);
});
