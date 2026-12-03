/**
 * Which criteria versions photos were decided under, against the current ones, and the photos a change
 * on Criteria is shown against: those the latest culling run checked.
 */
import { parsePipelineSetting } from '../cull/default-pipeline.js';
import { isRunChoice } from '../cull/run-pipeline.js';
import type { PipelineSettingConfig } from '../cull/types.js';
import type { Db } from '../db/connection.js';
import { criterionVersionAt, currentCriterionVersion } from '../db/library/criterion-versions.js';
import { listCulledImageKeys } from '../db/library/cull-verdicts.js';
import { listRunPhotoKeys } from '../db/library/run-photos.js';
import { canonicalJson } from '../utils/canonical-json.js';
import { FORECAST_SUBJECT, type CriterionKind } from './content.js';

export interface CriterionRef {
  kind: CriterionKind;
  subject: string;
  name: string;
  version: number;
}

export interface CriteriaMadeUnder {
  /** The criteria most of the photos were decided under. */
  made_under: CriterionRef[];
  current: CriterionRef[];
  /** Newer criteria were saved since: what the photos show is not what the next run would decide. */
  outdated: boolean;
  /** When the latest of those decisions was made. */
  decided_at: string | null;
  /** The culling profiles were chosen for one run. On that run's results, `current` holds the same criteria at their current versions. */
  chosen_for_run: boolean;
}

function pipelineAt(db: Db, version: number): PipelineSettingConfig | null {
  const row = db.prepare('SELECT config_json FROM cull_pipeline_settings WHERE version = ?').get(version) as
    | { config_json: string }
    | undefined;
  return row ? parsePipelineSetting(JSON.parse(row.config_json)) : null;
}

function currentPipeline(db: Db): { version: number; config: PipelineSettingConfig } | null {
  const row = db.prepare('SELECT version, config_json FROM cull_pipeline_settings WHERE is_current = 1').get() as
    | { version: number; config_json: string }
    | undefined;
  return row ? { version: row.version, config: parsePipelineSetting(JSON.parse(row.config_json)) } : null;
}

function profileName(db: Db, slug: string, fallback: string): string {
  const row = db.prepare('SELECT name FROM cull_profiles WHERE slug = ?').get(slug) as { name: string } | undefined;
  return row?.name ?? fallback;
}

/** The criteria a pipeline setting decides with, each at the version given by `versionOf`. */
function refsFor(
  db: Db,
  config: PipelineSettingConfig,
  versionOf: (kind: CriterionKind, subject: string) => number | null,
  nameOf: (slug: string) => string,
): CriterionRef[] {
  const refs: CriterionRef[] = [];
  if (config.culling_profiles_enabled) {
    for (const p of config.culling_profiles) {
      const version = versionOf('culling_profile', p.profile_slug);
      if (version !== null) refs.push({ kind: 'culling_profile', subject: p.profile_slug, name: nameOf(p.profile_slug), version });
    }
  }
  if (config.score_forecast.enabled) {
    const version = versionOf('forecast', FORECAST_SUBJECT);
    if (version !== null) refs.push({ kind: 'forecast', subject: FORECAST_SUBJECT, name: 'Forecast', version });
  }
  return refs;
}

function currentRefsFor(db: Db, config: PipelineSettingConfig): CriterionRef[] {
  return refsFor(
    db,
    config,
    (kind, subject) => currentCriterionVersion(db, kind, subject)?.version ?? null,
    (slug) => profileName(db, slug, slug),
  );
}

/** The criteria now in use, each at its current version. */
export function currentCriteria(db: Db): CriterionRef[] {
  const pipe = currentPipeline(db);
  return pipe ? currentRefsFor(db, pipe.config) : [];
}

/**
 * The criteria of pipeline setting `psv` against the current ones: Criteria's, or with `againstRunChoice`
 * and a setting a run chose, the same criteria at their current versions.
 */
function madeUnderSetting(db: Db, psv: number, decidedAt: string | null, againstRunChoice: boolean): CriteriaMadeUnder | null {
  const config = pipelineAt(db, psv);
  if (!config) return null;
  const madeUnder = refsFor(
    db,
    config,
    (kind, subject) => criterionVersionAt(db, kind, subject, psv)?.version ?? null,
    (slug) => profileName(db, slug, slug),
  );
  const chosenForRun = isRunChoice(db, psv);
  const current = chosenForRun && againstRunChoice ? currentRefsFor(db, config) : currentCriteria(db);
  return {
    made_under: madeUnder,
    current,
    outdated: canonicalJson(madeUnder) !== canonicalJson(current),
    decided_at: decidedAt,
    chosen_for_run: chosenForRun,
  };
}

/** What the photos are decided under now, against Criteria's current criteria. Null when culling decided none. */
export function criteriaMadeUnder(db: Db, keys: readonly string[]): CriteriaMadeUnder | null {
  if (keys.length === 0) return null;
  const rows = db
    .prepare(
      `SELECT pipeline_setting_version AS psv, COUNT(*) AS n, MAX(decided_at) AS at FROM cull_verdicts
       WHERE verdict != 'pending' AND image_key IN (SELECT value FROM json_each(?))
       GROUP BY pipeline_setting_version ORDER BY n DESC, psv DESC`,
    )
    .all(JSON.stringify(keys)) as { psv: number; n: number; at: string }[];
  if (rows.length === 0) return null;
  const decidedAt = rows.reduce<string | null>((latest, r) => (latest === null || r.at > latest ? r.at : latest), null);
  return madeUnderSetting(db, rows[0]!.psv, decidedAt, false);
}

/**
 * What a culling run decided under, whatever decided its photos since; a run that chose its own profiles is
 * compared with the same profiles at their current versions. Null when the run did no culling.
 */
export function runMadeUnder(db: Db, jobId: string): CriteriaMadeUnder | null {
  const row = db
    .prepare(
      `SELECT pipeline_setting_version AS psv, COALESCE(finished_at, started_at) AS at FROM cull_runs
       WHERE kind = 'job' AND job_id = ? ORDER BY run_id DESC LIMIT 1`,
    )
    .get(jobId) as { psv: number; at: string } | undefined;
  return row ? madeUnderSetting(db, row.psv, row.at, true) : null;
}

export interface CheckedScope {
  /** The culling run whose photos these are; null when no run recorded its photos. */
  job_id: string | null;
  keys: string[];
}

/** The photos the latest culling run checked, or every photo culling has checked when no run recorded its own. */
export function latestCheckedScope(db: Db): CheckedScope {
  const hasRunPhotos =
    db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'run_photos'").get() !== undefined;
  if (hasRunPhotos) {
    const row = db
      .prepare(
        `SELECT job_id FROM cull_runs
         WHERE kind = 'job' AND job_id IS NOT NULL AND EXISTS (SELECT 1 FROM run_photos r WHERE r.job_id = cull_runs.job_id)
         ORDER BY run_id DESC LIMIT 1`,
      )
      .get() as { job_id: string } | undefined;
    if (row) {
      const checked = new Set(
        (db.prepare('SELECT image_key FROM cull_verdicts').all() as { image_key: string }[]).map((r) => r.image_key),
      );
      const keys = listRunPhotoKeys(db, row.job_id).filter((k) => checked.has(k));
      if (keys.length > 0) return { job_id: row.job_id, keys };
    }
  }
  return { job_id: null, keys: listCulledImageKeys(db) };
}
