/** Review and start API models (`/api/review-and-start*`): the work request, its plan, and folders. */
import { z } from '@hono/zod-openapi';
import { Job } from './jobs.js';

export const WorkScope = z
  .object({
    kind: z.enum(['all', 'folder', 'dates', 'selection']),
    folder: z.string().nullable(),
    /** `'<N>months'` or a four-digit year. */
    date_filter: z.string().nullable(),
    image_keys: z.array(z.string()).nullable(),
    label: z.string().nullable(),
    last_days: z.int().min(1).nullable().optional().openapi({
      description:
        'A selection chosen as the photos taken in the last N days: the run takes them again when it records its photos',
    }),
  })
  .openapi('WorkScope');

export const WorkRequest = z
  .object({
    scope: WorkScope,
    min_rating: z.number().int().nullable(),
    describe: z.boolean(),
    score: z.boolean(),
    /** Null scores through every active perspective. */
    perspective_slugs: z.array(z.string()).nullable(),
    /** A model for this run only; null uses the one set in AI helpers. */
    model: z.object({ provider_id: z.string(), model: z.string().nullable() }).nullable(),
    redo: z.object({ cull: z.boolean(), describe: z.boolean(), score: z.boolean() }),
    max_workers: z.number().int().min(1).max(16),
    backfill_visual_tags: z.boolean(),
    /** Decide again from stored answers under the current criteria: no AI, nothing described or scored. */
    redecide_only: z.boolean().optional(),
    /** Culling profiles chosen for this run only; null uses Criteria's active ones. */
    culling_profiles: z.array(z.string()).nullable().optional(),
    /** How this run combines several culling profiles; null combines them as Criteria does. */
    profiles_combine: z.enum(['any', 'all']).nullable().optional(),
  })
  .openapi('WorkRequest');

export const WorkRequestResponse = z
  .object({
    request: WorkRequest,
    /**
     * Where the request came from: the draft being edited, a draft Fixer made with the last run's
     * choices for photos it offered and not changed since, the last run's choices, or Fixer's defaults.
     */
    source: z.enum(['draft', 'same_as_last', 'last', 'default']),
  })
  .openapi('WorkRequestResponse');

export const PlanReadiness = z
  .object({
    ready: z.boolean(),
    message: z.string().nullable(),
    repair: z.enum(['turn_provider_on', 'ai_helpers', 'criteria']).nullable(),
    provider_id: z.string().nullable(),
  })
  .openapi('PlanReadiness');

export const PlanModel = z
  .object({
    provider_id: z.string().nullable(),
    provider_name: z.string().nullable(),
    model: z.string().nullable(),
    for_this_run: z.boolean(),
  })
  .openapi('PlanModel');

const Counts = { reused: z.number().int(), new: z.number().int() };

export const WorkPlan = z
  .object({
    photos: z.number().int(),
    cull: z.object({
      ...Counts,
      on: z.boolean(),
      /** The culling profiles this run uses, in the order they decide. */
      profiles: z.array(z.object({ slug: z.string(), name: z.string(), version: z.number().int() })),
      /** Every culling profile this run could use; `active` marks Criteria's. */
      choosable: z.array(
        z.object({ slug: z.string(), name: z.string(), version: z.number().int(), active: z.boolean() }),
      ),
      combine: z.enum(['any', 'all']),
      /** The profiles or how they combine differ from Criteria's, for this run only. */
      for_this_run: z.boolean(),
      forecast: z.boolean(),
      /** The Forecast version this run asks, as Criteria shows it; null when the Forecast is off. */
      forecast_version: z.number().int().nullable(),
      model: z.string().nullable(),
      readiness: PlanReadiness,
      redecide_only: z.boolean(),
      /** Photos in scope decided again from stored answers, no AI. */
      redecided: z.number().int(),
      /** Photos in scope whose stored answers are out of date: they need new answers from the AI. */
      answers_needed: z.number().int(),
      /** Photos in scope culling leaves alone in this run: not decided, and nothing else to do on them. */
      left: z.number().int(),
    }),
    describe: z.object({ ...Counts, chosen: z.boolean(), model: PlanModel, readiness: PlanReadiness }),
    score: z.object({
      ...Counts,
      chosen: z.boolean(),
      model: PlanModel,
      perspectives: z.array(z.object({ slug: z.string(), name: z.string() })),
      readiness: PlanReadiness,
    }),
    ready: z.boolean(),
    estimate: z.object({ seconds: z.number().int(), basis: z.enum(['measured', 'typical']) }),
  })
  .openapi('WorkPlan');

export const StartWorkRequest = z
  .object({
    request: WorkRequest,
    /** `all` runs what the request chose; one capability runs only that stage. */
    stage: z.enum(['all', 'cull', 'describe', 'score']).default('all'),
  })
  .openapi('StartWorkRequest');

export const StartWorkResponse = z.object({ job: Job }).openapi('StartWorkResponse');

export const NotReadyError = z
  .object({ error: z.string(), code: z.literal('not_ready'), plan: WorkPlan })
  .openapi('WorkNotReadyError');

export const PhotoFoldersResponse = z
  .object({
    folders: z.array(z.object({ path: z.string(), label: z.string(), photos: z.number().int() })),
  })
  .openapi('PhotoFoldersResponse');

export const NewShoot = z
  .object({
    count: z.number().int(),
    /** When the photos were taken, as Home says it (`Oct 24`, `Oct 22–24`). */
    when: z.string().nullable(),
    first_date: z.string().nullable(),
    last_date: z.string().nullable(),
    folder: z.string().nullable(),
    folder_name: z.string().nullable(),
    found_at: z.string(),
    label: z.string(),
  })
  .openapi('NewShoot');

export const NewShootResponse = z
  .object({
    /** Photos found on sync since the last run, or null when there are none. */
    shoot: NewShoot.nullable(),
  })
  .openapi('NewShootResponse');

export const NoNewShootError = z
  .object({ error: z.string(), code: z.literal('no_new_shoot') })
  .openapi('NoNewShootError');

export const ArchiveRestResponse = z
  .object({
    /** The last run's choices on the whole archive. */
    request: WorkRequest,
    plan: WorkPlan,
  })
  .openapi('ArchiveRestResponse');

export const CriteriaDraftRequest = z
  .object({
    /** The run whose photos to take; null takes the photos checked last. */
    run_id: z.string().nullable(),
    /** Decide again from stored answers, no AI; otherwise run again under the current criteria. */
    redecide_only: z.boolean(),
    /** Score the photos again through this perspective, after its rubric changed. */
    perspective_slug: z.string().nullable().optional(),
  })
  .openapi('CriteriaDraftRequest');

export const NoCheckedPhotosError = z
  .object({ error: z.string(), code: z.literal('no_checked_photos') })
  .openapi('NoCheckedPhotosError');
