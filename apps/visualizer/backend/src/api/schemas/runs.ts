/**
 * Runs API models: a run is a top-level job as the photographer follows it.
 */
import { z } from '@hono/zod-openapi';
import { CriteriaMadeUnder } from './criteria.js';
import { PaginationMeta } from './pagination.js';
import { RUN_STATUSES } from '../../runs/run-view.js';
import { AI_FAILURE_LAYERS } from '../../providers/ai-failure.js';
import { AI_WAIT_REASONS } from '../../jobs/interruption.js';
import { STAGE_KINDS } from '../../cull/types.js';

export const RunStatus = z.enum(RUN_STATUSES).openapi('RunStatus');

export const AiFailureLayer = z.enum(AI_FAILURE_LAYERS).openapi('AiFailureLayer');

/** Why a paused run paused. */
export const RunPause = z
  .object({
    layer: AiFailureLayer,
    message: z.string(),
    provider_id: z.string().nullable(),
    provider_name: z.string().nullable(),
    model: z.string().nullable(),
    detail: z.string(),
    resets_at: z.string().nullable(),
    paused_at: z.string(),
    /** The culling stage whose model failed; null for the describe and score model. */
    stage: z.enum(STAGE_KINDS).nullable().optional(),
  })
  .openapi('RunPause');

/**
 * What a waiting run waits for: a limit to reset, an AI helper that can read photos, its culling
 * model, or Fixer to finish reading the archive's files before it records its photos.
 */
export const RunWait = z
  .object({
    reason: z.enum(AI_WAIT_REASONS),
    until: z.string().nullable(),
    provider_id: z.string().nullable(),
    provider_name: z.string().nullable(),
    /** For the culling model: the model still being prepared on this Mac. */
    model: z.string().nullable().optional(),
    /** For reading: the archive's photos found so far. */
    found: z.int().nullable().optional(),
    since: z.string(),
  })
  .openapi('RunWait');

export const RunSummary = z
  .object({
    photos: z.int().openapi({ description: 'The photos the run is about: its scope' }),
    checked: z.int().nullable().openapi({
      description: 'Of them, the ones it checked; the rest were already done. Null on a run that did not record it',
    }),
    kept: z.int(),
    set_aside: z.int(),
    /** Null when not worked out: a finished describe or score run in a list. */
    to_do: z.int().nullable(),
    kept_to_do: z.int().nullable().openapi({
      description: 'Of to_do, the photos the run kept that still miss what it makes. Null with to_do',
    }),
  })
  .openapi('RunSummary');

export const RunFollowUp = z
  .object({ id: z.string(), type: z.string(), status: RunStatus })
  .openapi('RunFollowUp');

export const Run = z
  .object({
    id: z.string(),
    type: z.string(),
    name: z.string().nullable(),
    status: RunStatus,
    progress: z.int(),
    current_step: z.string().nullable(),
    error: z.string().nullable(),
    created_at: z.string(),
    started_at: z.string().nullable(),
    completed_at: z.string().nullable(),
    resumed_after_restart_at: z.string().nullable(),
    source_unavailable_path: z.string().nullable(),
    provider_id: z.string().nullable(),
    provider_model: z.string().nullable(),
    photo_run: z.boolean(),
    decides: z.boolean().openapi({
      description: 'Whether the run keeps or sets aside its photos: its Decide stages are on, or it re-decides',
    }),
    summary: RunSummary.nullable(),
    criteria: CriteriaMadeUnder.nullable().openapi({
      description: "On a run's own page, for a run that decides photos: the criteria they were decided under",
    }),
    culling_profiles: z
      .object({
        names: z.array(z.string()),
        combine: z.enum(['any', 'all']),
        chosen_for_run: z.boolean().openapi({ description: 'Chosen in Review and start for this run only' }),
      })
      .nullable()
      .openapi({ description: "On a run's own page: the Decide profiles the run uses; null when it runs none" }),
    follow_ups: z.array(RunFollowUp),
    pause: RunPause.nullable(),
    wait: RunWait.nullable(),
    /** For a run that stopped on a problem: the AI layer that failed, when it was one. */
    problem: RunPause.nullable(),
    preparation: z
      .object({
        prepared: z.int(),
        photos: z.int(),
        archive_prepared: z.int(),
        archive_photos: z.int(),
        reading: z.boolean().openapi({
          description: "Fixer is still reading the archive's files: photos and archive_photos are the ones found so far",
        }),
      })
      .nullable()
      .openapi({
        description:
          "On a run's own page while the archive is first prepared: how many of its photos, and of the archive, are prepared",
      }),
  })
  .openapi('Run');

export const RunSwitchModelBody = z
  .object({ provider_id: z.string().min(1), model: z.string().min(1) })
  .openapi('RunSwitchModelBody');

export const RunsListResponse = z
  .object({
    total: z.int(),
    data: z.array(Run),
    pagination: PaginationMeta,
  })
  .openapi('RunsListResponse');

export const RunsListQuery = z.object({
  state: z.enum(['active', 'past']).optional(),
  limit: z.string().optional(),
  offset: z.string().optional(),
});
