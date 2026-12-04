/**
 * Everything the Criteria page shows: each criterion at its current version, which culling profiles run,
 * and the photos already checked with the criteria they were decided under.
 */
import { parsePipelineSetting, profilesCombine } from '../cull/default-pipeline.js';
import type { Db } from '../db/connection.js';
import {
  currentCriterionVersion,
  fixerCriterionContent,
  listCriterionVersions,
  type CriterionVersion,
} from '../db/library/criterion-versions.js';
import { listCullProfiles } from '../db/library/cull-profiles-read.js';
import { listPerspectives } from '../db/library/scores.js';
import { FORECAST_SUBJECT, type CriterionContentByKind, type CriterionKind } from './content.js';
import { criteriaMadeUnder, latestCheckedScope, type CriteriaMadeUnder } from './made-under.js';
import type { CullingSetup } from './save.js';

interface Saved<K extends CriterionKind> {
  version: number;
  saved_at: string;
  by_fixer: boolean;
  has_fixer_version: boolean;
  content: CriterionContentByKind[K];
}

function saved<K extends CriterionKind>(db: Db, kind: K, subject: string): Saved<K> | null {
  const v = currentCriterionVersion(db, kind, subject);
  if (!v) return null;
  return {
    version: v.version,
    saved_at: v.created_at,
    by_fixer: v.by_fixer,
    has_fixer_version: fixerCriterionContent(db, kind, subject) !== null,
    content: v.content,
  };
}

export interface CriteriaOverview {
  profiles: ({ slug: string; active: boolean; measured: boolean } & Saved<'culling_profile'>)[];
  setup: CullingSetup;
  forecast: Saved<'forecast'>;
  perspectives: ({ slug: string; active: boolean } & Saved<'perspective'>)[];
  checked: { job_id: string | null; photos: number; made_under: CriteriaMadeUnder | null };
}

function setupOf(db: Db): CullingSetup {
  const row = db.prepare('SELECT config_json FROM cull_pipeline_settings WHERE is_current = 1').get() as
    | { config_json: string }
    | undefined;
  if (!row) {
    return { active_profiles: [], culling_profiles_enabled: false, culling_profiles_filter_enabled: true, profiles_combine: 'any' };
  }
  const config = parsePipelineSetting(JSON.parse(row.config_json));
  return {
    active_profiles: config.culling_profiles.map((p) => p.profile_slug),
    culling_profiles_enabled: config.culling_profiles_enabled,
    culling_profiles_filter_enabled: config.culling_profiles_filter_enabled,
    profiles_combine: profilesCombine(config),
  };
}

export function criteriaOverview(db: Db): CriteriaOverview {
  const setup = setupOf(db);
  const profiles = listCullProfiles(db).flatMap((p) => {
    const s = saved(db, 'culling_profile', p.slug);
    return s ? [{ slug: p.slug, active: setup.active_profiles.includes(p.slug), measured: p.measured, ...s }] : [];
  });
  const perspectives = listPerspectives(db).flatMap((p) => {
    const s = saved(db, 'perspective', p.slug);
    return s ? [{ slug: p.slug, active: p.active === 1, ...s }] : [];
  });
  // The Forecast always exists: with no questions saved it holds none.
  const forecast = saved(db, 'forecast', FORECAST_SUBJECT)!;
  const scope = latestCheckedScope(db);
  return {
    profiles,
    setup,
    forecast,
    perspectives,
    checked: { job_id: scope.job_id, photos: scope.keys.length, made_under: criteriaMadeUnder(db, scope.keys) },
  };
}

export interface CriterionHistoryEntry {
  version: number;
  change: string;
  by_fixer: boolean;
  created_at: string;
  current: boolean;
  content: CriterionContentByKind[CriterionKind];
}

/** Every version, newest first, and Fixer's own to restore. */
export function criterionHistory(
  db: Db,
  kind: CriterionKind,
  subject: string,
): { versions: CriterionHistoryEntry[]; fixer: CriterionContentByKind[CriterionKind] | null } | null {
  const all: CriterionVersion[] = listCriterionVersions(db, kind, subject);
  if (all.length === 0) return null;
  const top = all.at(-1)!.version;
  return {
    versions: [...all].reverse().map((v) => ({
      version: v.version,
      change: v.change,
      by_fixer: v.by_fixer,
      created_at: v.created_at,
      current: v.version === top,
      content: v.content,
    })),
    fixer: fixerCriterionContent(db, kind, subject),
  };
}
