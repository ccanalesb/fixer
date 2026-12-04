/**
 * The photographer's own decision on a photo — "Kept by you" (`sent_by_hand`) or "Set aside by you"
 * (`set_aside_by_hand`) — read only from `cull_user_actions`, never from `cull_verdicts.sent_by_hand`.
 *
 * The latest of the two actions is the photographer's decision: keeping a photo set aside by you, or
 * setting aside a photo kept by you, replaces the earlier one. Both are kept in the history.
 */
import type { Db } from '../connection.js';

export type UserDecision = 'kept' | 'set_aside';

const DECISION_ACTIONS = "('sent_by_hand','set_aside_by_hand')";

/** SQL for the latest decision action on the photo whose key is `keyExpr`, or NULL. */
export function latestUserDecisionActionSql(keyExpr: string): string {
  return `(SELECT u.action FROM cull_user_actions u WHERE u.image_key = ${keyExpr} AND u.action IN ${DECISION_ACTIONS} ORDER BY u.id DESC LIMIT 1)`;
}

/** SQL predicate "Kept by you" for the photo whose key is `keyExpr` (e.g. `i.key`). */
export function keptByYouSql(keyExpr: string): string {
  return `(${latestUserDecisionActionSql(keyExpr)} IS 'sent_by_hand')`;
}

/** SQL predicate "Kept by you": alias is a row with an `image_key` column (e.g. `v`, `cv`). */
export function sentByHandSql(alias: string): string {
  return keptByYouSql(`${alias}.image_key`);
}

/** SQL predicate "Set aside by you": alias is a row with an `image_key` column. */
export function setAsideByHandSql(alias: string): string {
  return `(${latestUserDecisionActionSql(`${alias}.image_key`)} IS 'set_aside_by_hand')`;
}

export function userDecision(db: Db, imageKey: string): UserDecision | null {
  const row = db
    .prepare(
      `SELECT action FROM cull_user_actions WHERE image_key = ? AND action IN ${DECISION_ACTIONS} ORDER BY id DESC LIMIT 1`,
    )
    .get(imageKey) as { action: string } | undefined;
  if (!row) return null;
  return row.action === 'sent_by_hand' ? 'kept' : 'set_aside';
}

export function isSentByHand(db: Db, imageKey: string): boolean {
  return userDecision(db, imageKey) === 'kept';
}

export function isSetAsideByHand(db: Db, imageKey: string): boolean {
  return userDecision(db, imageKey) === 'set_aside';
}

/** Every photo's own decision, for the photos that have one. */
export function listUserDecisions(db: Db): Map<string, UserDecision> {
  const rows = db
    .prepare(`SELECT image_key, action FROM cull_user_actions WHERE action IN ${DECISION_ACTIONS} ORDER BY id`)
    .all() as { image_key: string; action: string }[];
  const out = new Map<string, UserDecision>();
  for (const r of rows) out.set(r.image_key, r.action === 'sent_by_hand' ? 'kept' : 'set_aside');
  return out;
}

function keysWith(db: Db, decision: UserDecision): Set<string> {
  const out = new Set<string>();
  for (const [key, d] of listUserDecisions(db)) if (d === decision) out.add(key);
  return out;
}

/** Every photo kept by you. */
export function listSentByHandKeys(db: Db): Set<string> {
  return keysWith(db, 'kept');
}

/** Every photo set aside by you. */
export function listSetAsideByHandKeys(db: Db): Set<string> {
  return keysWith(db, 'set_aside');
}
