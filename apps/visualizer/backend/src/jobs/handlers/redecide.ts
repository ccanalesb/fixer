/**
 * `batch_redecide_cull_verdicts_from_stored_answers` — threshold/profile rule changes, no model.
 */
import { redecideAllPhotos, RedecideCancelled } from '../../cull/redecide.js';
import { readRunProfileChoice } from '../../cull/run-pipeline.js';
import type { Db } from '../../db/connection.js';
import { createJob, getPendingJobs } from '../../db/jobs/jobs.js';
import type { JobRunner } from '../runner.js';
import {
  asMetadata,
  failureSeverityFromError,
  readIntOrNull,
  resolveDateWindow,
  resolveFolderScope,
  resolveLibraryDbOrFail,
  selectCatalogKeys,
  withLibraryDb,
} from './common.js';
import { noteRunPhotos, RUN_NAME_META_KEY } from './run-scope.js';

export const BATCH_REDECIDE_JOB_TYPE = 'batch_redecide_cull_verdicts_from_stored_answers';

/** The photos a re-decide from Review and start is about; null for one queued on its own, over every decided photo. */
function redecideScope(db: Db, metadata: Record<string, unknown>): string[] | null {
  const chosen = Array.isArray(metadata['image_keys']) ? metadata['image_keys'].map(String) : null;
  if (!metadata['whole_scope']) return chosen;
  const { months, year } = resolveDateWindow(metadata);
  const keys = selectCatalogKeys(db, {
    months,
    year,
    minRating: readIntOrNull(metadata['min_rating']),
    folder: resolveFolderScope(metadata),
    undescribedOnly: false,
    excludeVoidSubstance: true,
  }).map(([k]) => k);
  if (!chosen) return keys;
  const only = new Set(chosen);
  return keys.filter((k) => only.has(k));
}

export async function handleBatchRedecideCullVerdicts(
  runner: JobRunner,
  jobId: string,
  rawMetadata: unknown,
): Promise<void> {
  const metadata = asMetadata(rawMetadata);
  try {
    const dbPath = resolveLibraryDbOrFail(runner, jobId);
    if (dbPath === null) return;
    await withLibraryDb(dbPath, async (db) => {
      const scope = redecideScope(db, metadata);
      try {
        const result = await redecideAllPhotos(db, {
          isCancelled: () => runner.isCancelled(jobId),
          onProgress: (pct, message) => runner.updateProgress(jobId, pct, message),
          imageKeys: scope ?? undefined,
          choice: readRunProfileChoice(metadata),
          jobId,
          onPhotos: (keys) => noteRunPhotos(runner, jobId, db, scope ?? keys, keys),
        });
        runner.log(
          jobId,
          'info',
          `[redecide] status=complete total=${result.total} changed=${result.changed} ` +
            `filtered_profile=${result.filtered_by_culling_profile} filtered_score_forecast=${result.filtered_by_score_forecast} ` +
            `pending=${result.pending} passed=${result.passed} sent_by_hand_passed=${result.sent_by_hand_passed} ` +
            `duration_s=${result.durations_s.redecide}`,
        );
        // Nothing is written to Lightroom here: the results page offers the write, after a preview.
        runner.completeJob(jobId, result);
      } catch (e) {
        if (e instanceof RedecideCancelled) {
          runner.finalizeCancelled(jobId);
          return;
        }
        throw e;
      }
    });
  } catch (e) {
    runner.failJob(jobId, e instanceof Error ? e.message : String(e), failureSeverityFromError(e));
  }
}

/** What a re-decide queued on its own is called: it is about every photo Fixer has decided. */
export const EVERY_DECIDED_PHOTO_RUN_NAME = 'Every decided photo';

/** Queue a re-decide run unless one is already pending. */
export function enqueueRedecideCullVerdicts(jobsDb: Db, reason: string): string | null {
  const pending = getPendingJobs(jobsDb).filter((j) => j.type === BATCH_REDECIDE_JOB_TYPE);
  if (pending.length > 0) return null;
  return createJob(jobsDb, BATCH_REDECIDE_JOB_TYPE, { reason, [RUN_NAME_META_KEY]: EVERY_DECIDED_PHOTO_RUN_NAME });
}
