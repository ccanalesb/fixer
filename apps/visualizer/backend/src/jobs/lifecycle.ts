/**
 * The job lifecycle: every status a job can move to, and from which statuses.
 *
 * The runner, the processor, the cull-review queue and the cancel/retry/wait-for-limit
 * transitions change a job's status only through `transitionJob`, naming the event that
 * happened. The table below is the whole state machine: an event whose source status is not
 * listed is refused, not written.
 */
import type { Db } from '../db/connection.js';
import { updateJobStatus } from '../db/jobs/jobs.js';
import { ACTIVE_STATUSES, RETRYABLE_STATUSES, type JobStatus } from './status.js';

export type JobLifecycleEvent =
  | 'start'
  | 'progress'
  | 'clip_download'
  | 'complete'
  | 'fail'
  | 'interrupt_pause'
  | 'interrupt_wait'
  | 'wait_for_limit'
  | 'wait_for_culling_model'
  | 'wait_for_reading'
  | 'queue_waiting_for_helper'
  | 'yield_to_run'
  | 'release_wait'
  | 'cancel'
  | 'retry'
  | 'cancel_finalize'
  | 'recover_resume'
  | 'recover_fail';

export interface LifecycleRule {
  /** Statuses the job may be in when the event happens. */
  from: readonly JobStatus[];
  /** The status the job is in afterwards. */
  to: JobStatus;
}

const active = [...ACTIVE_STATUSES];
const retryable = [...RETRYABLE_STATUSES];

export const JOB_TRANSITIONS: Record<JobLifecycleEvent, LifecycleRule> = {
  /** A queued job is picked up by the runner. */
  start: { from: ['pending'], to: 'running' },
  /** Progress moves stay on a running job. */
  progress: { from: ['running'], to: 'running' },
  clip_download: { from: ['running'], to: 'running' },
  /** The handler finished its work. */
  complete: { from: ['running'], to: 'completed' },
  /** The handler stopped on an error it does not pause on. */
  fail: { from: ['running'], to: 'failed' },
  /** An AI helper failed and the photographer decides how to go on. */
  interrupt_pause: { from: ['running'], to: 'paused' },
  /** A limit that resets soon: the job waits by itself. */
  interrupt_wait: { from: ['running'], to: 'waiting' },
  /** A paused run chooses to wait for its limit instead. */
  wait_for_limit: { from: ['paused'], to: 'waiting' },
  /** The run waits for its Decide model to finish preparing on this Mac. */
  wait_for_culling_model: { from: ['running'], to: 'waiting' },
  /** The run waits for Fixer to finish reading the archive's files. */
  wait_for_reading: { from: ['running'], to: 'waiting' },
  /** Kept photos queue to wait for an AI helper that can read them. */
  queue_waiting_for_helper: { from: ['pending'], to: 'waiting' },
  /** Archive preparation gives way to a photo run queued behind it. */
  yield_to_run: { from: ['running'], to: 'pending' },
  /** A wait is over; the job goes back to the queue. */
  release_wait: { from: ['waiting'], to: 'pending' },
  /** The user cancels a job that still has work to do. */
  cancel: { from: active, to: 'cancelled' },
  /** The user retries a job that stopped or paused. */
  retry: { from: retryable, to: 'pending' },
  /** A cooperative cancel is settled on a job the worker was still running. */
  cancel_finalize: { from: ['running'], to: 'cancelled' },
  /** A job left running by a restart, re-queued because it has a checkpoint. */
  recover_resume: { from: ['running'], to: 'pending' },
  /** A job left running by a restart, failed because it has no checkpoint. */
  recover_fail: { from: ['running'], to: 'failed' },
};

/** Whether a job in `status` can take `event`. */
export function canTransition(event: JobLifecycleEvent, status: JobStatus): boolean {
  return JOB_TRANSITIONS[event].from.includes(status);
}

/**
 * Apply `event` to the job: `updateJobStatus` to the rule's target, with optional progress and
 * step. Returns false, writing nothing, when the job is not in a status the event starts from.
 */
export function transitionJob(
  db: Db,
  jobId: string,
  event: JobLifecycleEvent,
  status: JobStatus,
  opts: { progress?: number | null; currentStep?: string | null } = {},
): boolean {
  if (!canTransition(event, status)) return false;
  updateJobStatus(db, jobId, JOB_TRANSITIONS[event].to, opts);
  return true;
}
