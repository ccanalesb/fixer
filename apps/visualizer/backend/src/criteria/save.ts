/**
 * One way to save anything on Criteria. Every save applies from the next run: nothing is re-decided and
 * no work is queued. A culling profile, the Forecast or a rubric saves as a new version; which profiles
 * run, and whether culling sets photos aside, saves as a new pipeline setting.
 */
import { withProfilesCombine } from '../cull/default-pipeline.js';
import { validateProfileShape } from '../cull/profile-shape.js';
import type { ProfilesCombine } from '../cull/types.js';
import { validateProfileDefinition } from '../cull/profile-validate.js';
import { validateForecastQuestions } from '../cull/forecast-questions.js';
import type { Db } from '../db/connection.js';
import { createPipelineSettingVersion, getCurrentPipelineSetting } from '../db/library/cull-pipeline.js';
import { getCullProfile, saveCullProfile } from '../db/library/cull-profiles.js';
import { saveForecast } from '../db/library/score-forecast-questions.js';
import { getPerspectiveBySlug, listPerspectives, updatePerspective } from '../db/library/scores.js';
import { currentCriterionVersion, readCriterionContent, type RecordOptions } from '../db/library/criterion-versions.js';
import { libraryWrite } from '../db/library/write.js';
import { canonicalJson } from '../utils/canonical-json.js';
import { FORECAST_SUBJECT, type ForecastContent, type PerspectiveContent, type ProfileContent } from './content.js';
import { forecastFollow, withFollowed } from './forecast-follow.js';

/** Which culling profiles run and how culling acts on its answers: not a criterion's text. */
export interface CullingSetup {
  /** In the order they run. */
  active_profiles: string[];
  culling_profiles_enabled: boolean;
  culling_profiles_filter_enabled: boolean;
  /** With several active: set aside when any says so, or only when all do. */
  profiles_combine: ProfilesCombine;
}

export type CriteriaDraft =
  | { kind: 'culling_profile'; subject: string; content: ProfileContent }
  | { kind: 'forecast'; content: ForecastContent }
  | { kind: 'perspective'; subject: string; content: PerspectiveContent }
  | ({ kind: 'setup' } & CullingSetup);

export interface DraftProblem {
  field: string;
  message: string;
}

const MAX_PROMPT_MARKDOWN_BYTES = 256 * 1024;

export function validateCriteriaDraft(db: Db, draft: CriteriaDraft): DraftProblem[] {
  if (draft.kind === 'culling_profile') {
    if (!getCullProfile(db, draft.subject)) return [{ field: 'subject', message: `There is no culling profile ${draft.subject}` }];
    const { name, definition, rule } = draft.content;
    const errors: DraftProblem[] = name.trim() ? [] : [{ field: 'name', message: 'A profile needs a name' }];
    errors.push(...validateProfileShape(definition, rule, { requireText: true }));
    if (errors.length === 0) {
      const checked = validateProfileDefinition(definition);
      if (!checked.ok) errors.push(...checked.errors);
    }
    return errors;
  }
  if (draft.kind === 'forecast') {
    const { questions, threshold, high_from_level } = draft.content;
    const slugs = new Set(listPerspectives(db).map((p) => p.slug));
    const errors: DraftProblem[] = [
      ...validateForecastQuestions(questions),
      ...questions
        .filter((q) => q.perspective_slug !== null && !slugs.has(q.perspective_slug))
        .map((q) => ({ field: `${q.id}.perspective_slug`, message: `There is no perspective ${q.perspective_slug}` })),
    ];
    if (!(threshold > 0 && threshold < 1)) errors.push({ field: 'threshold', message: 'The chance must be between 0 and 1' });
    if (!Number.isInteger(high_from_level) || high_from_level < 1 || high_from_level > 10) {
      errors.push({ field: 'high_from_level', message: 'The score must be a whole number from 1 to 10' });
    }
    return errors;
  }
  if (draft.kind === 'perspective') {
    if (!getPerspectiveBySlug(db, draft.subject)) return [{ field: 'subject', message: `There is no perspective ${draft.subject}` }];
    const errors: DraftProblem[] = [];
    if (!draft.content.display_name.trim()) errors.push({ field: 'display_name', message: 'A perspective needs a name' });
    if (Buffer.byteLength(draft.content.prompt_markdown, 'utf8') > MAX_PROMPT_MARKDOWN_BYTES) {
      errors.push({ field: 'prompt_markdown', message: 'The rubric is too long' });
    }
    return errors;
  }
  return draft.active_profiles
    .filter((slug) => !getCullProfile(db, slug))
    .map((slug) => ({ field: 'active_profiles', message: `There is no culling profile ${slug}` }));
}

function saveSetup(db: Db, setup: CullingSetup): void {
  libraryWrite(db, () => {
    const { config } = getCurrentPipelineSetting(db);
    const kept = config.culling_profiles.filter((p) => setup.active_profiles.includes(p.profile_slug));
    const added = setup.active_profiles
      .filter((slug) => !kept.some((p) => p.profile_slug === slug))
      .map((slug) => ({ profile_slug: slug, rule: getCullProfile(db, slug)!.rule }));
    const next = withProfilesCombine(
      {
        ...config,
        culling_profiles_enabled: setup.culling_profiles_enabled,
        culling_profiles_filter_enabled: setup.culling_profiles_filter_enabled,
        culling_profiles: [...kept, ...added],
      },
      setup.profiles_combine,
    );
    const active = new Set(setup.active_profiles);
    db.prepare('UPDATE cull_profiles SET active = CASE WHEN slug IN (SELECT value FROM json_each(?)) THEN 1 ELSE 0 END').run(
      JSON.stringify([...active]),
    );
    if (canonicalJson(next) !== canonicalJson(config)) createPipelineSettingVersion(db, next, 'culling profiles chosen');
  });
}

/** Save the draft. Returns the criterion's version, or null for a culling setup. Validate first. */
export function applyCriteriaDraft(db: Db, draft: CriteriaDraft, opts: RecordOptions = {}): number | null {
  if (draft.kind === 'culling_profile') return saveCullProfile(db, draft.subject, draft.content, opts);
  if (draft.kind === 'forecast') return saveForecast(db, draft.content, opts);
  if (draft.kind === 'perspective') {
    return libraryWrite(db, () => {
      updatePerspective(
        db,
        draft.subject,
        {
          displayName: draft.content.display_name,
          description: draft.content.description,
          promptMarkdown: draft.content.prompt_markdown,
        },
        opts,
      );
      return currentCriterionVersion(db, 'perspective', draft.subject)?.version ?? null;
    });
  }
  saveSetup(db, draft);
  return null;
}

/**
 * Save the draft as the photographer chose on Criteria. With `updateForecast`, a rubric's save also updates
 * the Forecast questions that follow it, in the same save: a new Forecast version that says why.
 */
export function saveCriteriaDraft(
  db: Db,
  draft: CriteriaDraft,
  opts: RecordOptions & { updateForecast?: boolean } = {},
): { version: number | null; forecast_version: number | null } {
  return libraryWrite(db, () => {
    const follow =
      draft.kind === 'perspective' && opts.updateForecast
        ? forecastFollow(db, draft.subject, readCriterionContent(db, 'perspective', draft.subject)!, draft.content)
        : [];
    const version = applyCriteriaDraft(db, draft, { note: opts.note });
    if (draft.kind !== 'perspective' || !follow.some((f) => f.after !== null)) return { version, forecast_version: null };
    const forecast = readCriterionContent(db, 'forecast', FORECAST_SUBJECT)!;
    const forecastVersion = saveForecast(
      db,
      { ...forecast, questions: withFollowed(forecast.questions, follow) },
      { note: `Follows the edited ${draft.content.display_name} rubric` },
    );
    return { version, forecast_version: forecastVersion };
  });
}
