/**
 * The criterion that set a photo aside — a culling profile or the Forecast — at the version whose text
 * the model was asked, so the photographer can read exactly what decided it.
 *
 * A stage version stores the questions it asked; the criterion version is the one whose text asks the
 * same questions.
 */
import type { Db } from '../db/connection.js';
import type { CullVerdictRow } from '../db/library/cull-verdicts.js';
import { canonicalJson } from '../utils/canonical-json.js';
import { forecastStageQuestions, type ScoreForecastQuestion } from './forecast-questions.js';
import { profileStageQuestions, SCORE_FORECAST_STAGE_KEY } from './stage-specs.js';
import type { ProfileDefinition } from './types.js';

export interface DecidingCriterion {
  kind: 'culling_profile' | 'score_forecast';
  /** The culling profile's name; null for the Forecast. */
  name: string | null;
  /** Null when no saved version asks what the stage asked. */
  version: number | null;
  is_current: boolean;
  /** The version's text, one entry per question. */
  questions: { name: string; text: string }[];
}

interface StageRow {
  stage_key: string;
  level_set: string | null;
  profile_slug: string | null;
  questions_json: string;
}

function stageVersionFor(db: Db, verdict: CullVerdictRow, stageKey: string): StageRow | null {
  const ids = verdict.stage_version_ids;
  if (ids.length > 0) {
    const row = db
      .prepare(
        `SELECT stage_key, level_set, profile_slug, questions_json FROM cull_stage_versions
         WHERE stage_key = ? AND id IN (${ids.map(() => '?').join(',')}) ORDER BY id DESC LIMIT 1`,
      )
      .get(stageKey, ...ids) as StageRow | undefined;
    if (row) return row;
  }
  return (
    (db
      .prepare(
        'SELECT stage_key, level_set, profile_slug, questions_json FROM cull_stage_versions WHERE stage_key = ? AND is_current = 1',
      )
      .get(stageKey) as StageRow | undefined) ?? null
  );
}

const sameQuestions = (a: unknown, b: unknown): boolean => canonicalJson(a) === canonicalJson(b);

function forecastCriterion(db: Db, stage: StageRow | null): DecidingCriterion {
  const rows = db
    .prepare('SELECT version, is_current, definition_json FROM score_forecast_question_versions ORDER BY version DESC')
    .all() as { version: number; is_current: number; definition_json: string }[];
  const asked = stage ? (JSON.parse(stage.questions_json) as unknown) : null;
  const parsed = rows.map((r) => ({
    ...r,
    questions: (JSON.parse(r.definition_json) as { questions: ScoreForecastQuestion[] }).questions,
  }));
  const match =
    (asked !== null ? parsed.find((r) => sameQuestions(forecastStageQuestions(r.questions), asked)) : undefined) ??
    (asked === null ? parsed.find((r) => r.is_current === 1) : undefined);
  const perspectiveNames = new Map(
    (db.prepare('SELECT slug, display_name FROM perspectives').all() as { slug: string; display_name: string }[]).map(
      (p) => [p.slug, p.display_name],
    ),
  );
  return {
    kind: 'score_forecast',
    name: null,
    version: match?.version ?? null,
    is_current: match?.is_current === 1,
    questions: (match?.questions ?? []).map((q) => ({
      name: (q.perspective_slug && perspectiveNames.get(q.perspective_slug)) || q.name,
      text: q.instructions,
    })),
  };
}

function profileCriterion(db: Db, stageKey: string, stage: StageRow | null): DecidingCriterion | null {
  const slug = stage?.profile_slug ?? stageKey.split(':')[1];
  const levelSet = stage?.level_set ?? stageKey.split(':')[2] ?? null;
  const profile = db.prepare('SELECT id, name FROM cull_profiles WHERE slug = ?').get(slug) as
    | { id: number; name: string }
    | undefined;
  if (!profile) return null;
  const rows = (
    db
      .prepare('SELECT version, is_current, definition_json FROM cull_profile_versions WHERE profile_id = ? ORDER BY version DESC')
      .all(profile.id) as { version: number; is_current: number; definition_json: string }[]
  ).map((r) => ({ ...r, definition: JSON.parse(r.definition_json) as ProfileDefinition }));
  const asked = stage ? (JSON.parse(stage.questions_json) as unknown) : null;
  const asks = (d: ProfileDefinition): boolean => {
    if (asked === null || levelSet === null) return false;
    try {
      return sameQuestions(profileStageQuestions(d, levelSet), asked);
    } catch {
      return false;
    }
  };
  const match = rows.find((r) => asks(r.definition)) ?? (asked === null ? rows.find((r) => r.is_current === 1) : undefined);
  return {
    kind: 'culling_profile',
    name: profile.name,
    version: match?.version ?? null,
    is_current: match?.is_current === 1,
    questions: (match?.definition.dimensions ?? []).map((d) => ({ name: d.name, text: d.question })),
  };
}

/** The criterion that set the photo aside; null unless a culling profile or the Forecast did. */
export function decidingCriterion(db: Db, verdict: CullVerdictRow): DecidingCriterion | null {
  if (verdict.verdict !== 'filtered' || verdict.filtered_by === null) return null;
  if (verdict.filtered_by === 'score_forecast') {
    return forecastCriterion(db, stageVersionFor(db, verdict, SCORE_FORECAST_STAGE_KEY));
  }
  const stageKey = verdict.filtered_by_stage_key;
  if (!stageKey) return null;
  return profileCriterion(db, stageKey, stageVersionFor(db, verdict, stageKey));
}
