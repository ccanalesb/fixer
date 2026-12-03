/**
 * Score forecast questions, stored and versioned like a culling profile's text: one set, a new
 * version when anything in it changes, and text a past version already had makes that version current
 * again. What the model is asked comes from the current version (`cull/forecast-questions.ts`), so the
 * stage version follows the text and going back reuses the answers stored under it.
 */
import { createHash } from 'node:crypto';
import { forecastQuestionsFrom, type ScoreForecastQuestion } from '../../cull/forecast-questions.js';
import { FACTORY_QUESTIONS } from '../../app-models/factory-questions.js';
import { canonicalJson } from '../../utils/canonical-json.js';
import { nowIsoUtc } from '../../utils/datetime.js';
import type { Db } from '../connection.js';
import { FORECAST_SUBJECT } from '../../criteria/content.js';
import type { ScoreForecastSetting } from '../../cull/types.js';
import { createPipelineSettingVersion, getCurrentPipelineSetting, separateDecisionsFromHere } from './cull-pipeline.js';
import { shippedForecastQuestions } from './forecast-seeds.js';
import { recordCriterionVersion, snapshotCriterion, type RecordOptions } from './criterion-versions.js';
import { syncCurrentStagesAfterLibraryWrite } from './cull-sync-stages.js';
import { libraryWrite } from './write.js';

export const SCORE_FORECAST_QUESTIONS_SQL = `
CREATE TABLE IF NOT EXISTS score_forecast_question_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    version INTEGER NOT NULL UNIQUE,
    -- {"questions": [...]}: cull/forecast-questions.ts ScoreForecastQuestion.
    definition_json TEXT NOT NULL,
    content_hash TEXT NOT NULL UNIQUE,
    is_current INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_score_forecast_question_versions_current
    ON score_forecast_question_versions(is_current) WHERE is_current = 1;
`;

export interface ForecastQuestionSet {
  questions: ScoreForecastQuestion[];
  /** 0 before any is saved. */
  version: number;
  versionId: number | null;
}

const hashOf = (questions: readonly ScoreForecastQuestion[]): string =>
  createHash('sha256').update(canonicalJson({ questions })).digest('hex');

export function getForecastQuestions(db: Db): ForecastQuestionSet {
  const row = db
    .prepare('SELECT id, version, definition_json FROM score_forecast_question_versions WHERE is_current = 1')
    .get() as { id: number; version: number; definition_json: string } | undefined;
  if (!row) return { questions: [], version: 0, versionId: null };
  const { questions } = JSON.parse(row.definition_json) as { questions: ScoreForecastQuestion[] };
  return { questions, version: row.version, versionId: row.id };
}

/**
 * Save the set. A new version only when it changed; a past version's text makes that version current.
 * While the Forecast is on, a change separates the decisions made before it (`separateDecisionsFromHere`), so
 * each one names the setting that tells which Forecast version made it.
 */
export function saveForecastQuestions(
  db: Db,
  questions: readonly ScoreForecastQuestion[],
  opts: RecordOptions = {},
): { version: number; created: boolean } {
  return libraryWrite(db, () => {
    const before = forecastBefore(db);
    const saved = writeForecastQuestions(db, questions);
    if (saved.changed) bumpPipelineIfForecastOn(db);
    syncCurrentStagesAfterLibraryWrite(db);
    recordCriterionVersion(db, 'forecast', FORECAST_SUBJECT, before, opts);
    return { version: saved.version, created: saved.created };
  });
}

/** A Forecast with no questions yet has no version to keep: its first questions start its history. */
function forecastBefore(db: Db) {
  const before = snapshotCriterion(db, 'forecast', FORECAST_SUBJECT);
  return before && before.content.questions.length > 0 ? before : null;
}

function bumpPipelineIfForecastOn(db: Db): void {
  if (!db.prepare('SELECT 1 FROM cull_pipeline_settings WHERE is_current = 1').get()) return;
  if (getCurrentPipelineSetting(db).config.score_forecast.enabled) separateDecisionsFromHere(db, 'forecast questions changed');
}

function writeForecastQuestions(
  db: Db,
  questions: readonly ScoreForecastQuestion[],
): { version: number; created: boolean; changed: boolean } {
  const current = getForecastQuestions(db);
  const hash = hashOf(questions);
  if (hash === hashOf(current.questions)) return { version: current.version, created: false, changed: false };
  db.prepare('UPDATE score_forecast_question_versions SET is_current = 0').run();
  const past = db.prepare('SELECT id, version FROM score_forecast_question_versions WHERE content_hash = ?').get(hash) as
    | { id: number; version: number }
    | undefined;
  if (past) {
    db.prepare('UPDATE score_forecast_question_versions SET is_current = 1 WHERE id = ?').run(past.id);
    return { version: past.version, created: false, changed: true };
  }
  const { next } = db
    .prepare('SELECT COALESCE(MAX(version), 0) + 1 AS next FROM score_forecast_question_versions')
    .get() as { next: number };
  db.prepare(
    `INSERT INTO score_forecast_question_versions (version, definition_json, content_hash, is_current, created_at)
     VALUES (?, ?, ?, 1, ?)`,
  ).run(next, JSON.stringify({ questions }), hash, nowIsoUtc());
  return { version: next, created: true, changed: true };
}

/**
 * Save everything Criteria edits on the Forecast — questions, switch, threshold and level — as one
 * version. Returns the Forecast version.
 */
export function saveForecast(
  db: Db,
  next: { questions: readonly ScoreForecastQuestion[]; enabled: boolean; threshold: number; high_from_level: number },
  opts: RecordOptions = {},
): number | null {
  return libraryWrite(db, () => {
    const before = forecastBefore(db);
    const saved = writeForecastQuestions(db, next.questions);
    const { config } = getCurrentPipelineSetting(db);
    const sf = config.score_forecast;
    const settingChanged =
      sf.enabled !== next.enabled || sf.threshold !== next.threshold || sf.high_from_level !== next.high_from_level;
    if (!settingChanged && saved.changed && sf.enabled) separateDecisionsFromHere(db, 'forecast questions changed');
    if (settingChanged) {
      createPipelineSettingVersion(
        db,
        {
          ...config,
          score_forecast: { ...sf, enabled: next.enabled, threshold: next.threshold, high_from_level: next.high_from_level },
        },
        'forecast changed',
      );
    }
    syncCurrentStagesAfterLibraryWrite(db);
    return recordCriterionVersion(db, 'forecast', FORECAST_SUBJECT, before, opts);
  });
}

/**
 * Change the Forecast's switch, threshold or level in a new pipeline-setting version, recorded as a
 * Forecast version. Returns the pipeline-setting version.
 */
export function saveForecastSetting(
  db: Db,
  patch: Partial<Pick<ScoreForecastSetting, 'enabled' | 'threshold' | 'high_from_level' | 'excused_at'>>,
  opts: RecordOptions & { pipelineNote?: string } = {},
): number {
  return libraryWrite(db, () => {
    const before = forecastBefore(db);
    const { config } = getCurrentPipelineSetting(db);
    const version = createPipelineSettingVersion(
      db,
      { ...config, score_forecast: { ...config.score_forecast, ...patch } },
      opts.pipelineNote ?? 'score forecast changed',
    );
    recordCriterionVersion(db, 'forecast', FORECAST_SUBJECT, before, opts);
    return version;
  });
}

/**
 * A new library starts with the questions Fixer ships (`forecast-seeds.ts`): as they come, its first
 * Forecast version is Fixer's. Does nothing once any questions were saved. Returns whether it seeded.
 */
export function seedShippedForecastQuestions(db: Db): boolean {
  return libraryWrite(db, () => {
    if (db.prepare('SELECT 1 FROM score_forecast_question_versions LIMIT 1').get()) return false;
    const questions = shippedForecastQuestions(db);
    if (questions.length === 0) return false;
    writeForecastQuestions(db, questions);
    syncCurrentStagesAfterLibraryWrite(db);
    return true;
  });
}

/** Display names by slug, for tying questions.json's rows to this library's perspectives. */
function perspectiveNames(db: Db): Record<string, string> {
  const rows = db.prepare('SELECT slug, display_name FROM perspectives').all() as { slug: string; display_name: string }[];
  return Object.fromEntries(rows.map((r) => [r.slug, r.display_name]));
}

/** The factory Score forecast questions (`factory-questions.json`), tied to this library's perspectives. */
export function factoryForecastQuestions(db: Db): ScoreForecastQuestion[] {
  return forecastQuestionsFrom(FACTORY_QUESTIONS.score_forecast, perspectiveNames(db));
}