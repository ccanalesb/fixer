/**
 * A work request: what Review and start is asked to do, on which photos, with which models.
 *
 * The same request is stored as a draft while the photographer edits it, turned into a plan
 * (counts, readiness, estimate) and finally into one job.
 */
import { RUN_COMBINE_META_KEY, RUN_PROFILES_META_KEY } from '../cull/run-pipeline.js';
import type { ProfilesCombine } from '../cull/types.js';
import { TAKEN_IN_LAST_DAYS_META_KEY } from '../jobs/handlers/common.js';

export type ScopeKind = 'all' | 'folder' | 'dates' | 'selection';

export interface WorkScope {
  kind: ScopeKind;
  /** `folder`: the folder, at any depth below it. */
  folder: string | null;
  /** `dates`: `'<N>months'` (rolling window) or a four-digit year. */
  date_filter: string | null;
  /** `selection`: the photos chosen elsewhere. */
  image_keys: string[] | null;
  /** `selection`: what the photographer called it where they chose it. */
  label: string | null;
  /**
   * `selection` chosen as the photos taken in the last N days: the run takes them again when it
   * records its photos, so it also has the ones found after the selection was made.
   */
  last_days?: number | null;
}

/** Which kind of work runs. Culling runs first whenever its stages are on in Criteria. */
export type RunStage = 'all' | 'cull' | 'describe' | 'score';

export interface WorkRequest {
  scope: WorkScope;
  min_rating: number | null;
  describe: boolean;
  score: boolean;
  /** Perspectives to score through; null means every active one. */
  perspective_slugs: string[] | null;
  /** A model chosen for this run only; null uses the one set in AI helpers. */
  model: { provider_id: string; model: string | null } | null;
  /** Redo work already done, per capability. */
  redo: { cull: boolean; describe: boolean; score: boolean };
  max_workers: number;
  backfill_visual_tags: boolean;
  /** Decide again from the answers already stored, under the current criteria: no AI, nothing described or scored. */
  redecide_only: boolean;
  /** Culling profiles chosen for this run only; null uses Criteria's active ones. */
  culling_profiles: string[] | null;
  /** How this run combines several profiles; null combines them as Criteria does. */
  profiles_combine: ProfilesCombine | null;
}

export const DEFAULT_WORK_REQUEST: WorkRequest = {
  scope: { kind: 'all', folder: null, date_filter: null, image_keys: null, label: null },
  min_rating: null,
  describe: true,
  score: true,
  perspective_slugs: null,
  model: null,
  redo: { cull: false, describe: false, score: false },
  max_workers: 4,
  backfill_visual_tags: false,
  redecide_only: false,
  culling_profiles: null,
  profiles_combine: null,
};

/** A stored request, read leniently: anything missing or malformed takes the default. */
export function normalizeWorkRequest(raw: unknown): WorkRequest {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const s = (r['scope'] && typeof r['scope'] === 'object' ? r['scope'] : {}) as Record<string, unknown>;
  const redo = (r['redo'] && typeof r['redo'] === 'object' ? r['redo'] : {}) as Record<string, unknown>;
  const model = r['model'] && typeof r['model'] === 'object' ? (r['model'] as Record<string, unknown>) : null;
  const kind: ScopeKind = ['all', 'folder', 'dates', 'selection'].includes(String(s['kind']))
    ? (String(s['kind']) as ScopeKind)
    : 'all';
  const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);
  const keys = Array.isArray(s['image_keys']) ? s['image_keys'].map(String) : null;
  const lastDays = typeof s['last_days'] === 'number' && s['last_days'] >= 1 ? Math.trunc(s['last_days']) : null;
  const rating = typeof r['min_rating'] === 'number' && r['min_rating'] >= 1 ? Math.trunc(r['min_rating']) : null;
  const workers = typeof r['max_workers'] === 'number' && r['max_workers'] >= 1 ? Math.trunc(r['max_workers']) : 4;
  return {
    scope: {
      kind,
      folder: kind === 'folder' ? str(s['folder']) : null,
      date_filter: kind === 'dates' ? str(s['date_filter']) : null,
      image_keys: kind === 'selection' ? keys : null,
      label: kind === 'selection' ? str(s['label']) : null,
      ...(kind === 'selection' && lastDays !== null ? { last_days: lastDays } : {}),
    },
    min_rating: rating,
    describe: r['redecide_only'] ? false : r['describe'] === undefined ? true : Boolean(r['describe']),
    score: r['redecide_only'] ? false : r['score'] === undefined ? true : Boolean(r['score']),
    perspective_slugs: Array.isArray(r['perspective_slugs']) ? r['perspective_slugs'].map(String) : null,
    model: model && str(model['provider_id']) ? { provider_id: String(model['provider_id']), model: str(model['model']) } : null,
    redo: { cull: Boolean(redo['cull']), describe: Boolean(redo['describe']), score: Boolean(redo['score']) },
    max_workers: Math.min(workers, 16),
    backfill_visual_tags: Boolean(r['backfill_visual_tags']),
    redecide_only: Boolean(r['redecide_only']),
    culling_profiles:
      Array.isArray(r['culling_profiles']) && r['culling_profiles'].length > 0 ? r['culling_profiles'].map(String) : null,
    profiles_combine: r['profiles_combine'] === 'any' || r['profiles_combine'] === 'all' ? r['profiles_combine'] : null,
  };
}

/** `last_months` / `year` for a `dates` scope, the keys every job reads its window from. */
function dateWindowMetadata(dateFilter: string | null): Record<string, unknown> {
  if (dateFilter === null) return {};
  const months = /^(\d+)months$/.exec(dateFilter);
  if (months) return { date_filter: dateFilter, last_months: Number(months[1]) };
  if (/^\d{4}$/.test(dateFilter)) return { date_filter: dateFilter, year: dateFilter };
  return {};
}

/** The selection part of a job's metadata: scope, rating, perspectives, model, workers. */
export function scopeMetadata(request: WorkRequest): Record<string, unknown> {
  const { scope } = request;
  const metadata: Record<string, unknown> = {
    image_type: 'catalog',
    whole_scope: true,
    max_workers: request.max_workers,
  };
  if (scope.kind === 'folder' && scope.folder) metadata['folder'] = scope.folder;
  if (scope.kind === 'dates') Object.assign(metadata, dateWindowMetadata(scope.date_filter));
  if (scope.kind === 'selection' && scope.image_keys?.length) metadata['image_keys'] = [...scope.image_keys];
  if (scope.kind === 'selection' && scope.last_days) metadata[TAKEN_IN_LAST_DAYS_META_KEY] = scope.last_days;
  if (request.min_rating !== null) metadata['min_rating'] = request.min_rating;
  if (request.perspective_slugs?.length) metadata['perspective_slugs'] = [...request.perspective_slugs];
  if (request.model) {
    metadata['provider_id'] = request.model.provider_id;
    if (request.model.model) metadata['provider_model'] = request.model.model;
  }
  if (request.culling_profiles?.length) metadata[RUN_PROFILES_META_KEY] = [...request.culling_profiles];
  if (request.profiles_combine) metadata[RUN_COMBINE_META_KEY] = request.profiles_combine;
  return metadata;
}

export const CULL_ONLY_JOB_TYPE = 'batch_cull_photos_before_scoring';
export const REDECIDE_JOB_TYPE = 'batch_redecide_cull_verdicts_from_stored_answers';

/** What the run is called: what its photos were chosen as in Review and start. */
export function scopeRunName(scope: WorkScope): string | null {
  switch (scope.kind) {
    case 'all':
      return 'The whole archive';
    case 'folder': {
      const name = (scope.folder ?? '').replace(/[\\/]+$/, '').split(/[\\/]/).pop()?.trim();
      return name || null;
    }
    case 'dates': {
      const months = /^(\d+)months$/.exec(scope.date_filter ?? '');
      if (months) return Number(months[1]) === 1 ? 'Last month' : `Last ${months[1]} months`;
      return scope.date_filter;
    }
    case 'selection':
      return scope.label;
  }
}

/** The job one request becomes: its type and metadata. */
export function jobForRequest(
  request: WorkRequest,
  stage: RunStage = 'all',
): { type: string; metadata: Record<string, unknown> } {
  const name = scopeRunName(request.scope);
  const base = { ...scopeMetadata(request), ...(name ? { run_name: name } : {}) };
  if (request.redecide_only) return { type: REDECIDE_JOB_TYPE, metadata: base };
  const describe = stage === 'all' ? request.describe : stage === 'describe';
  const score = stage === 'all' ? request.score : stage === 'score';
  if (describe && score) {
    return {
      type: 'batch_analyze',
      metadata: {
        ...base,
        force_cull: request.redo.cull,
        force_describe: request.redo.describe,
        force_score: request.redo.score,
        backfill_visual_tags: request.backfill_visual_tags && !request.redo.describe && !request.redo.score,
      },
    };
  }
  if (describe) {
    return {
      type: 'batch_describe',
      metadata: {
        ...base,
        force: request.redo.describe,
        backfill_visual_tags: request.backfill_visual_tags && !request.redo.describe,
      },
    };
  }
  if (score) return { type: 'batch_score', metadata: { ...base, force: request.redo.score } };
  return { type: CULL_ONLY_JOB_TYPE, metadata: { ...base, force_cull: request.redo.cull } };
}
