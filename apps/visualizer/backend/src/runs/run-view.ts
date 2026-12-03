/**
 * A run as the photographer follows it: one top-level job, its photos, and what
 * became of them.
 *
 * The words are the frontend's; this module returns the facts they are built
 * from — a status, the name, the photo counts and the follow-up jobs.
 */
import { criteriaMadeUnder, type CriteriaMadeUnder } from '../criteria/made-under.js';
import { parsePipelineSetting, profilesCombine } from '../cull/default-pipeline.js';
import { configForRun, isRunChoice, readRunProfileChoice } from '../cull/run-pipeline.js';
import type { PipelineSettingConfig, ProfilesCombine } from '../cull/types.js';
import type { Db } from '../db/connection.js';
import { getCurrentPipelineSetting } from '../db/library/cull-pipeline.js';
import { getCullProfile } from '../db/library/cull-profiles-read.js';
import { canonicalJson } from '../utils/canonical-json.js';
import type { JobRow } from '../db/jobs/jobs.js';
import { listRunPhotoKeys, runPhotosByDecision } from '../db/library/run-photos.js';
import { RESUMED_AFTER_RESTART_META_KEY } from '../jobs/processor.js';
import { runScopeCatalogKeys, SOURCE_UNAVAILABLE_META_KEY } from '../jobs/handlers/catalog-cache.js';
import { firstCatalogImportCompleted } from '../db/library/bootstrap.js';
import { embeddedImageKeys, listCatalogKeysForClipEmbedForce } from '../db/library/embeddings.js';
import { readAiPause, readAiProblem, readAiWait, type AiPause, type AiWait } from '../jobs/interruption.js';
import { RUN_NAME_META_KEY, RUN_PHOTO_COUNT_META_KEY } from '../jobs/handlers/run-scope.js';
import { selectKeysWithDescribeWork, selectKeysWithScoreWork } from '../jobs/handlers/work-keys.js';

export type RunStatus = 'queued' | 'running' | 'paused' | 'waiting' | 'stopped' | 'failed' | 'finished';

/** Run types that decide photos, describe them, or score them. */
const CULLS = new Set(['batch_analyze', 'batch_cull_photos_before_scoring']);
const DESCRIBES = new Set(['batch_analyze', 'batch_describe']);
const SCORES = new Set(['batch_analyze', 'batch_score']);

/** Whether a run of this type works on a set of photos it records. */
export function isPhotoRunType(type: string): boolean {
  return CULLS.has(type) || DESCRIBES.has(type) || SCORES.has(type);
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

/** The run's photos, grouped the way its results page filters them. */
export function runPhotoGroups(db: Db, job: Pick<JobRow, 'id' | 'type' | 'metadata'>): RunPhotoGroups {
  const all = listRunPhotoKeys(db, job.id);
  const byDecision = runPhotosByDecision(db, job.id);
  const toDo = new Set(CULLS.has(job.type) ? byDecision.undecided : []);
  const setAside = new Set(byDecision.setAside);
  const selection = all.filter((k) => !setAside.has(k)).map((k) => [k, 'catalog'] as const);
  // Missing work only: a forced run's redo of finished photos is not "still to do".
  const meta = { ...job.metadata, force: false };
  if (selection.length > 0 && DESCRIBES.has(job.type)) {
    for (const k of selectKeysWithDescribeWork(db, meta, selection)) toDo.add(k);
  }
  if (selection.length > 0 && SCORES.has(job.type)) {
    for (const k of selectKeysWithScoreWork(db, meta, selection)) toDo.add(k);
  }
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
  job: Pick<JobRow, 'id' | 'type' | 'metadata'>,
  decision: RunDecisionFilter | null,
): string[] {
  if (decision === null) return listRunPhotoKeys(db, job.id);
  if (decision === 'to_do') return runPhotoGroups(db, job).toDo;
  const byDecision = runPhotosByDecision(db, job.id);
  return decision === 'kept' ? byDecision.kept : byDecision.setAside;
}

export interface RunSummary {
  photos: number;
  kept: number;
  set_aside: number;
  /** `null` when not worked out (a finished run in a list). */
  to_do: number | null;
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
  };
}

export interface RunCullingProfiles {
  names: string[];
  combine: ProfilesCombine;
  /** Chosen in Review and start for this run only, not Criteria's active ones. */
  chosen_for_run: boolean;
}

/** What the run decided under once it started culling; before, what it will use. */
export function runCullingProfiles(db: Db, job: Pick<JobRow, 'id' | 'type' | 'metadata'>): RunCullingProfiles | null {
  if (!CULLS.has(job.type)) return null;
  const started = db
    .prepare(
      `SELECT s.version, s.config_json FROM cull_runs r JOIN cull_pipeline_settings s ON s.version = r.pipeline_setting_version
       WHERE r.job_id = ? ORDER BY r.run_id DESC LIMIT 1`,
    )
    .get(job.id) as { version: number; config_json: string } | undefined;
  let config: PipelineSettingConfig;
  let chosen: boolean;
  if (started) {
    config = parsePipelineSetting(JSON.parse(started.config_json));
    chosen = isRunChoice(db, started.version);
  } else {
    const current = getCurrentPipelineSetting(db).config;
    config = configForRun(db, current, readRunProfileChoice(job.metadata ?? {}));
    chosen = canonicalJson(config) !== canonicalJson(current);
  }
  if (!config.culling_profiles_enabled || config.culling_profiles.length === 0) return null;
  const names = config.culling_profiles.map(
    (p) => getCullProfile(db, p.profile_slug)?.name ?? p.profile_slug,
  );
  return { names, combine: profilesCombine(config), chosen_for_run: chosen };
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

export function runSummary(db: Db, job: Pick<JobRow, 'id' | 'type' | 'metadata'>, withToDo: boolean): RunSummary {
  if (withToDo) {
    const g = runPhotoGroups(db, job);
    return { photos: g.all.length, kept: g.kept.length, set_aside: g.setAside.length, to_do: g.toDo.length };
  }
  const byDecision = runPhotosByDecision(db, job.id);
  return {
    photos: byDecision.kept.length + byDecision.setAside.length + byDecision.undecided.length,
    kept: byDecision.kept.length,
    set_aside: byDecision.setAside.length,
    to_do: null,
  };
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
  const status = runStatusOf(job);
  const photoRun = isPhotoRunType(job.type);
  const hasPhotos = typeof meta[RUN_PHOTO_COUNT_META_KEY] === 'number';
  const summary =
    photoRun && hasPhotos && opts.libraryDb
      ? runSummary(opts.libraryDb, job, Boolean(opts.detail) || status !== 'finished')
      : null;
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
    summary,
    criteria:
      opts.detail && summary && opts.libraryDb && CULLS.has(job.type)
        ? criteriaMadeUnder(opts.libraryDb, listRunPhotoKeys(opts.libraryDb, job.id))
        : null,
    culling_profiles: opts.detail && opts.libraryDb ? runCullingProfiles(opts.libraryDb, job) : null,
    follow_ups: (opts.followUps ?? []).map((f) => ({ id: f.id, type: f.type, status: runStatusOf(f) })),
    pause: status === 'paused' ? readAiPause(meta) : null,
    wait: status === 'waiting' ? readAiWait(meta) : null,
    problem: status === 'failed' ? readAiProblem(meta) : null,
    preparation: opts.detail && photoRun && opts.libraryDb ? runPreparation(opts.libraryDb, job) : null,
  };
}

