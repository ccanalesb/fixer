/**
 * A photo's decision as the photographer reads it: Kept, Set aside or Not checked yet, and who decided
 * it — you, a culling profile, the Forecast, or Fixer passing it.
 *
 * Your own decision (the latest of Keep and Set aside) wins over the summary row; a pending or missing
 * summary is "not checked yet".
 */
import type { Db } from '../connection.js';
import { latestUserDecisionActionSql } from './sent-by-hand.js';

export type PhotoDecisionState = 'kept' | 'set_aside' | 'not_checked';
export type DecidedBy = 'you' | 'culling_profile' | 'score_forecast' | 'fixer';
/** The "Why" filter: who set it aside or kept it, apart from Fixer passing it. */
export type DecisionWhy = 'you' | 'culling_profile' | 'score_forecast';

export interface PhotoDecisionReadout {
  decision: PhotoDecisionState;
  decided_by: DecidedBy | null;
  /** The culling profile that set it aside, by name. */
  decided_by_profile: string | null;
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
  return `(${own} IS NULL AND EXISTS (SELECT 1 FROM cull_verdicts wv WHERE wv.image_key = ${keyExpr}
    AND wv.verdict = 'filtered' AND wv.filtered_by = '${why}'))`;
}

const KEYS_PER_QUERY = 500;

function profileSlugOf(stageKey: string | null): string | null {
  if (!stageKey?.startsWith('culling_profile:')) return null;
  return stageKey.split(':')[1] ?? null;
}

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
  for (const key of keys) out.set(key, { decision: 'not_checked', decided_by: null, decided_by_profile: null });
  for (let i = 0; i < keys.length; i += KEYS_PER_QUERY) {
    const chunk = keys.slice(i, i + KEYS_PER_QUERY);
    const placeholders = chunk.map(() => '?').join(',');
    const verdicts = db
      .prepare(
        `SELECT image_key, verdict, filtered_by, filtered_by_stage_key FROM cull_verdicts WHERE image_key IN (${placeholders})`,
      )
      .all(...chunk) as {
      image_key: string;
      verdict: string;
      filtered_by: 'culling_profile' | 'score_forecast' | null;
      filtered_by_stage_key: string | null;
    }[];
    for (const v of verdicts) {
      if (v.verdict === 'passed') {
        out.set(v.image_key, { decision: 'kept', decided_by: 'fixer', decided_by_profile: null });
      } else if (v.verdict === 'filtered') {
        const slug = v.filtered_by === 'culling_profile' ? profileSlugOf(v.filtered_by_stage_key) : null;
        out.set(v.image_key, {
          decision: 'set_aside',
          decided_by: v.filtered_by ?? 'fixer',
          decided_by_profile: slug ? (names.get(slug) ?? slug) : null,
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
        decision: a.action === 'sent_by_hand' ? 'kept' : 'set_aside',
        decided_by: 'you',
        decided_by_profile: null,
      });
    }
  }
  return out;
}

export function loadPhotoDecision(db: Db, imageKey: string): PhotoDecisionReadout {
  return loadPhotoDecisions(db, [imageKey]).get(imageKey)!;
}
