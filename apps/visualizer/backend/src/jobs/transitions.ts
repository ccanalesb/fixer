/**
 * Pure job status transitions — no HTTP dependencies.
 *
 * Kept separate from the route because the transition rules are the part with
 * edges: cancelling an already-cancelled job is a *noop*, not an error, but it
 * still has to re-signal the runner, because the first cancel may have landed
 * while the worker was mid-step and never took effect.
 */
import type { Db } from '../db/connection.js';
import {
  addJobLog,
  getJob,
  updateJobField,
  updateJobStatus,
  type JobRow,
} from '../db/jobs/jobs.js';
import {
  AI_PAUSE_META_KEY,
  AI_PROBLEM_META_KEY,
  AI_WAIT_META_KEY,
  DEFAULT_LIMIT_WAIT_SECONDS,
  readAiPause,
  type AiWait,
} from './interruption.js';

export const CANCELLABLE_STATUSES = new Set(['running', 'pending', 'paused', 'waiting']);
export const TERMINAL_CANCEL_STATUSES = new Set(['cancelled', 'completed', 'failed']);
/** Retry on a paused or waiting run continues it now. */
export const RETRYABLE_STATUSES = new Set(['failed', 'cancelled', 'paused', 'waiting']);

const CANCEL_LOG_MESSAGE = 'Cancel requested via API';
const RETRY_LOG_MESSAGE = 'Job queued for retry';

export type TransitionEdge = 'cancelled' | 'noop' | 'invalid' | 'retried' | 'waiting';

export interface Outcome {
  edge: TransitionEdge;
  job: JobRow | null;
  reason?: string | null;
  shouldSignalCancel?: boolean;
}

export function canCancel(job: JobRow): boolean {
  return CANCELLABLE_STATUSES.has(job.status);
}

export function canRetry(job: JobRow): boolean {
  return RETRYABLE_STATUSES.has(job.status);
}

export function transitionCancel(db: Db, jobId: string): Outcome {
  const job = getJob(db, jobId);
  if (!job) return { edge: 'invalid', job: null, reason: 'Job not found' };

  const { status } = job;

  if (CANCELLABLE_STATUSES.has(status)) {
    updateJobStatus(db, jobId, 'cancelled');
    addJobLog(db, jobId, 'info', CANCEL_LOG_MESSAGE);
    return {
      edge: 'cancelled',
      job: getJob(db, jobId),
      // Only a *running* job has a worker to interrupt.
      shouldSignalCancel: status === 'running',
    };
  }

  if (TERMINAL_CANCEL_STATUSES.has(status)) {
    return {
      edge: 'noop',
      job,
      reason: `Job is already ${status}`,
      // Re-signal an already-cancelled job: the earlier cancel may have been
      // recorded while the worker was mid-step and never actually stopped it.
      shouldSignalCancel: status === 'cancelled',
    };
  }

  // Unreachable for the known status set, since cancellable plus terminal covers
  // all of them. Kept as a guard against a status the DB grows later.
  return { edge: 'invalid', job, reason: `Cannot cancel job in status '${status}'` };
}

export function transitionRetry(db: Db, jobId: string): Outcome {
  const job = getJob(db, jobId);
  if (!job) return { edge: 'invalid', job: null, reason: 'Job not found' };

  if (!RETRYABLE_STATUSES.has(job.status)) {
    return { edge: 'invalid', job, reason: 'Can only retry failed, cancelled, paused or waiting jobs' };
  }

  // Reset to pending and clear the previous failure, so the UI does not show a
  // stale error next to a queued job. `metadata` is deliberately preserved —
  // it carries the checkpoint the retry resumes from.
  updateJobStatus(db, jobId, 'pending', { progress: 0, currentStep: null });
  updateJobField(db, jobId, 'error', null);
  db.prepare('UPDATE jobs SET error_severity = NULL WHERE id = ?').run(jobId);
  updateJobField(db, jobId, 'result', null);
  updateJobField(db, jobId, 'metadata', withoutInterruption(job.metadata));
  addJobLog(db, jobId, 'info', RETRY_LOG_MESSAGE);

  return { edge: 'retried', job: getJob(db, jobId) };
}

function withoutInterruption(meta: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const next = { ...(meta ?? {}) };
  delete next[AI_PAUSE_META_KEY];
  delete next[AI_WAIT_META_KEY];
  delete next[AI_PROBLEM_META_KEY];
  return next;
}

/**
 * A run paused on a limit that resets later waits for it and goes on by itself.
 * Without a known reset time it tries again after the default wait.
 */
export function transitionWaitForLimit(db: Db, jobId: string, nowMs: number = Date.now()): Outcome {
  const job = getJob(db, jobId, { logsLimit: 0 });
  if (!job) return { edge: 'invalid', job: null, reason: 'Job not found' };
  const pause = readAiPause(job.metadata);
  if (job.status !== 'paused' || pause?.layer !== 'limit') {
    return { edge: 'invalid', job, reason: 'Only a run paused on a limit can wait for it' };
  }
  const resets = pause.resets_at ? Date.parse(pause.resets_at) : Number.NaN;
  const until = new Date(
    Number.isFinite(resets) && resets > nowMs ? resets : nowMs + DEFAULT_LIMIT_WAIT_SECONDS * 1000,
  ).toISOString();
  const wait: AiWait = {
    reason: 'limit',
    until,
    provider_id: pause.provider_id,
    provider_name: pause.provider_name,
    since: new Date(nowMs).toISOString(),
  };
  updateJobStatus(db, jobId, 'waiting');
  updateJobField(db, jobId, 'metadata', { ...withoutInterruption(job.metadata), [AI_WAIT_META_KEY]: wait });
  addJobLog(db, jobId, 'info', `Retry when the limit resets, at ${until}`);
  return { edge: 'waiting', job: getJob(db, jobId) };
}

/** Continue a run with another model: the rest of this run uses it, the defaults stay. */
export function transitionSwitchModel(db: Db, jobId: string, providerId: string, model: string): Outcome {
  const job = getJob(db, jobId, { logsLimit: 0 });
  if (!job) return { edge: 'invalid', job: null, reason: 'Job not found' };
  if (!RETRYABLE_STATUSES.has(job.status)) {
    return { edge: 'invalid', job, reason: 'Only a paused, waiting, stopped or failed run can switch model' };
  }
  updateJobField(db, jobId, 'metadata', { ...job.metadata, provider_id: providerId, provider_model: model });
  addJobLog(db, jobId, 'info', `Switched model for this run: ${providerId}/${model}`);
  return transitionRetry(db, jobId);
}
