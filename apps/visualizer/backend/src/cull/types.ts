/**
 * Culling's shapes: culling profiles, the pipeline setting, stages and their answers.
 *
 * A **stage** is one thing a model answers per photo, through its System One endpoint: a culling
 * profile at one level set, or the Score forecast. Stages are what get versioned and stored; the pipeline setting says
 * how their answers become a verdict.
 */
import type { SystemOneQuestion } from '../systemone/question.js';

export type CullVerdict = 'filtered' | 'passed';
export type CullSummaryVerdict = CullVerdict | 'pending';
export const STAGE_KINDS = ['culling_profile', 'score_forecast'] as const;
export type StageKind = (typeof STAGE_KINDS)[number];

/** Why a culling stage that is on cannot run, known locally (`stage-resolver.ts`). */
export const STAGE_PROBLEMS = ['no_model', 'converting', 'parked', 'removed', 'no_questions'] as const;
export type StageProblem = (typeof STAGE_PROBLEMS)[number];

/** The text a culling profile's model is asked: versioned, so a change makes a new stage version. */
export interface ProfileDefinition {
  dimensions: { slug: string; name: string; question: string }[];
  /** Levels per dimension, lowest first; every dimension has the same count within a set. */
  level_sets: { id: string; levels: Record<string, string[]> }[];
}

/**
 * When a dimension fails, all of these listed fail (`all_fail`, the default "video lenient" on point of
 * tension and connotation), N or more fail unless one is strong, or the average level fails.
 */
export type FilterRule =
  | { type: 'all_fail'; dimensions: string[] }
  | { type: 'n_fail_unless_strong'; n: number }
  | { type: 'mean_fail' };

/** How a profile's answers become filtered / passed: not versioned, re-decided from stored answers. */
export interface ProfileRule {
  /** Levels are 1-based; a dimension fails at or below `fails_at_most`, is strong at or above `strong_at_least`. */
  level_sets: Record<string, { fails_at_most: number; strong_at_least: number }>;
  /** With several level sets: filter when every set filters, or when any does. */
  combine: 'every' | 'any';
  filter_rule: FilterRule;
  /** Which level-set readout counts toward Lightroom stars (defaults to every). */
  stars_strong_from?: '7' | '10' | 'every' | 'any';
}

export interface PipelineProfile {
  profile_slug: string;
  /** Snapshot of the profile's rule, so a pipeline-setting version says exactly how a photo was decided. */
  rule: ProfileRule;
}

export interface ScoreForecastSetting {
  enabled: boolean;
  /** Filter when the highest P(AI score ≥ `high_from_level`) is below this. */
  threshold: number;
  high_from_level: number;
  /** An optional question is left out of the highest when its "applies?" P(no) is at least this. */
  excused_at: number;
}

/**
 * One local vision signal's module block in the pipeline setting's "Local signals" section: the one
 * reusable per-signal shape for config and UI (`{id, on/off, threshold}`), from ADR-0024.
 * Only `filter` signals take a `threshold`; the block stays `{id, enabled}` for priority and
 * annotation signals.
 */
export interface LocalSignalBlock {
  id: string;
  enabled: boolean;
  threshold?: number;
}

/**
 * Stored, versioned, in `cull_pipeline_settings`. Every stage that is on is answered on every photo, so
 * a switch change re-decides from stored answers.
 */
export interface PipelineSettingConfig {
  /** Every photo answers the culling profiles; they give Lightroom stars and reject. */
  culling_profiles_enabled: boolean;
  /** A photo a culling profile's rule filters is not described or scored. */
  culling_profiles_filter_enabled: boolean;
  culling_profiles: PipelineProfile[];
  /** With several culling profiles: set a photo aside when any of them says so, or only when all do. Absent is "any". */
  profiles_combine?: ProfilesCombine;
  score_forecast: ScoreForecastSetting;
  /**
   * The local vision-signal layer's module blocks. Each is opt-in and default-off; a `filter` signal
   * filters only when its block is enabled. Absent on a setting saved before the layer existed.
   */
  local_signals?: LocalSignalBlock[];
}

export type ProfilesCombine = 'any' | 'all';

/** A stage at its current version, with exactly what its model is asked. */
export interface ResolvedStage {
  stageKey: string;
  kind: StageKind;
  versionId: number;
  /** The model's identity on its System One endpoint. */
  modelId: string;
  /** Profile stages only. */
  profileSlug: string | null;
  levelSet: string | null;
  /** Question id → question. Profile ids are `<level set>|<dimension>`; forecast ids are the Score forecast's own. */
  questions: Record<string, SystemOneQuestion>;
}

/**
 * One stage's answers: level probabilities, lowest first, by dimension slug (profile stages) or by
 * Score forecast question id.
 */
export type StageAnswers = Record<string, number[]>;

export interface StageDecision {
  verdict: CullVerdict;
  /** What produced it: rule or threshold and the readout. Stored with the stage row. */
  detail: Record<string, unknown>;
}

export interface PhotoDecision {
  verdict: CullSummaryVerdict;
  filteredBy: StageKind | null;
  filteredByStageKey: string | null;
  /** The local vision signal that set the photo aside, as `id@version`, when a filter signal decided it. */
  filteredBySignal: string | null;
  /** Stages this photo still needs answered. */
  pendingStages: string[];
  /** Highest P(≥ 8) over the Score forecast questions; null without a forecast answer. */
  scoreForecastP8: number | null;
  /** Passed only because the user sent it by hand: the stages alone would have filtered it. */
  sentByHandOverride: boolean;
  /** Filtered because the user set it aside, whatever the stages say. */
  setAsideByHand: boolean;
  /**
   * What the culling profiles' rules say, whether or not they filter: Lightroom reject follows it.
   * Null while a profile is unanswered, and with the culling profiles off.
   */
  cullingProfileVerdict: CullVerdict | null;
  stages: Record<string, StageDecision>;
}
