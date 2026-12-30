/**
 * Schema v23: a local vision signal can set a photo aside, recorded separately from the System One
 * `filtered_by` (which stays `culling_profile` / `score_forecast`). The new column is a plain add.
 */
import type { Db } from '../connection.js';

export function upgradeCullVerdictSignal(db: Db): void {
  const cols = db.prepare('PRAGMA table_info(cull_verdicts)').all() as { name: string }[];
  const names = new Set(cols.map((c) => c.name));
  if (!names.has('filtered_by_signal')) {
    db.exec('ALTER TABLE cull_verdicts ADD COLUMN filtered_by_signal TEXT');
  }
}
