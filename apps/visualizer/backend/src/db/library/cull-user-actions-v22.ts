/**
 * Schema v22: "set aside by you" is a user action. SQLite cannot change a CHECK in place, so the
 * table is rebuilt with its rows and ids kept.
 */
import type { Db } from '../connection.js';

export const CULL_USER_ACTIONS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS cull_user_actions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    image_key TEXT NOT NULL,
    action TEXT NOT NULL
        CHECK (action IN ('sent_by_hand','set_aside_by_hand','agrees_with_filter','should_have_been_filtered')),
    acted_at TEXT NOT NULL,
    -- The summary the action answered; 'none' when the photo had no verdict yet.
    answered_verdict TEXT NOT NULL,
    answered_filtered_by TEXT,
    answered_pipeline_setting_version INTEGER,
    answered_stage_version_ids TEXT NOT NULL DEFAULT '[]'
);

CREATE INDEX IF NOT EXISTS idx_cull_user_actions_image
    ON cull_user_actions(image_key, acted_at);
`;

export function upgradeCullUserActionsSetAside(db: Db): void {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'cull_user_actions'")
    .get() as { sql: string } | undefined;
  if (!row || row.sql.includes('set_aside_by_hand')) return;
  db.exec('ALTER TABLE cull_user_actions RENAME TO cull_user_actions_before_v22');
  db.exec('DROP INDEX IF EXISTS idx_cull_user_actions_image');
  db.exec(CULL_USER_ACTIONS_TABLE_SQL);
  db.exec(
    `INSERT INTO cull_user_actions
       (id, image_key, action, acted_at, answered_verdict, answered_filtered_by,
        answered_pipeline_setting_version, answered_stage_version_ids)
     SELECT id, image_key, action, acted_at, answered_verdict, answered_filtered_by,
            answered_pipeline_setting_version, answered_stage_version_ids
     FROM cull_user_actions_before_v22`,
  );
  db.exec('DROP TABLE cull_user_actions_before_v22');
}
