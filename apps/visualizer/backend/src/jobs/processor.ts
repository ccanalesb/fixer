/**
 * The background job processor.
 *
 * The loop is an async interval in one process with a module-level heartbeat.
 * `tick` never throws; a thrown error is recorded on the heartbeat as `last_error`
 * rather than killing the loop.
 */
import { config, loadLibraryConfig } from '../config.js';
import { APP_MODEL_INSTALL_JOB_TYPE, listAppModels } from '../app-models/install.js';
import { openLibraryDb, type Db } from '../db/connection.js';
import { archiveFilesRead } from '../db/library/bootstrap.js';
import { requireLibraryDb } from './library-db.js';
import {
  addJobLog,
  getActiveJobs,
  getJob,
  getPendingJobs,
  getWaitingJobs,
  initJobsDb,
  updateJobField,
  type JobRow,
} from '../db/jobs/jobs.js';
import { nowIsoUtc } from '../utils/datetime.js';
import { emitJobEvent, emitJobsRecovered } from '../websocket/events.js';
import { compactJobPayload, type Job } from '../api/schemas/jobs.js';
import { getJobLogStatsBulk } from '../db/jobs/jobs.js';
import { JOB_TYPES_BY_NAME } from './registry.js';
import { ensureCatalogCache } from './handlers/catalog-cache.js';
import { JobRunner } from './runner.js';
import { AI_WAIT_META_KEY, readAiWait } from './interruption.js';
import { transitionJob } from './lifecycle.js';
import { ProviderRegistry } from '../providers/registry.js';

/** Emit at most one progress broadcast per job per second. */
const PROGRESS_THROTTLE_MS = 1000;

/** How often the loop looks for pending work. */
const TICK_INTERVAL_MS = 1000;

export interface ProcessorHealth {
  running: boolean;
  started_at: number | null;
  last_iteration_at: number | null;
  iterations_total: number;
  current_job_id: string | null;
  current_job_started_at: number | null;
  last_error: string | null;
}

const health: ProcessorHealth = {
  running: false,
  started_at: null,
  last_iteration_at: null,
  iterations_total: 0,
  current_job_id: null,
  current_job_started_at: null,
  last_error: null,
};

/** A defensive copy of the heartbeat, for `/api/jobs/_processor_health`. */
export function getProcessorHealthSnapshot(): ProcessorHealth {
  return { ...health };
}

let runner: JobRunner | null = null;
let timer: NodeJS.Timeout | null = null;
let ticking = false;

/**
 * Job ids currently dispatched.
 *
 * Guards against double dispatch: a tick must not pick up a job whose handler
 * from an earlier tick is still running, since `await` inside a handler lets the
 * next interval fire.
 */
const runningJobIds = new Set<string>();

/** Set the cooperative cancel flag on the live runner, if there is one. */
export function signalCancel(jobId: string): void {
  runner?.signalCancel(jobId);
}

const nowSeconds = (): number => Date.now() / 1000;

/** Attach log stats and compact checkpoints, matching the REST payload exactly. */
function buildEmitPayload(db: Db, jobId: string): Job | null {
  const job = getJob(db, jobId);
  if (!job) return null;
  const stats = getJobLogStatsBulk(db, [jobId]).get(jobId);
  return compactJobPayload({
    ...job,
    logs_total: stats?.logs_total ?? 0,
    warning_count: stats?.warning_count ?? 0,
    error_count: stats?.error_count ?? 0,
    last_log_at: stats?.last_log_at ?? null,
  } as unknown as Record<string, unknown>) as unknown as Job;
}

/** Job metadata key set when a job was re-queued after a restart, so the UI can say so. */
export const RESUMED_AFTER_RESTART_META_KEY = 'resumed_after_restart_at';

/**
 * Re-queue running jobs that hold a v1 checkpoint; fail the rest.
 *
 * A job left `running` by a restart has no worker, so it would sit there for ever.
 * With a checkpoint it can resume where it stopped; without one, re-running it
 * from the start could duplicate side effects, so it is failed and the user
 * decides whether to retry.
 */
export function recoverOrphanedJobs(db: Db): string[] {
  const recovered: string[] = [];
  for (const job of getActiveJobs(db)) {
    if (job.status !== 'running') continue;
    const meta = job.metadata;
    const checkpoint =
      meta && typeof meta === 'object' ? (meta as Record<string, unknown>).checkpoint : null;
    const hasV1Checkpoint =
      checkpoint !== null &&
      typeof checkpoint === 'object' &&
      (checkpoint as Record<string, unknown>).checkpoint_version === 1;

    if (hasV1Checkpoint) {
      transitionJob(db, job.id, 'recover_resume', job.status, {
        progress: job.progress || 0,
        currentStep: 'Recovered after restart',
      });
      updateJobField(db, job.id, 'metadata', {
        ...(meta as Record<string, unknown>),
        [RESUMED_AFTER_RESTART_META_KEY]: nowIsoUtc(),
      });
      addJobLog(db, job.id, 'info', 'Recovered after restart; job re-queued with checkpoint.');
      recovered.push(job.id);
    } else {
      transitionJob(db, job.id, 'recover_fail', job.status);
      addJobLog(
        db,
        job.id,
        'error',
        'This job was still running when the server restarted. It was marked failed; ' +
          'use Retry if you want to run it again.',
      );
    }
  }
  if (recovered.length > 0) emitJobsRecovered(recovered);
  return recovered;
}

/** How often a run waiting for an AI helper checks whether one can read photos. */
const AI_HELPER_CHECK_MS = 10_000;
let lastAiHelperCheck = 0;

async function aiHelperReadsPhotos(): Promise<boolean> {
  try {
    return await new ProviderRegistry().hasPhotoReadingProvider();
  } catch {
    return false;
  }
}

/** Whether this app is still converting the model; reads the models directory and the install jobs. */
function cullingModelPreparing(jobsDb: Db, model: string): boolean {
  const modelsDir = loadLibraryConfig(config.LT_CONFIG_YAML).appModelsDir;
  return listAppModels(modelsDir, jobsDb).some((m) => m.name === model && m.status === 'converting');
}

/** Whether the open library's files have all been read; false when no library can be opened. */
function libraryFilesRead(): boolean {
  try {
    const db = openLibraryDb(requireLibraryDb(), { readonly: true });
    try {
      return archiveFilesRead(db);
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}

/**
 * Queue again the waiting runs whose wait is over: a limit that has reset, an AI
 * helper that can now read photos, or the archive's files all read. Returns their ids.
 */
export async function releaseWaitingJobs(
  db: Db,
  opts: {
    nowMs?: number;
    aiHelperReady?: () => Promise<boolean>;
    cullingModelPreparing?: (jobsDb: Db, model: string) => boolean;
    filesRead?: () => boolean;
  } = {},
): Promise<string[]> {
  const waiting = getWaitingJobs(db);
  if (waiting.length === 0) return [];
  const nowMs = opts.nowMs ?? Date.now();
  let helperReady: boolean | null = null;
  const released: string[] = [];
  for (const job of waiting) {
    const wait = readAiWait(job.metadata);
    let due = false;
    let message = '';
    if (wait?.reason === 'limit') {
      const until = wait.until ? Date.parse(wait.until) : Number.NaN;
      due = !Number.isFinite(until) || until <= nowMs;
      message = 'The limit has reset; continuing';
    } else if (wait?.reason === 'ai_helper') {
      if (helperReady === null) {
        const throttled = !opts.aiHelperReady && nowMs - lastAiHelperCheck < AI_HELPER_CHECK_MS;
        if (!throttled) lastAiHelperCheck = nowMs;
        helperReady = throttled ? false : await (opts.aiHelperReady ?? aiHelperReadsPhotos)();
      }
      due = helperReady;
      message = 'An AI helper can read photos now; continuing';
    } else if (wait?.reason === 'culling_model') {
      // Prepared, or its preparation stopped: either way the run goes on and says which.
      const model = wait.model ?? '';
      due = !(opts.cullingModelPreparing ?? cullingModelPreparing)(db, model);
      message = `${model || 'The Decide model'} is ready; continuing`;
    } else if (wait?.reason === 'reading') {
      // A reading that stopped on a problem keeps the run waiting: it must not start with part of its photos.
      due = (opts.filesRead ?? libraryFilesRead)();
      message = 'Fixer has read your files; continuing';
    } else {
      due = true;
      message = 'Continuing';
    }
    if (!due) continue;
    const meta = { ...(job.metadata ?? {}) };
    delete meta[AI_WAIT_META_KEY];
    updateJobField(db, job.id, 'metadata', meta);
    transitionJob(db, job.id, 'release_wait', job.status);
    addJobLog(db, job.id, 'info', message);
    released.push(job.id);
  }
  return released;
}

/**
 * One pass over the pending queue.
 *
 * Exported so a test can drive the processor deterministically rather than
 * waiting on the interval.
 */
/** Run one pending job to its end: the catalog cache first when it works on photos, then its handler. */
async function runJob(db: Db, activeRunner: JobRunner, job: JobRow, opts: { trackHealth: boolean }): Promise<void> {
  const jobId = job.id;
  const jobType = job.type;

  // Re-read: the job may have been cancelled between the listing and now.
  const fresh = getJob(db, jobId, { logsLimit: 0 });
  if (!fresh || fresh.status !== 'pending') return;

  if (!activeRunner.startJob(jobId, jobType)) {
    const payload = buildEmitPayload(db, jobId);
    if (payload) emitJobEvent('job_updated', payload);
    return;
  }
  const startedPayload = buildEmitPayload(db, jobId);
  if (startedPayload) emitJobEvent('job_updated', startedPayload);

  if (runningJobIds.has(jobId)) return;
  runningJobIds.add(jobId);

  const entry = JOB_TYPES_BY_NAME.get(jobType);
  if (opts.trackHealth) {
    health.current_job_id = jobId;
    health.current_job_started_at = nowSeconds();
  }
  try {
    if (entry) {
      try {
        const cacheReady = entry.needsCatalogCache
          ? await ensureCatalogCache(activeRunner, jobId, jobType, job.metadata)
          : true;
        if (cacheReady) await entry.handler(activeRunner, jobId, job.metadata);
      } catch (e) {
        // Only fail a job the handler left running: a handler that already
        // reported failure or completion has said its piece.
        const after = getJob(db, jobId, { logsLimit: 0 });
        if (after?.status === 'running') {
          activeRunner.failJob(jobId, e instanceof Error ? e.message : String(e));
        }
      }
    } else {
      const after = getJob(db, jobId, { logsLimit: 0 });
      // A type no longer in the registry, most likely a row queued by an older
      // build. Reported rather than left running, so it is visible.
      if (after?.status === 'running') {
        activeRunner.failJob(jobId, `Unknown job type: ${jobType}`);
      }
    }
  } finally {
    runningJobIds.delete(jobId);
    if (opts.trackHealth) {
      health.current_job_id = null;
      health.current_job_started_at = null;
    }
  }

  const donePayload = buildEmitPayload(db, jobId);
  if (donePayload) emitJobEvent('job_updated', donePayload);
}

/**
 * Job types that run beside the queue, one at a time: they wait on a child process rather than the
 * event loop, for minutes, and the runs waiting for them must not queue behind archive preparation.
 */
/** Pending jobs in the order they run: archive preparation after the runs that work on photos. */
export function inQueueOrder(jobs: JobRow[]): JobRow[] {
  const preparing = (j: JobRow): number => (j.type === 'catalog_cache_build' ? 1 : 0);
  return [...jobs].sort((a, b) => preparing(a) - preparing(b));
}

const BESIDE_THE_QUEUE: ReadonlySet<string> = new Set([APP_MODEL_INSTALL_JOB_TYPE]);
let besideRunning: Promise<void> | null = null;

/** Start the next job that runs beside the queue unless one is running; the one running, or null. */
function startBesideTheQueue(db: Db, activeRunner: JobRunner): Promise<void> | null {
  if (besideRunning) return besideRunning;
  const next = getPendingJobs(db).find((j) => BESIDE_THE_QUEUE.has(j.type));
  if (!next) return null;
  besideRunning = runJob(db, activeRunner, next, { trackHealth: false }).finally(() => {
    besideRunning = null;
  });
  return besideRunning;
}

/**
 * One pass over the pending queue.
 *
 * Exported so a test can drive the processor deterministically rather than
 * waiting on the interval. It waits for a job it started beside the queue unless
 * `awaitBeside` is false, as the processor's timer passes, so a conversion never
 * holds the queue.
 */
export async function tick(db: Db, activeRunner: JobRunner, opts: { awaitBeside?: boolean } = {}): Promise<void> {
  health.last_iteration_at = nowSeconds();

  for (const jobId of await releaseWaitingJobs(db)) {
    const payload = buildEmitPayload(db, jobId);
    if (payload) emitJobEvent('job_updated', payload);
  }

  const beside = startBesideTheQueue(db, activeRunner);

  for (const job of inQueueOrder(getPendingJobs(db))) {
    if (BESIDE_THE_QUEUE.has(job.type)) continue;
    await runJob(db, activeRunner, job, { trackHealth: true });
  }

  if (beside && opts.awaitBeside !== false) await beside;

  // A completed pass counts as a healthy tick whether or not there was work, so
  // `/_processor_health` can tell "quietly waiting" from "stuck".
  health.iterations_total += 1;
}

/**
 * Start the processor and run the restart-recovery pass.
 *
 * Deliberately NOT called from `createApp()`: constructing the app must stay
 * side-effect free so the OpenAPI export and the tests do not start background
 * work. `server.ts` calls this.
 */
export function startJobProcessor(): void {
  if (timer !== null) return;

  const db = initJobsDb(config.VISUALIZER_DB);
  recoverOrphanedJobs(db);

  const lastEmit = new Map<string, number>();
  const emitProgress = (jobId: string): void => {
    // A handler can stay inside one job for minutes; refreshing the heartbeat
    // from the progress callback stops `/_processor_health` reporting `stale`
    // while work is actively advancing.
    health.last_iteration_at = nowSeconds();
    const now = Date.now();
    if (now - (lastEmit.get(jobId) ?? 0) < PROGRESS_THROTTLE_MS) return;
    lastEmit.set(jobId, now);
    const payload = buildEmitPayload(db, jobId);
    if (payload) emitJobEvent('job_updated', payload);
  };

  runner = new JobRunner(db, emitProgress);
  health.running = true;
  health.started_at = nowSeconds();
  health.last_iteration_at = nowSeconds();
  health.iterations_total = 0;
  health.last_error = null;

  timer = setInterval(() => {
    // Started here too: a slow tick holds the queue, not the jobs beside it.
    startBesideTheQueue(db, runner!);
    // Skip rather than overlap: a slow tick must not be re-entered.
    if (ticking) return;
    ticking = true;
    void tick(db, runner!, { awaitBeside: false })
      .catch((e: unknown) => {
        health.last_error = `${(e as Error)?.name ?? 'Error'}: ${
          e instanceof Error ? e.message : String(e)
        }`;
        process.stderr.write(`Job processor error: ${String(e)}\n`);
      })
      .finally(() => {
        ticking = false;
      });
  }, TICK_INTERVAL_MS);
  // Do not hold the event loop open on shutdown.
  timer.unref();
}

/** Stop the processor. Used by tests and by a clean shutdown. */
export function stopJobProcessor(): void {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
  runner = null;
  ticking = false;
  runningJobIds.clear();
  besideRunning = null;
  health.running = false;
  health.current_job_id = null;
  health.current_job_started_at = null;
}
