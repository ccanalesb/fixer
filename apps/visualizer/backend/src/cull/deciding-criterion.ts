/**
 * The criterion that set a photo aside — a culling profile or the Forecast — at the version that made the
 * decision, so the photographer can read exactly what decided it.
 *
 * A decision names the pipeline setting it was made under; the criterion's version is the latest saved
 * at or before that setting (`criterion-versions.ts`).
 */
import { FORECAST_SUBJECT, type CriterionKind } from '../criteria/content.js';
import type { Db } from '../db/connection.js';
import { criterionVersionAt, currentCriterionVersion } from '../db/library/criterion-versions.js';
import type { CullVerdictRow } from '../db/library/cull-verdicts.js';

export interface DecidingCriterion {
  kind: 'culling_profile' | 'score_forecast';
  /** The culling profile's slug, or `forecast`: where it is edited on Criteria. */
  subject: string;
  /** The culling profile's name; null for the Forecast. */
  name: string | null;
  /** Null when the criterion no longer exists. */
  version: number | null;
  is_current: boolean;
  /** The version's text, one entry per question. */
  questions: { name: string; text: string }[];
}

function profileSlugOf(db: Db, stageKey: string): string | null {
  const row = db.prepare('SELECT profile_slug FROM cull_stage_versions WHERE stage_key = ? LIMIT 1').get(stageKey) as
    | { profile_slug: string | null }
    | undefined;
  return row?.profile_slug ?? stageKey.split(':')[1] ?? null;
}

function versions<K extends CriterionKind>(db: Db, kind: K, subject: string, pipelineSettingVersion: number) {
  const made = criterionVersionAt(db, kind, subject, pipelineSettingVersion);
  const current = currentCriterionVersion(db, kind, subject);
  return { made, isCurrent: made !== null && current !== null && made.version === current.version };
}

/** The criterion that set the photo aside; null unless a culling profile or the Forecast did. */
export function decidingCriterion(db: Db, verdict: CullVerdictRow): DecidingCriterion | null {
  if (verdict.verdict !== 'filtered' || verdict.filtered_by === null) return null;
  const psv = verdict.pipeline_setting_version;
  if (verdict.filtered_by === 'score_forecast') {
    const { made, isCurrent } = versions(db, 'forecast', FORECAST_SUBJECT, psv);
    const perspectiveNames = new Map(
      (db.prepare('SELECT slug, display_name FROM perspectives').all() as { slug: string; display_name: string }[]).map(
        (p) => [p.slug, p.display_name],
      ),
    );
    return {
      kind: 'score_forecast',
      subject: FORECAST_SUBJECT,
      name: null,
      version: made?.version ?? null,
      is_current: isCurrent,
      questions: (made?.content.questions ?? []).map((q) => ({
        name: (q.perspective_slug && perspectiveNames.get(q.perspective_slug)) || q.name,
        text: q.instructions,
      })),
    };
  }
  const stageKey = verdict.filtered_by_stage_key;
  if (!stageKey) return null;
  const slug = profileSlugOf(db, stageKey);
  if (!slug) return null;
  const profile = db.prepare('SELECT name FROM cull_profiles WHERE slug = ?').get(slug) as { name: string } | undefined;
  if (!profile) return null;
  const { made, isCurrent } = versions(db, 'culling_profile', slug, psv);
  return {
    kind: 'culling_profile',
    subject: slug,
    name: profile.name,
    version: made?.version ?? null,
    is_current: isCurrent,
    questions: (made?.content.definition.dimensions ?? []).map((d) => ({ name: d.name, text: d.question })),
  };
}
