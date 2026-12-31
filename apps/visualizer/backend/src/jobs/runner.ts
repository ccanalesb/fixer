/**
 * Coordinate the job lifecycle between the processor loop and the handlers.
 *
 * One thread, one SQLite connection; handlers that need real parallelism use
 * `worker_threads` with their own connection. WAL plus `busy_timeout` is the
 * coordination point across processes.
 */
import type { Db } from '../db/connection.js';
import {
  addJobLog,
  getActiveJobs,
  getJob,
  getWaitingJobs,
  jobLogHasMessage,
  updateJobField,
  type JobLogLevel,
  type JobRow,
} from '../db/jobs/jobs.js';
import { CHECKPOINT_VERSION } from './checkpoint.js';
import type { AiFailure } from '../providers/ai-failure.js';
import {
  AI_PAUSE_META_KEY,
  AI_PROBLEM_META_KEY,
  AI_WAIT_META_KEY,
  aiProblemFor,
  cullingModelWait,
  interruptionFor,
  readAiWait,
  readingWait,
} from './interruption.js';
import { PHOTO_RUN_TYPES } from './photo-runs.js';
import { canTransition, transitionJob } from './lifecycle.js';
import { ERROR_SEVERITIES, type ErrorSeverity } from './status.js';

export type EmitProgress = (jobId: string, progress: number, currentStep: string) => void;

export type { ErrorSeverity };

const STOP_MESSAGE = 'Job stopped after cancel request';

export class JobRunner {
  private readonly db: Db;
  private readonly emitProgress: EmitProgress;

  /**
   * Cooperative cancel flags for in-flight jobs.
   *
   * A boolean box rather than an event: handlers poll `isCancelled` between
   * units of work, so there is nothing to wait on.
   */
  private readonly activeJobs = new Map<string, { cancelled: boolean }>();

  /**
   * Last `(progress, step)` logged per job.
   *
   * Progress callbacks fire far more often than the step changes, and without
   * this a batch job writes thousands of identical log lines.
   */
  private readonly lastProgressLog = new Map<string, string>();

  /**
   * Where a job's own 0–100 starts on the bar, once something ran before it in the
   * same job (the catalog cache check).
   */
  private readonly progressFloor = new Map<string, number>();

  /**
   * What a job going on from its checkpoint had shown before it stopped. Its stages
   * count only what is left, so without this the bar would drop back on a resume.
   */
  private readonly progressShownBefore = new Map<string, number>();

  constructor(db: Db, emitProgress: EmitProgress = () => {}) {
    this.db = db;
    this.emitProgress = emitProgress;
  }

  /** Append a log entry. Kept as a method so handlers need no DB handle. */
  log(jobId: string, level: JobLogLevel, message: string): void {
    addJobLog(this.db, jobId, level, message);
  }

  /** The job's metadata, including any `checkpoint` a previous run persisted. */
  readMetadata(jobId: string): Record<string, unknown> {
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    const meta = row?.metadata;
    return meta && typeof meta === 'object' && !Array.isArray(meta)
      ? (meta as Record<string, unknown>)
      : {};
  }

  /** Every job pending or running, this one included. */
  waitingOrRunningJobs(): JobRow[] {
    return getActiveJobs(this.db);
  }

  /** Whether the job has already settled, e.g. failed from inside a handler. */
  hasFailed(jobId: string): boolean {
    return getJob(this.db, jobId, { logsLimit: 0 })?.status === 'failed';
  }

  /**
   * Mark a job running. Returns false when the row is gone or already cancelled,
   * which is the check that stops a job cancelled while queued from starting.
   */
  startJob(jobId: string, jobType: string): boolean {
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (!row || !canTransition('start', row.status)) return false;
    this.activeJobs.set(jobId, { cancelled: false });
    this.lastProgressLog.delete(jobId);
    this.progressFloor.delete(jobId);
    const shownBefore = hasCurrentCheckpoint(row.metadata) ? Math.trunc(row.progress ?? 0) : 0;
    if (shownBefore > 0) this.progressShownBefore.set(jobId, shownBefore);
    else this.progressShownBefore.delete(jobId);
    transitionJob(this.db, jobId, 'start', row.status, { progress: shownBefore, currentStep: 'Starting...' });
    addJobLog(this.db, jobId, 'info', `Job ${jobType} started`);
    return true;
  }

  /** Map the rest of the job's progress onto `floor`–100 of the bar. */
  setProgressFloor(jobId: string, floor: number): void {
    this.progressFloor.set(jobId, floor);
  }

  /** Update progress. A no-op once the job is cancelled or already finished. */
  updateProgress(jobId: string, rawProgress: number, currentStep: string): void {
    if (this.isCancelled(jobId)) return;
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (!row || !canTransition('progress', row.status)) return;

    const floor = this.progressFloor.get(jobId) ?? 0;
    const progress = Math.max(
      this.progressShownBefore.get(jobId) ?? 0,
      Math.trunc(floor + ((100 - floor) * rawProgress) / 100),
    );
    transitionJob(this.db, jobId, 'progress', row.status, { progress, currentStep });
    const logKey = `${progress}\u0000${currentStep}`;
    if (this.lastProgressLog.get(jobId) !== logKey) {
      addJobLog(this.db, jobId, 'info', currentStep);
      this.lastProgressLog.set(jobId, logKey);
    }
    this.emitProgress(jobId, progress, currentStep);
  }

  /**
   * Name the stage a composite job is in, without touching its progress.
   *
   * `updateProgress` also writes `current_step`, but it is called once per unit of
   * work; this is called once per stage, so the label survives being overwritten
   * by the per-item messages only in the sense that the UI reads both.
   */
  setCurrentStep(jobId: string, currentStep: string): void {
    updateJobField(this.db, jobId, 'current_step', currentStep);
  }

  /** CLIP Hub download bytes, separate from embed progress in `current_step`. */
  reportClipModelDownload(jobId: string, loaded: number, total: number, currentStep: string): void {
    if (this.isCancelled(jobId)) return;
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (!row || !canTransition('clip_download', row.status)) return;

    const meta =
      row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
        ? { ...(row.metadata as Record<string, unknown>) }
        : {};
    meta.clip_model_download_loaded_bytes = loaded;
    meta.clip_model_download_total_bytes = total;
    updateJobField(this.db, jobId, 'metadata', meta);
    transitionJob(this.db, jobId, 'clip_download', row.status, { currentStep });
    this.emitProgress(jobId, row.progress, currentStep);
  }

  clearClipModelDownload(jobId: string): void {
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (!row) return;
    const meta =
      row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
        ? { ...(row.metadata as Record<string, unknown>) }
        : {};
    delete meta.clip_model_download_loaded_bytes;
    delete meta.clip_model_download_total_bytes;
    updateJobField(this.db, jobId, 'metadata', meta);
  }

  /**
   * Mark a job completed and store its result.
   *
   * A job cancelled while the handler was finishing stays cancelled: the user's
   * decision wins over a late success.
   */
  completeJob(jobId: string, result: unknown): void {
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (!row || !canTransition('complete', row.status)) {
      this.clearCancelRegistration(jobId);
      return;
    }
    transitionJob(this.db, jobId, 'complete', row.status, { progress: 100 });
    addJobLog(this.db, jobId, 'info', 'Job completed successfully');
    updateJobField(this.db, jobId, 'result', result);
    this.db.prepare('UPDATE jobs SET error_severity = NULL WHERE id = ?').run(jobId);
    this.lastProgressLog.delete(jobId);
    this.progressFloor.delete(jobId);
    this.progressShownBefore.delete(jobId);
    this.clearCancelRegistration(jobId);
  }

  /** Mark a job failed, with a severity the UI colours by. */
  failJob(jobId: string, error: string, severity: ErrorSeverity = 'error'): void {
    const resolved: ErrorSeverity = (ERROR_SEVERITIES as readonly string[]).includes(severity)
      ? severity
      : 'error';
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (!row || !canTransition('fail', row.status)) {
      this.clearCancelRegistration(jobId);
      return;
    }
    transitionJob(this.db, jobId, 'fail', row.status);
    addJobLog(this.db, jobId, 'error', error);
    this.db
      .prepare('UPDATE jobs SET error = ?, error_severity = ? WHERE id = ?')
      .run(error, resolved, jobId);
    this.lastProgressLog.delete(jobId);
    this.progressFloor.delete(jobId);
    this.progressShownBefore.delete(jobId);
    this.clearCancelRegistration(jobId);
  }

  /** Fail the job, recording which AI layer failed so the run can name it. */
  failJobOnAiFailure(jobId: string, failure: AiFailure, error: string, severity: ErrorSeverity = 'error'): void {
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (row && canTransition('fail', row.status)) this.mergeMetadata(jobId, { [AI_PROBLEM_META_KEY]: aiProblemFor(failure) });
    this.failJob(jobId, error, severity);
  }

  /**
   * Pause the run, or make it wait for a limit, after an AI helper failed. What the run
   * did and its checkpoint stay; a cancel that landed meanwhile wins.
   */
  interruptJob(jobId: string, failure: AiFailure): void {
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (!row) {
      this.clearCancelRegistration(jobId);
      return;
    }
    const outcome = interruptionFor(failure);
    if (outcome.kind === 'paused') {
      if (!transitionJob(this.db, jobId, 'interrupt_pause', row.status)) {
        this.clearCancelRegistration(jobId);
        return;
      }
      this.mergeMetadata(jobId, { [AI_PAUSE_META_KEY]: outcome.pause, [AI_WAIT_META_KEY]: null });
      addJobLog(this.db, jobId, 'warning', `Paused: ${outcome.pause.message} (${failure.detail})`);
    } else {
      if (!transitionJob(this.db, jobId, 'interrupt_wait', row.status)) {
        this.clearCancelRegistration(jobId);
        return;
      }
      this.mergeMetadata(jobId, { [AI_WAIT_META_KEY]: outcome.wait, [AI_PAUSE_META_KEY]: null });
      addJobLog(
        this.db,
        jobId,
        'warning',
        `Waiting for ${outcome.wait.provider_name ?? 'the AI service'}'s limit to reset, until ${outcome.wait.until} (${failure.detail})`,
      );
    }
    this.clearCancelRegistration(jobId);
  }

  /** Whether a run that works on photos is queued: archive preparation gives way to it. */
  photoRunQueued(): boolean {
    const types = [...PHOTO_RUN_TYPES];
    const row = this.db
      .prepare(`SELECT 1 FROM jobs WHERE status = 'pending' AND type IN (${types.map(() => '?').join(',')}) LIMIT 1`)
      .get(...types);
    return row !== undefined;
  }

  /** Whether archive preparation is queued, waiting for the job running now. */
  archivePreparationQueued(): boolean {
    return (
      this.db.prepare("SELECT 1 FROM jobs WHERE status = 'pending' AND type = 'catalog_cache_build' LIMIT 1").get() !==
      undefined
    );
  }

  /**
   * Stop here and queue the job again behind the run waiting for it. What it did stays: its
   * checkpoint, and work saved as it went.
   */
  yieldToRun(jobId: string): void {
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (!row || !transitionJob(this.db, jobId, 'yield_to_run', row.status)) return;
    addJobLog(this.db, jobId, 'info', 'Paused to prepare the photos of a run first; continuing after it');
    this.clearCancelRegistration(jobId);
  }

  /** Make the run wait for its culling model to finish preparing; a cancel that landed meanwhile wins. */
  waitForCullingModel(jobId: string, model: string): void {
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (!row || !transitionJob(this.db, jobId, 'wait_for_culling_model', row.status)) {
      this.clearCancelRegistration(jobId);
      return;
    }
    this.mergeMetadata(jobId, { [AI_WAIT_META_KEY]: cullingModelWait(model), [AI_PAUSE_META_KEY]: null });
    addJobLog(this.db, jobId, 'info', `Waiting for ${model} to finish preparing on this Mac`);
    this.clearCancelRegistration(jobId);
  }

  /** Make the run wait, before it records its photos, for Fixer to read every file of the archive. */
  waitForReading(jobId: string): void {
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (!row || !transitionJob(this.db, jobId, 'wait_for_reading', row.status)) {
      this.clearCancelRegistration(jobId);
      return;
    }
    this.mergeMetadata(jobId, { [AI_WAIT_META_KEY]: readingWait(), [AI_PAUSE_META_KEY]: null });
    addJobLog(this.db, jobId, 'info', 'Waiting for Fixer to finish reading your files');
    this.clearCancelRegistration(jobId);
  }

  /** Queue again the runs waiting for the archive's files to be read; their ids. */
  releaseRunsWaitingForReading(): string[] {
    const released: string[] = [];
    for (const job of getWaitingJobs(this.db)) {
      if (readAiWait(job.metadata)?.reason !== 'reading') continue;
      this.mergeMetadata(job.id, { [AI_WAIT_META_KEY]: null });
      transitionJob(this.db, job.id, 'release_wait', job.status);
      addJobLog(this.db, job.id, 'info', 'Fixer has read your files; continuing');
      released.push(job.id);
    }
    return released;
  }

  /**
   * Whether the job has been cancelled.
   *
   * Checks the in-memory flag first, then the database — the flag is set by
   * `signalCancel` in the same process, but a cancel can also arrive as a plain
   * status write, and a long-running handler has to notice either.
   */
  isCancelled(jobId: string): boolean {
    const flag = this.activeJobs.get(jobId);
    if (flag?.cancelled) return true;
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (row && row.status === 'cancelled') {
      if (flag) flag.cancelled = true;
      return true;
    }
    return false;
  }

  clearCancelRegistration(jobId: string): void {
    this.activeJobs.delete(jobId);
    this.lastProgressLog.delete(jobId);
    this.progressFloor.delete(jobId);
    this.progressShownBefore.delete(jobId);
  }

  /** Set the cooperative cancel flag. Deliberately writes nothing to the DB. */
  signalCancel(jobId: string): void {
    const flag = this.activeJobs.get(jobId);
    if (flag) flag.cancelled = true;
  }

  /**
   * Merge versioned checkpoint data into `jobs.metadata`.
   *
   * The version is stamped here rather than by the caller, because
   * `recoverOrphanedJobs` re-queues on it — a handler that forgot it would have
   * its job failed on restart instead of resumed.
   */
  persistCheckpoint(jobId: string, checkpointBody: Record<string, unknown>): void {
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (!row) return;
    const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
    updateJobField(this.db, jobId, 'metadata', {
      ...meta,
      checkpoint: { checkpoint_version: CHECKPOINT_VERSION, ...checkpointBody },
    });
  }

  /** Set top-level `jobs.metadata` keys; a `null` value removes the key. */
  mergeMetadata(jobId: string, patch: Record<string, unknown>): void {
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (!row) return;
    const meta: Record<string, unknown> =
      row.metadata && typeof row.metadata === 'object' ? { ...row.metadata } : {};
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) delete meta[key];
      else meta[key] = value;
    }
    updateJobField(this.db, jobId, 'metadata', meta);
  }

  /** Drop the resume checkpoint, e.g. after a clean completion. */
  clearCheckpoint(jobId: string): void {
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (!row) return;
    const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
    updateJobField(this.db, jobId, 'metadata', { ...meta, checkpoint: null });
  }

  /**
   * Settle a cooperatively-cancelled job.
   *
   * `logsLimit: 0` and the indexed marker lookup keep this cheap even for a job
   * that accumulated 20,000 log rows — loading the history just to check for one
   * message is what this avoids.
   */
  finalizeCancelled(jobId: string): void {
    this.clearCancelRegistration(jobId);
    const row = getJob(this.db, jobId, { logsLimit: 0 });
    if (!row) return;

    const hasStopMessage = jobLogHasMessage(this.db, jobId, STOP_MESSAGE);
    if (row.status === 'running') {
      transitionJob(this.db, jobId, 'cancel_finalize', row.status);
      if (!hasStopMessage) addJobLog(this.db, jobId, 'info', STOP_MESSAGE);
    } else if (row.status === 'cancelled' && !hasStopMessage) {
      addJobLog(this.db, jobId, 'info', STOP_MESSAGE);
    }
  }
}

function hasCurrentCheckpoint(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== 'object') return false;
  const checkpoint = (metadata as Record<string, unknown>)['checkpoint'];
  return (
    checkpoint !== null &&
    typeof checkpoint === 'object' &&
    (checkpoint as Record<string, unknown>)['checkpoint_version'] === CHECKPOINT_VERSION
  );
}
