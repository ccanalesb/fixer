/**
 * The last photo test per AI helper capability, in `visualizer.db`.
 */
import type { Db } from '../connection.js';

export interface AiHelperTestRow {
  capability: string;
  provider_id: string | null;
  model: string | null;
  ok: boolean;
  layer: string | null;
  message: string | null;
  answer: string | null;
  image_key: string | null;
  tested_at: string;
}

export function ensureAiHelperTestSchema(db: Db): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_helper_tests (
      capability TEXT PRIMARY KEY,
      provider_id TEXT,
      model TEXT,
      ok INTEGER NOT NULL,
      layer TEXT,
      message TEXT,
      answer TEXT,
      image_key TEXT,
      tested_at TEXT NOT NULL
    );
  `);
}

export function getAiHelperTest(db: Db, capability: string): AiHelperTestRow | null {
  ensureAiHelperTestSchema(db);
  const row = db.prepare('SELECT * FROM ai_helper_tests WHERE capability = ?').get(capability) as
    | (Omit<AiHelperTestRow, 'ok'> & { ok: number })
    | undefined;
  return row ? { ...row, ok: row.ok !== 0 } : null;
}

export function upsertAiHelperTest(db: Db, row: AiHelperTestRow): void {
  ensureAiHelperTestSchema(db);
  db.prepare(
    `INSERT INTO ai_helper_tests (capability, provider_id, model, ok, layer, message, answer, image_key, tested_at)
     VALUES (@capability, @provider_id, @model, @ok, @layer, @message, @answer, @image_key, @tested_at)
     ON CONFLICT(capability) DO UPDATE SET
       provider_id = excluded.provider_id, model = excluded.model, ok = excluded.ok,
       layer = excluded.layer, message = excluded.message, answer = excluded.answer,
       image_key = excluded.image_key, tested_at = excluded.tested_at`,
  ).run({ ...row, ok: row.ok ? 1 : 0 });
}
