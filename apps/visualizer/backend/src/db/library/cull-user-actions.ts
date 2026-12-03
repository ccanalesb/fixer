/**
 * What the user said about a cull verdict: kept by you (`sent_by_hand`), set aside by you, and the older
 * "agrees with the filter" and "should have been filtered". Append-only except for withdrawing "should
 * have been filtered", each with the summary it answered — the disagreements a future retraining reads.
 *
 * Kept by you and set aside by you stick across stage and pipeline versions: the history, not the
 * summary, is the record, so no re-decide or new version changes the photo's decision again. The
 * latest of the two is the photographer's decision.
 */
import { nowIsoUtc } from '../../utils/datetime.js';
import type { Db } from '../connection.js';
import { getCullVerdict } from './cull-verdicts.js';
import { libraryWrite } from './write.js';

export type CullUserAction = 'sent_by_hand' | 'set_aside_by_hand' | 'agrees_with_filter' | 'should_have_been_filtered';

export interface CullUserActionRow {
  id: number;
  image_key: string;
  action: CullUserAction;
  acted_at: string;
  answered_verdict: string;
  answered_filtered_by: string | null;
  answered_pipeline_setting_version: number | null;
  answered_stage_version_ids: number[];
}

export function recordCullUserAction(db: Db, imageKey: string, action: CullUserAction, actedAt = nowIsoUtc()): void {
  libraryWrite(db, () => {
    const summary = getCullVerdict(db, imageKey);
    db.prepare(
      `INSERT INTO cull_user_actions
         (image_key, action, acted_at, answered_verdict, answered_filtered_by,
          answered_pipeline_setting_version, answered_stage_version_ids)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      imageKey,
      action,
      actedAt,
      summary?.verdict ?? 'none',
      summary?.filtered_by ?? null,
      summary?.pipeline_setting_version ?? null,
      JSON.stringify(summary?.stage_version_ids ?? []),
    );
    if (action !== 'sent_by_hand' && action !== 'set_aside_by_hand') return;
    // `sent_by_hand` on the verdict row is written but not read; actions are the record.
    const kept = action === 'sent_by_hand';
    if (summary) {
      db.prepare(
        `UPDATE cull_verdicts SET verdict = ?, filtered_by = NULL, filtered_by_stage_key = NULL, sent_by_hand = ?,
           decided_at = ? WHERE image_key = ?`,
      ).run(kept ? 'passed' : 'filtered', kept ? 1 : 0, nowIsoUtc(), imageKey);
    } else {
      const current = db.prepare('SELECT version FROM cull_pipeline_settings WHERE is_current = 1').get() as
        | { version: number }
        | undefined;
      db.prepare(
        `INSERT INTO cull_verdicts (image_key, verdict, sent_by_hand, pipeline_setting_version, decided_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(imageKey, kept ? 'passed' : 'filtered', kept ? 1 : 0, current?.version ?? 0, nowIsoUtc());
    }
  });
}

/**
 * Withdraw "should have been filtered" on a photo. The one action that is deleted rather than appended to:
 * on a passed photo, no row is the user's "yes, it passed rightly".
 */
export function withdrawShouldHaveBeenFiltered(db: Db, imageKey: string): number {
  return libraryWrite(
    db,
    () =>
      db
        .prepare("DELETE FROM cull_user_actions WHERE image_key = ? AND action = 'should_have_been_filtered'")
        .run(imageKey).changes,
  );
}

export function listCullUserActions(db: Db, imageKey: string): CullUserActionRow[] {
  const rows = db
    .prepare('SELECT * FROM cull_user_actions WHERE image_key = ? ORDER BY acted_at, id')
    .all(imageKey) as (Omit<CullUserActionRow, 'answered_stage_version_ids'> & { answered_stage_version_ids: string })[];
  return rows.map((r) => ({ ...r, answered_stage_version_ids: JSON.parse(r.answered_stage_version_ids) as number[] }));
}

