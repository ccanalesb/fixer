/**
 * Schema v30: the Cull pick joins the pipeline setting's local-signal blocks, off by default. A library
 * whose current pipeline setting was saved before the block existed gets a new current version with it
 * added; every existing block keeps its switch and threshold.
 */
import type { Db } from '../connection.js';
import { nowIsoUtc } from '../../utils/datetime.js';
import {
  CULL_NOT_SELECTED_ID,
  EYE_STATE_CLOSED_DEFAULT,
  EYE_STATE_ID,
  FACES_POSE_ID,
  FACES_POSE_YAW_DEFAULT,
  SHARPNESS_BLURRED_DEFAULT,
  SHARPNESS_ID,
} from '../../cull/signals.js';

interface LocalSignalBlockJson {
  id: string;
  enabled: boolean;
  threshold?: number;
}

/** The blocks a library gets when its setting predates the local-signal layer. */
const DEFAULT_BLOCKS: readonly LocalSignalBlockJson[] = [
  { id: SHARPNESS_ID, enabled: false, threshold: SHARPNESS_BLURRED_DEFAULT },
  { id: FACES_POSE_ID, enabled: false, threshold: FACES_POSE_YAW_DEFAULT },
  { id: EYE_STATE_ID, enabled: false, threshold: EYE_STATE_CLOSED_DEFAULT },
  { id: CULL_NOT_SELECTED_ID, enabled: false },
];

export function upgradeCullSignalDefaults(db: Db): void {
  const row = db.prepare('SELECT version, config_json FROM cull_pipeline_settings WHERE is_current = 1').get() as
    | { version: number; config_json: string }
    | undefined;
  if (!row) return;
  const config = JSON.parse(row.config_json) as { local_signals?: LocalSignalBlockJson[] };
  let blocks: LocalSignalBlockJson[];
  if (!Array.isArray(config.local_signals)) {
    blocks = DEFAULT_BLOCKS.map((b) => ({ ...b }));
  } else {
    blocks = config.local_signals.map((b) => ({ ...b }));
    if (!blocks.some((b) => b.id === CULL_NOT_SELECTED_ID)) blocks.push({ id: CULL_NOT_SELECTED_ID, enabled: false });
  }
  if (JSON.stringify(blocks) === JSON.stringify(config.local_signals ?? null)) return;
  const next = { ...config, local_signals: blocks };
  db.prepare('UPDATE cull_pipeline_settings SET is_current = 0 WHERE is_current = 1').run();
  db.prepare(
    'INSERT INTO cull_pipeline_settings (config_json, is_current, created_at, note) VALUES (?, 1, ?, ?)',
  ).run(JSON.stringify(next), nowIsoUtc(), 'cull pick signal added');
}
