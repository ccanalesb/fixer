/**
 * A run as the photographer follows it: one top-level job, its photos, and what
 * became of them.
 *
 * The words are the frontend's; this module returns the facts they are built
 * from — a status, the name, the photo counts and the follow-up jobs.
 */
import { runMadeUnder, type CriteriaMadeUnder } from '../criteria/made-under.js';
import { parsePipelineSetting, profilesCombine } from '../cull/default-pipeline.js';
import { configForRun, isRunChoice, readRunProfileChoice } from '../cull/run-pipeline.js';
import type { PipelineSettingConfig, ProfilesCombine } from '../cull/types.js';
import type { Db } from '../db/connection.js';
import { getCurrentPipelineSetting } from '../db/library/cull-pipeline.js';
import { getCullProfile } from '../db/library/cull-profiles-read.js';
import { canonicalJson } from '../utils/canonical-json.js';
import type { JobRow } from '../db/jobs/jobs.js';
import {
  countRunCheckedPhotos,
  listRunCheckedKeys,
  listRunPhotoKeys,
  runPhotosByDecision,
} from '../db/library/run-photos.js';
import { stagesOn } from '../cull/stage-models.js';
import { RESUMED_AFTER_RESTART_META_KEY } from '../jobs/processor.js';
import { runScopeCatalogKeys, SOURCE_UNAVAILABLE_META_KEY } from '../jobs/handlers/catalog-cache.js';
import { archiveFilesRead, catalogReadCompleted, firstCatalogImportCompleted } from '../db/library/bootstrap.js';
import { embeddedImageKeys, listCatalogKeysForClipEmbedForce } from '../db/library/embeddings.js';
import {
  readAiPause,
  readAiProblem,
  readAiWait,
  readingWait,
  type AiPause,
  type AiWait,
} from '../jobs/interruption.js';
import { PHOTO_RUN_TYPES } from '../jobs/photo-runs.js';
import {
  RUN_CHECKED_COUNT_META_KEY,
  RUN_DECIDES_META_KEY,
  RUN_NAME_META_KEY,
  RUN_PHOTO_COUNT_META_KEY,
} from '../jobs/handlers/run-scope.js';
import { selectKeysWithDescribeWork, selectKeysWithScoreWork } from '../jobs/handlers/work-keys.js';
import { resolveScoreSlugs } from '../jobs/handlers/score.js';
import { checkpointUnits } from '../jobs/checkpoint.js';

export const RUN_STATUSES = [
  'queued',
  'running',
  'paused',
  'waiting',
  'stopped',
  'failed',
  'finished',
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

/** Run types that decide photos, describe them, or score them. */
const REDECIDE = 'batch_redecide_cull_verdicts_from_stored_answers';
const CULL_LOCAL_SIGNALS = 'batch_cull_local_signals';
const CULLS = new Set(['batch_analyze', 'batch_cull_photos_before_scoring', CULL_LOCAL_SIGNALS]);
const DESCRIBES = new Set(['batch_analyze', 'batch_describe']);
const SCORES = new Set(['batch_analyze', 'batch_score']);

/** Whether a run of this type works on a set of photos it records. */
export function isPhotoRunType(type: string): boolean {
  return type === REDECIDE || CULLS.has(type) || DESCRIBES.has(type) || SCORES.has(type);
}

/**
 * Whether this run works on a set of photos it records. A re-decide that ended without
 * recording any re-decided every decided photo, the whole archive.
 */
export function isPhotoRun(job: Pick<JobRow, 'type' | 'status' | 'metadata'>): boolean {
  if (!isPhotoRunType(job.type)) return false;
  if (job.type !== REDECIDE) return true;
  const settled = job.status === 'completed' || job.status === 'cancelled' || job.status === 'failed';
  return !settled || typeof job.metadata?.[RUN_PHOTO_COUNT_META_KEY] === 'number';
}

export function runStatusOf(job: Pick<JobRow, 'status'>): RunStatus {
  switch (job.status) {
    case 'pending':
      return 'queued';
    case 'running':
      return 'running';
    case 'paused':
      return 'paused';
    case 'waiting':
      return 'waiting';
    case 'cancelled':
      return 'stopped';
    case 'failed':
      return 'failed';
    case 'completed':
      return 'finished';
  }
}

export type RunDecisionFilter = 'kept' | 'set_aside' | 'to_do';

export interface RunPhotoGroups {
  all: string[];
  kept: string[];
  setAside: string[];
  /** Photos the run still has work for: not decided yet, or kept and missing what the run makes. */
  toDo: string[];
}

/** Photos of the run it checks: all of them on a run that recorded only the photos it worked on. */
function checkedKeysOf(db: Db, job: Pick<JobRow, 'id' | 'metadata'>, all: readonly string[]): Set<string> {
  const recorded = typeof job.metadata?.[RUN_CHECKED_COUNT_META_KEY] === 'number';
  return new Set(recorded ? listRunCheckedKeys(db, job.id) : all);
}

/** The metadata flag that makes a run of this type redo its describe or score pass, keyed by type. */
const REDO_DESCRIBE: Record<string, string> = { batch_describe: 'force', batch_analyze: 'force_describe' };
const REDO_SCORE: Record<string, string> = { batch_score: 'force', batch_analyze: 'force_score' };

/**
 * Photos a run asked to describe or score again and has not yet: their units are not in its
 * checkpoint, which is what Resume skips. A finished run redid them all.
 */
function notRedoneYet(
  db: Db,
  job: Pick<JobRow, 'type' | 'status' | 'metadata'>,
  keys: readonly string[],
): Set<string> {
  const out = new Set<string>();
  const meta = job.metadata ?? {};
  if (job.status === 'completed' || keys.length === 0) return out;
  const nested = job.type === 'batch_analyze';
  const describeFlag = REDO_DESCRIBE[job.type];
  if (describeFlag && meta[describeFlag]) {
    const done = checkpointUnits(meta, job.type, 'processed_pairs', nested ? 'describe' : undefined);
    for (const k of keys) if (!done.has(`${k}|catalog`)) out.add(k);
  }
  const scoreFlag = REDO_SCORE[job.type];
  if (scoreFlag && meta[scoreFlag]) {
    const done = checkpointUnits(meta, job.type, 'processed_triplets', nested ? 'score' : undefined);
    const slugs = resolveScoreSlugs(db, meta);
    for (const k of keys) if (slugs.some((s) => !done.has(`${k}|catalog|${s}`))) out.add(k);
  }
  return out;
}

/** The run's photos, grouped the way its results page filters them. */
export function runPhotoGroups(db: Db, job: Pick<JobRow, 'id' | 'type' | 'status' | 'metadata'>): RunPhotoGroups {
  const all = listRunPhotoKeys(db, job.id);
  const byDecision = runPhotosByDecision(db, job.id);
  // A photo the run did not check stays as it was: undecided, it is not this run's to do.
  const checked = checkedKeysOf(db, job, all);
  const toDo = new Set(runDecides(db, job) ? byDecision.undecided.filter((k) => checked.has(k)) : []);
  const setAside = new Set(byDecision.setAside);
  const selection = all.filter((k) => !setAside.has(k)).map((k) => [k, 'catalog'] as const);
  const meta = { ...job.metadata, force: false };
  if (selection.length > 0 && DESCRIBES.has(job.type)) {
    for (const k of selectKeysWithDescribeWork(db, meta, selection)) toDo.add(k);
  }
  if (selection.length > 0 && SCORES.has(job.type)) {
    for (const k of selectKeysWithScoreWork(db, meta, selection)) toDo.add(k);
  }
  for (const k of notRedoneYet(db, job, selection.map(([k]) => k))) toDo.add(k);
  return {
    all,
    kept: byDecision.kept,
    setAside: byDecision.setAside,
    toDo: all.filter((k) => toDo.has(k)),
  };
}

/** The keys behind one number of a run's summary; every photo of the run when `decision` is null. */
export function runPhotoKeysFor(
  db: Db,
  job: Pick<JobRow, 'id' | 'type' | 'status' | 'metadata'>,
  decision: RunDecisionFilter | null,
): string[] {
  if (decision === null) return listRunPhotoKeys(db, job.id);
  if (decision === 'to_do') return runPhotoGroups(db, job).toDo;
  const byDecision = runPhotosByDecision(db, job.id);
  return decision === 'kept' ? byDecision.kept : byDecision.setAside;
}

export interface RunSummary {
  /** The photos the run is about: its scope. */
  photos: number;
  /** Of them, the ones it checked; the rest were already done. `null` on a run that did not record it. */
  checked: number | null;
  kept: number;
  set_aside: number;
  /** `null` when not worked out (a finished describe or score run in a list). */
  to_do: number | null;
  /** Of `to_do`, the photos it kept that still miss what it makes; `null` with `to_do`. */
  kept_to_do: number | null;
}

export interface RunFollowUp {
  id: string;
  type: string;
  status: RunStatus;
}

export interface RunView {
  id: string;
  type: string;
  /** The photographer's name for it, or the folder its photos share. */
  name: string | null;
  status: RunStatus;
  progress: number;
  current_step: string | null;
  error: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  resumed_after_restart_at: string | null;
  source_unavailable_path: string | null;
  provider_id: string | null;
  provider_model: string | null;
  photo_run: boolean;
  /** Whether the run decides its photos (keeps or sets them aside): its culling stages are on, or it re-decides. */
  decides: boolean;
  summary: RunSummary | null;
  /** On a run's own page, for a run that decides photos: the criteria its photos were decided under. */
  criteria: CriteriaMadeUnder | null;
  /** On a run's own page: the culling profiles the run uses; null when it runs none. */
  culling_profiles: RunCullingProfiles | null;
  follow_ups: RunFollowUp[];
  /** Why a paused run paused. */
  pause: AiPause | null;
  /** What a waiting run waits for. */
  wait: AiWait | null;
  /** Which AI layer a run that stopped on a problem failed at, when it was one. */
  problem: AiPause | null;
  /** On a run's own page while the archive is first prepared: how far its photos, and the archive, are. */
  preparation: RunPreparation | null;
}

export interface RunPreparation {
  prepared: number;
  photos: number;
  archive_prepared: number;
  archive_photos: number;
  /** Fixer is still reading the archive's files: `photos` and `archive_photos` are the ones found so far. */
  reading: boolean;
}

/** How many of the run's photos, and of the archive, have their previews and image features; null once the archive is prepared. */
export function runPreparation(db: Db, job: Pick<JobRow, 'metadata'>): RunPreparation | null {
  if (firstCatalogImportCompleted(db)) return null;
  const embedded = embeddedImageKeys(db);
  const keys = runScopeCatalogKeys(db, job.metadata ?? {});
  const archive = listCatalogKeysForClipEmbedForce(db, { months: null, year: null, minRating: null });
  return {
    prepared: keys.filter((k) => embedded.has(k)).length,
    photos: keys.length,
    archive_prepared: archive.filter((k) => embedded.has(k)).length,
    archive_photos: archive.length,
    reading: !catalogReadCompleted(db),
  };
}

export interface RunCullingProfiles {
  names: string[];
  combine: ProfilesCombine;
  /** Chosen in Review and start for this run only, not Criteria's active ones. */
  chosen_for_run: boolean;
}

/** The culling setup the run decided under once it started culling; before, what it will use. */
function runPipelineConfig(
  db: Db,
  job: Pick<JobRow, 'id' | 'metadata'>,
): { config: PipelineSettingConfig; chosen: boolean } {
  const started = db
    .prepare(
      `SELECT s.version, s.config_json FROM cull_runs r JOIN cull_pipeline_settings s ON s.version = r.pipeline_setting_version
       WHERE r.job_id = ? ORDER BY r.run_id DESC LIMIT 1`,
    )
    .get(job.id) as { version: number; config_json: string } | undefined;
  if (started) {
    return { config: parsePipelineSetting(JSON.parse(started.config_json)), chosen: isRunChoice(db, started.version) };
  }
  const current = getCurrentPipelineSetting(db).config;
  const config = configForRun(db, current, readRunProfileChoice(job.metadata ?? {}));
  return { config, chosen: canonicalJson(config) !== canonicalJson(current) };
}

/**
 * Whether the run keeps or sets aside its photos. A describe or score run does when its culling stages
 * were on as it chose its photos (are on, before it chose them); a culling run whatever Criteria says
 * now, when no library is open to tell.
 */
export function runDecides(db: Db | null, job: Pick<JobRow, 'id' | 'type' | 'metadata'>): boolean {
  if (job.type === REDECIDE || job.type === CULL_LOCAL_SIGNALS) return true;
  if (!isPhotoRunType(job.type)) return false;
  const recorded = job.metadata?.[RUN_DECIDES_META_KEY];
  if (typeof recorded === 'boolean') return recorded;
  if (!db) return CULLS.has(job.type);
  const on = stagesOn(runPipelineConfig(db, job).config);
  return on.culling_profile || on.score_forecast;
}

/** What the run decided under once it started culling; before, what it will use. */
export function runCullingProfiles(db: Db, job: Pick<JobRow, 'id' | 'type' | 'metadata'>): RunCullingProfiles | null {
  if (!isPhotoRunType(job.type) || job.type === CULL_LOCAL_SIGNALS) return null;
  const { config, chosen } = runPipelineConfig(db, job);
  if (!config.culling_profiles_enabled || config.culling_profiles.length === 0) return null;
  const names = config.culling_profiles.map(
    (p) => getCullProfile(db, p.profile_slug)?.name ?? p.profile_slug,
  );
  return { names, combine: profilesCombine(config), chosen_for_run: chosen };
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

/**
 * The run's counts. "Still to do" is worked out when asked, and always for a run that neither
 * describes nor scores, where it costs no more than the decisions.
 */
export function runSummary(
  db: Db,
  job: Pick<JobRow, 'id' | 'type' | 'status' | 'metadata'>,
  withToDo: boolean,
): RunSummary {
  const recorded = job.metadata?.[RUN_CHECKED_COUNT_META_KEY];
  const checked = typeof recorded === 'number' ? countRunCheckedPhotos(db, job.id) : null;
  if (withToDo || !(DESCRIBES.has(job.type) || SCORES.has(job.type))) {
    const g = runPhotoGroups(db, job);
    const toDo = new Set(g.toDo);
    return {
      photos: g.all.length,
      checked,
      kept: g.kept.length,
      set_aside: g.setAside.length,
      to_do: toDo.size,
      kept_to_do: g.kept.filter((k) => toDo.has(k)).length,
    };
  }
  const byDecision = runPhotosByDecision(db, job.id);
  return {
    photos: byDecision.kept.length + byDecision.setAside.length + byDecision.undecided.length,
    checked,
    kept: byDecision.kept.length,
    set_aside: byDecision.setAside.length,
    to_do: null,
    kept_to_do: null,
  };
}

/**
 * What a run that has not recorded its photos waits for while Fixer still reads the archive's files:
 * queued, it waits for the reading too, since it records its photos only once every file is read.
 */
function readingWaitOf(db: Db | null, job: JobRow, status: RunStatus): AiWait | null {
  if (!db || !PHOTO_RUN_TYPES.has(job.type) || typeof job.metadata?.[RUN_PHOTO_COUNT_META_KEY] === 'number') {
    return null;
  }
  const stored = readAiWait(job.metadata);
  const waiting = status === 'waiting' && stored?.reason === 'reading';
  if (!waiting && (status !== 'queued' || archiveFilesRead(db))) return null;
  const found = listCatalogKeysForClipEmbedForce(db, { months: null, year: null, minRating: null }).length;
  return { ...(waiting && stored ? stored : readingWait(job.created_at)), found };
}

/**
 * Build the view of one run. `libraryDb` is null when no library is open; then a
 * photo run has no summary. `detail` works out "still to do" whatever the status;
 * a list does it only for runs that have not finished.
 */
export function buildRunView(
  job: JobRow,
  opts: { libraryDb: Db | null; followUps?: readonly JobRow[]; detail?: boolean },
): RunView {
  const meta = job.metadata ?? {};
  const reading = readingWaitOf(opts.libraryDb, job, runStatusOf(job));
  const status = reading ? 'waiting' : runStatusOf(job);
  const photoRun = isPhotoRun(job);
  const hasPhotos = typeof meta[RUN_PHOTO_COUNT_META_KEY] === 'number';
  const summary =
    photoRun && hasPhotos && opts.libraryDb
      ? runSummary(opts.libraryDb, job, Boolean(opts.detail) || status !== 'finished')
      : null;
  const decides = runDecides(opts.libraryDb, job);
  return {
    id: job.id,
    type: job.type,
    name: str(meta[RUN_NAME_META_KEY]),
    status,
    progress: Math.max(0, Math.min(100, Math.trunc(job.progress ?? 0))),
    current_step: job.current_step,
    error: job.error,
    created_at: job.created_at,
    started_at: job.started_at,
    completed_at: job.completed_at,
    resumed_after_restart_at: str(meta[RESUMED_AFTER_RESTART_META_KEY]),
    source_unavailable_path: str(meta[SOURCE_UNAVAILABLE_META_KEY]),
    provider_id: str(meta['provider_id']),
    provider_model: str(meta['provider_model']),
    photo_run: photoRun,
    decides,
    summary,
    criteria:
      opts.detail && summary && opts.libraryDb && decides ? runMadeUnder(opts.libraryDb, job.id) : null,
    culling_profiles: opts.detail && opts.libraryDb ? runCullingProfiles(opts.libraryDb, job) : null,
    follow_ups: (opts.followUps ?? []).map((f) => ({ id: f.id, type: f.type, status: runStatusOf(f) })),
    pause: status === 'paused' ? readAiPause(meta) : null,
    wait: reading ?? (status === 'waiting' ? readAiWait(meta) : null),
    problem: status === 'failed' ? readAiProblem(meta) : null,
    preparation: opts.detail && photoRun && opts.libraryDb ? runPreparation(opts.libraryDb, job) : null,
  };
}

