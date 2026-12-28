/**
 * A photo's decision as the photographer reads it: Kept, Set aside or Not checked yet, and who decided
 * it — you, a culling profile, the Forecast, a local signal, or Fixer passing it.
 *
 * Your own decision (the latest of Keep and Set aside) wins over the summary row; a pending or missing
 * summary is "not checked yet".
 */
import { parsePipelineSetting } from '../../cull/default-pipeline.js';
import {
  EYE_STATE_CLOSED_DEFAULT,
  EYE_STATE_ID,
  FACES_POSE_ID,
  FACES_POSE_YAW_DEFAULT,
  SHARPNESS_BLURRED_DEFAULT,
  SHARPNESS_ID,
} from '../../cull/signals.js';
import type { Db } from '../connection.js';
import { latestUserDecisionActionSql } from './sent-by-hand.js';

export type PhotoDecisionState = 'kept' | 'set_aside' | 'not_checked';
export type DecidedBy = 'you' | 'culling_profile' | 'score_forecast' | 'signal' | 'fixer';
/** The "Why" filter: who set it aside or kept it, apart from Fixer passing it. */
export type DecisionWhy = 'you' | 'culling_profile' | 'score_forecast' | 'signal';

export interface PhotoDecisionReadout {
  decision: PhotoDecisionState;
  decided_by: DecidedBy | null;
  /** The culling profile that set it aside, by name. */
  decided_by_profile: string | null;
  /** The local signal that set it aside, by module id (`sharpness`, `faces+pose`, `eye state`). */
  decided_by_signal: string | null;
  /** The cut that signal applied when it decided the photo; null for any other decision. */
  decided_by_signal_threshold: number | null;
}

/** SQL for the decision of the photo whose key is `keyExpr`. */
export function photoDecisionSql(keyExpr: string): string {
  const own = latestUserDecisionActionSql(keyExpr);
  return `(CASE ${own}
    WHEN 'sent_by_hand' THEN 'kept'
    WHEN 'set_aside_by_hand' THEN 'set_aside'
    ELSE COALESCE(
      (SELECT CASE dv.verdict WHEN 'passed' THEN 'kept' WHEN 'filtered' THEN 'set_aside' END
       FROM cull_verdicts dv WHERE dv.image_key = ${keyExpr}),
      'not_checked')
  END)`;
}

/** SQL predicate: who decided the photo whose key is `keyExpr`. */
export function decisionWhySql(keyExpr: string, why: DecisionWhy): string {
  const own = latestUserDecisionActionSql(keyExpr);
  if (why === 'you') return `(${own} IS NOT NULL)`;
  const filtered =
    why === 'signal'
      ? "wv.filtered_by IS NULL AND wv.filtered_by_signal IS NOT NULL"
      : `wv.filtered_by = '${why}'`;
  return `(${own} IS NULL AND EXISTS (SELECT 1 FROM cull_verdicts wv WHERE wv.image_key = ${keyExpr}
    AND wv.verdict = 'filtered' AND ${filtered}))`;
}

const KEYS_PER_QUERY = 500;

function profileSlugOf(stageKey: string | null): string | null {
  if (!stageKey?.startsWith('culling_profile:')) return null;
  return stageKey.split(':')[1] ?? null;
}

/** The module id of a verdict's signal key (`sharpness@v1` → `sharpness`); null for a stage verdict. */
function signalIdOf(signalKey: string | null): string | null {
  if (!signalKey) return null;
  const id = signalKey.split('@')[0];
  return id ? id : null;
}

/** The cut a filter signal applies when its block stores no threshold of its own. */
function defaultThresholdFor(signalId: string): number | null {
  if (signalId === SHARPNESS_ID) return SHARPNESS_BLURRED_DEFAULT;
  if (signalId === FACES_POSE_ID) return FACES_POSE_YAW_DEFAULT;
  if (signalId === EYE_STATE_ID) return EYE_STATE_CLOSED_DEFAULT;
  return null;
}

/** The cut the signal applied under a pipeline setting, read from that setting — not the current one. */
function signalThresholdAt(db: Db, pipelineSettingVersion: number, signalId: string): number | null {
  const row = db.prepare('SELECT config_json FROM cull_pipeline_settings WHERE version = ?').get(pipelineSettingVersion) as
    | { config_json: string }
    | undefined;
  if (!row) return defaultThresholdFor(signalId);
  const block = parsePipelineSetting(JSON.parse(row.config_json)).local_signals?.find((b) => b.id === signalId);
  return block?.threshold ?? defaultThresholdFor(signalId);
}

const NO_DECISION: PhotoDecisionReadout = {
  decision: 'not_checked',
  decided_by: null,
  decided_by_profile: null,
  decided_by_signal: null,
  decided_by_signal_threshold: null,
};

/** Each photo's decision; photos culling never touched read "not checked yet". */
export function loadPhotoDecisions(db: Db, keys: readonly string[]): Map<string, PhotoDecisionReadout> {
  const out = new Map<string, PhotoDecisionReadout>();
  if (keys.length === 0) return out;
  const names = new Map(
    (db.prepare('SELECT slug, name FROM cull_profiles').all() as { slug: string; name: string }[]).map((r) => [
      r.slug,
      r.name,
    ]),
  );
  const thresholds = new Map<string, number | null>();
  const thresholdFor = (psv: number, signalId: string): number | null => {
    const cacheKey = `${psv}:${signalId}`;
    if (!thresholds.has(cacheKey)) thresholds.set(cacheKey, signalThresholdAt(db, psv, signalId));
    return thresholds.get(cacheKey) ?? null;
  };
  for (const key of keys) out.set(key, { ...NO_DECISION });
  for (let i = 0; i < keys.length; i += KEYS_PER_QUERY) {
    const chunk = keys.slice(i, i + KEYS_PER_QUERY);
    const placeholders = chunk.map(() => '?').join(',');
    const verdicts = db
      .prepare(
        `SELECT image_key, verdict, filtered_by, filtered_by_stage_key, filtered_by_signal, pipeline_setting_version
         FROM cull_verdicts WHERE image_key IN (${placeholders})`,
      )
      .all(...chunk) as {
      image_key: string;
      verdict: string;
      filtered_by: 'culling_profile' | 'score_forecast' | null;
      filtered_by_stage_key: string | null;
      filtered_by_signal: string | null;
      pipeline_setting_version: number;
    }[];
    for (const v of verdicts) {
      if (v.verdict === 'passed') {
        out.set(v.image_key, { ...NO_DECISION, decision: 'kept', decided_by: 'fixer' });
      } else if (v.verdict === 'filtered') {
        const slug = v.filtered_by === 'culling_profile' ? profileSlugOf(v.filtered_by_stage_key) : null;
        const signalId = v.filtered_by === null ? signalIdOf(v.filtered_by_signal) : null;
        out.set(v.image_key, {
          ...NO_DECISION,
          decision: 'set_aside',
          decided_by: v.filtered_by ?? (signalId !== null ? 'signal' : 'fixer'),
          decided_by_profile: slug ? (names.get(slug) ?? slug) : null,
          decided_by_signal: signalId,
          decided_by_signal_threshold: signalId !== null ? thresholdFor(v.pipeline_setting_version, signalId) : null,
        });
      }
    }
    const own = db
      .prepare(
        `SELECT image_key, action FROM cull_user_actions
         WHERE image_key IN (${placeholders}) AND action IN ('sent_by_hand','set_aside_by_hand') ORDER BY id`,
      )
      .all(...chunk) as { image_key: string; action: string }[];
    for (const a of own) {
      out.set(a.image_key, {
        ...NO_DECISION,
        decision: a.action === 'sent_by_hand' ? 'kept' : 'set_aside',
        decided_by: 'you',
      });
    }
  }
  return out;
}

export function loadPhotoDecision(db: Db, imageKey: string): PhotoDecisionReadout {
  return loadPhotoDecisions(db, [imageKey]).get(imageKey)!;
}
