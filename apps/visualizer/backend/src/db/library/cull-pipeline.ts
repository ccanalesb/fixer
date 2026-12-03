/**
 * The pipeline setting: which culling profiles run, their rules, and the Score forecast threshold.
 * Versioned; exactly one version is current, and every summary row names the version that decided it.
 */
import { parsePipelineSetting } from '../../cull/default-pipeline.js';
import type { PipelineSettingConfig } from '../../cull/types.js';
import { nowIsoUtc } from '../../utils/datetime.js';
import type { Db } from '../connection.js';
import { syncCurrentStagesAfterLibraryWrite } from './cull-sync-stages.js';
import { libraryWrite } from './write.js';

export interface PipelineSetting {
  version: number;
  config: PipelineSettingConfig;
}

export function getCurrentPipelineSetting(db: Db): PipelineSetting {
  const row = db
    .prepare('SELECT version, config_json FROM cull_pipeline_settings WHERE is_current = 1')
    .get() as { version: number; config_json: string } | undefined;
  if (!row) throw new Error('library.db has no cull pipeline setting; culling defaults were never seeded');
  return { version: row.version, config: parsePipelineSetting(JSON.parse(row.config_json)) };
}

/** Write a new version and make it the only current one. Returns its number. */
export function createPipelineSettingVersion(db: Db, config: PipelineSettingConfig, note = ''): number {
  parsePipelineSetting(config);
  return libraryWrite(db, () => {
    db.prepare('UPDATE cull_pipeline_settings SET is_current = 0 WHERE is_current = 1').run();
    const info = db
      .prepare('INSERT INTO cull_pipeline_settings (config_json, is_current, created_at, note) VALUES (?, 1, ?, ?)')
      .run(JSON.stringify(config), nowIsoUtc(), note);
    syncCurrentStagesAfterLibraryWrite(db);
    return Number(info.lastInsertRowid);
  });
}

/** The note of a setting made for one run's choice of culling profiles (`cull/run-pipeline.ts`); never current. */
export const RUN_CHOICE_NOTE = 'culling profiles chosen for one run';

/**
 * A new pipeline-setting version with the same config, once a decision names the current one or a setting
 * a run chose since: a criterion's text changed, and every later decision must name a setting that tells
 * which version made it. Returns the new version, or null when nothing was decided under those.
 */
export function separateDecisionsFromHere(db: Db, note: string): number | null {
  const row = db.prepare('SELECT version FROM cull_pipeline_settings WHERE is_current = 1').get() as
    | { version: number }
    | undefined;
  if (!row) return null;
  const decided = db.prepare('SELECT 1 FROM cull_verdicts WHERE pipeline_setting_version >= ? LIMIT 1').get(row.version);
  if (!decided) return null;
  return createPipelineSettingVersion(db, getCurrentPipelineSetting(db).config, note);
}

/** Whether the current setting, or one a run chose since it, runs this culling profile. */
export function profileInUseFromHere(db: Db, slug: string): boolean {
  const current = db.prepare('SELECT version FROM cull_pipeline_settings WHERE is_current = 1').get() as
    | { version: number }
    | undefined;
  if (!current) return false;
  const rows = db
    .prepare('SELECT config_json FROM cull_pipeline_settings WHERE version >= ?')
    .all(current.version) as { config_json: string }[];
  return rows.some((r) =>
    parsePipelineSetting(JSON.parse(r.config_json)).culling_profiles.some((p) => p.profile_slug === slug),
  );
}
