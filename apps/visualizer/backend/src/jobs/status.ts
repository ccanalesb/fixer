/**
 * The job status vocabulary and its lifecycle classes.
 *
 * One list is the source for the database type, the API schema and the transition rules; the
 * classes say which statuses still have work coming (active), which are finished for good
 * (terminal), and which the photographer may resume (retryable).
 */
export const JOB_STATUSES = [
  'pending',
  'running',
  'paused',
  'waiting',
  'completed',
  'failed',
  'cancelled',
] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

/** Not finished yet: the job is still the queue's or the photographer's to act on. */
export const ACTIVE_STATUSES: ReadonlySet<JobStatus> = new Set(['pending', 'running', 'paused', 'waiting']);

/** Finished for good: nothing will pick the job up again unless the photographer retries it. */
export const TERMINAL_STATUSES: ReadonlySet<JobStatus> = new Set(['completed', 'failed', 'cancelled']);

/** Retry on a paused or waiting run continues it now. */
export const RETRYABLE_STATUSES: ReadonlySet<JobStatus> = new Set(['failed', 'cancelled', 'paused', 'waiting']);

export const isActiveStatus = (status: JobStatus): boolean => ACTIVE_STATUSES.has(status);

export const isTerminalStatus = (status: JobStatus): boolean => TERMINAL_STATUSES.has(status);

export const JOB_LOG_LEVELS = ['debug', 'info', 'warning', 'error'] as const;
export type JobLogLevel = (typeof JOB_LOG_LEVELS)[number];

/** How loudly the UI reports a job failure: `warning` is the user's own setup, `critical` is unsafe to continue. */
export const ERROR_SEVERITIES = ['warning', 'error', 'critical'] as const;
export type ErrorSeverity = (typeof ERROR_SEVERITIES)[number];
