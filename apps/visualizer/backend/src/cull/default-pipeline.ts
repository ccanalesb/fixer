/**
 * The pipeline setting a library starts with, and the check that a stored one still has its shape.
 *
 * Default: the Default culling profile at 7 and 10 levels, *video lenient* on each, filtered only when both level sets filter; the Score forecast filters when the highest P(≥ 8) is
 * below 0.45, the cut for the Decide model Fixer offers (SenseNova-Decision-4B Q4): about 72% of photos
 * go on and about 89% of the ones kimi rated 8 or more are kept. A new library has no models, so both
 * stages start off; the culling profile's filter starts on, so turning the culling profile on filters
 * with its rule.
 */
import type { PipelineSettingConfig, ProfileRule, ProfilesCombine, ScoreForecastSetting } from './types.js';
import { SHARPNESS_BLURRED_DEFAULT, SHARPNESS_ID, FACES_POSE_ID, FACES_POSE_YAW_DEFAULT, EYE_STATE_ID, EYE_STATE_CLOSED_DEFAULT, CULL_NOT_SELECTED_ID } from './signals.js';

export const DEFAULT_SCORE_FORECAST: ScoreForecastSetting = {
  enabled: false,
  threshold: 0.45,
  high_from_level: 8,
  excused_at: 0.5,
};

export function defaultPipelineSetting(profileSlug: string, rule: ProfileRule): PipelineSettingConfig {
  return {
    culling_profiles_enabled: false,
    culling_profiles_filter_enabled: true,
    culling_profiles: [{ profile_slug: profileSlug, rule }],
    score_forecast: { ...DEFAULT_SCORE_FORECAST },
    local_signals: [
      { id: SHARPNESS_ID, enabled: false, threshold: SHARPNESS_BLURRED_DEFAULT },
      { id: FACES_POSE_ID, enabled: false, threshold: FACES_POSE_YAW_DEFAULT },
      { id: EYE_STATE_ID, enabled: false, threshold: EYE_STATE_CLOSED_DEFAULT },
      { id: CULL_NOT_SELECTED_ID, enabled: false },
    ],
  };
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function parseProfileRule(raw: unknown): ProfileRule {
  if (!isObject(raw) || !isObject(raw.level_sets) || !isObject(raw.filter_rule)) {
    throw new Error('culling profile rule: level_sets and filter_rule are required');
  }
  if (raw.combine !== 'every' && raw.combine !== 'any') {
    throw new Error("culling profile rule: combine must be 'every' or 'any'");
  }
  const type = raw.filter_rule.type;
  if (type !== 'all_fail' && type !== 'n_fail_unless_strong' && type !== 'mean_fail') {
    throw new Error(`culling profile rule: unknown filter rule ${String(type)}`);
  }
  return raw as unknown as ProfileRule;
}

/** A stored `config_json`, refused loudly rather than half-applied when it lost its shape. */
export function parsePipelineSetting(raw: unknown): PipelineSettingConfig {
  if (!isObject(raw) || !Array.isArray(raw.culling_profiles) || !isObject(raw.score_forecast)) {
    throw new Error('cull pipeline setting: culling_profiles and score_forecast are required');
  }
  if (typeof raw.culling_profiles_enabled !== 'boolean' || typeof raw.culling_profiles_filter_enabled !== 'boolean') {
    throw new Error('cull pipeline setting: culling_profiles_enabled and culling_profiles_filter_enabled are required');
  }
  for (const r of raw.culling_profiles) {
    if (!isObject(r) || typeof r.profile_slug !== 'string') {
      throw new Error('cull pipeline setting: every culling profile needs a profile_slug');
    }
    parseProfileRule(r.rule);
  }
  if (raw.profiles_combine !== undefined && raw.profiles_combine !== 'any' && raw.profiles_combine !== 'all') {
    throw new Error("cull pipeline setting: profiles_combine must be 'any' or 'all'");
  }
  if (raw.local_signals !== undefined) {
    if (!Array.isArray(raw.local_signals)) throw new Error('cull pipeline setting: local_signals must be an array');
    for (const b of raw.local_signals) {
      if (!isObject(b) || typeof b.id !== 'string' || typeof b.enabled !== 'boolean') {
        throw new Error('cull pipeline setting: every local signal needs an id and enabled');
      }
      if (b.threshold !== undefined && typeof b.threshold !== 'number') {
        throw new Error('cull pipeline setting: a local signal threshold must be a number');
      }
    }
  }
  return raw as unknown as PipelineSettingConfig;
}

/** How several culling profiles combine; a setting saved before the choice existed combines with "any". */
export const profilesCombine = (config: PipelineSettingConfig): ProfilesCombine => config.profiles_combine ?? 'any';

/** The config with `combine`, written only when it is "all" so a setting that never chose stays as it was. */
export function withProfilesCombine(config: PipelineSettingConfig, combine: ProfilesCombine): PipelineSettingConfig {
  const { profiles_combine: _, ...rest } = config;
  return combine === 'all' ? { ...rest, profiles_combine: 'all' } : rest;
}
