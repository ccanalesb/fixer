/**
 * The pipeline setting one run decides under: Criteria's, or — when Review and start chose other culling
 * profiles or another combination for this run only — a setting made for that choice, never current.
 * Every decision names the setting that made it, so a run's own choice is stored and shown like any other,
 * and Criteria's default set is left as it was.
 */
import { canonicalJson } from '../utils/canonical-json.js';
import { nowIsoUtc } from '../utils/datetime.js';
import type { Db } from '../db/connection.js';
import { getCurrentPipelineSetting, RUN_CHOICE_NOTE, type PipelineSetting } from '../db/library/cull-pipeline.js';
import { getCullProfile } from '../db/library/cull-profiles-read.js';
import { libraryWrite } from '../db/library/write.js';
import { parsePipelineSetting, profilesCombine, withProfilesCombine } from './default-pipeline.js';
import type { PipelineSettingConfig, ProfilesCombine } from './types.js';

export interface RunProfileChoice {
  /** The culling profiles this run uses; null uses Criteria's active ones. */
  profiles: string[] | null;
  /** Null combines them as Criteria does. */
  combine: ProfilesCombine | null;
}

export const NO_RUN_CHOICE: RunProfileChoice = { profiles: null, combine: null };

/** Job metadata keys the choice is stored under. */
export const RUN_PROFILES_META_KEY = 'culling_profiles';
export const RUN_COMBINE_META_KEY = 'profiles_combine';

export function readRunProfileChoice(metadata: Record<string, unknown>): RunProfileChoice {
  const raw = metadata[RUN_PROFILES_META_KEY];
  const combine = metadata[RUN_COMBINE_META_KEY];
  return {
    profiles: Array.isArray(raw) && raw.length > 0 ? raw.map(String) : null,
    combine: combine === 'any' || combine === 'all' ? combine : null,
  };
}

/**
 * `config` with the run's choice. The chosen profiles keep Criteria's order, then the others in the order
 * chosen; a profile Criteria runs keeps its rule as saved there. A profile that no longer exists is left out.
 */
export function configForRun(db: Db, config: PipelineSettingConfig, choice: RunProfileChoice): PipelineSettingConfig {
  if (!config.culling_profiles_enabled) return config;
  let profiles = config.culling_profiles;
  if (choice.profiles !== null) {
    const chosen = new Set(choice.profiles);
    const kept = config.culling_profiles.filter((p) => chosen.has(p.profile_slug));
    const added = choice.profiles.flatMap((slug) => {
      if (kept.some((p) => p.profile_slug === slug)) return [];
      const profile = getCullProfile(db, slug);
      return profile ? [{ profile_slug: slug, rule: profile.rule }] : [];
    });
    if (kept.length + added.length > 0) profiles = [...kept, ...added];
  }
  return withProfilesCombine({ ...config, culling_profiles: profiles }, choice.combine ?? profilesCombine(config));
}

/** Whether a pipeline setting was made for one run's choice. */
export function isRunChoice(db: Db, version: number): boolean {
  const row = db.prepare('SELECT note, is_current FROM cull_pipeline_settings WHERE version = ?').get(version) as
    | { note: string; is_current: number }
    | undefined;
  return row?.is_current === 0 && row.note === RUN_CHOICE_NOTE;
}

/**
 * The setting this run decides under. Criteria's current one when the choice changes nothing; otherwise
 * one made for the choice since Criteria last changed — reused, so a run resumed after a restart keeps it.
 */
export function pipelineSettingForRun(db: Db, choice: RunProfileChoice): PipelineSetting {
  const current = getCurrentPipelineSetting(db);
  const config = configForRun(db, current.config, choice);
  const wanted = canonicalJson(config);
  if (wanted === canonicalJson(current.config)) return current;
  return libraryWrite(db, () => {
    const made = db
      .prepare(
        `SELECT version, config_json FROM cull_pipeline_settings
         WHERE is_current = 0 AND note = ? AND version > ? ORDER BY version DESC`,
      )
      .all(RUN_CHOICE_NOTE, current.version) as { version: number; config_json: string }[];
    const same = made.find((r) => canonicalJson(parsePipelineSetting(JSON.parse(r.config_json))) === wanted);
    if (same) return { version: same.version, config };
    const info = db
      .prepare('INSERT INTO cull_pipeline_settings (config_json, is_current, created_at, note) VALUES (?, 0, ?, ?)')
      .run(JSON.stringify(config), nowIsoUtc(), RUN_CHOICE_NOTE);
    return { version: Number(info.lastInsertRowid), config };
  });
}
