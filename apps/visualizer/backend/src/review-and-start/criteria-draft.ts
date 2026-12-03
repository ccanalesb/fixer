/**
 * A Review and start request for photos already checked, after the criteria changed: decide them again
 * from stored answers (no AI), or run again under the current criteria. Nothing runs until it is started.
 */
import { latestCheckedScope } from '../criteria/made-under.js';
import type { Db } from '../db/connection.js';
import { listRunPhotoKeys } from '../db/library/run-photos.js';
import { DEFAULT_WORK_REQUEST, type WorkRequest } from './request.js';
import { lastStartedRequest, saveDraft } from './store.js';

export interface CriteriaDraftChoice {
  /** The run whose photos to take; null takes the photos checked last. */
  run_id: string | null;
  redecide_only: boolean;
  /** Score these photos again through one perspective, after its rubric changed. */
  perspective_slug: string | null;
}

/**
 * Keeps the draft and returns true; false when there are no photos to take.
 * `runName` names the run as Activity does, for the scope's label.
 */
export function draftForCriteria(
  db: Db,
  choice: CriteriaDraftChoice,
  runName: (jobId: string | null) => string | null,
): boolean {
  const scope = choice.run_id === null ? latestCheckedScope(db) : { job_id: choice.run_id, keys: listRunPhotoKeys(db, choice.run_id) };
  if (scope.keys.length === 0) return false;
  const last = lastStartedRequest(db) ?? DEFAULT_WORK_REQUEST;
  const scoring = choice.perspective_slug !== null && !choice.redecide_only;
  const request: WorkRequest = {
    ...last,
    scope: {
      kind: 'selection',
      folder: null,
      date_filter: null,
      image_keys: [...scope.keys],
      label: runName(scope.job_id) ?? 'Photos already checked',
    },
    min_rating: null,
    describe: false,
    score: scoring,
    perspective_slugs: scoring ? [choice.perspective_slug!] : null,
    redo: { cull: false, describe: false, score: false },
    redecide_only: choice.redecide_only,
  };
  saveDraft(db, request);
  return true;
}
