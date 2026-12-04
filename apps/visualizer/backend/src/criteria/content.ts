/**
 * What the photographer edits on Criteria, as one saved version holds it: the full text of a culling
 * profile, of the Forecast, or of a perspective's rubric. Pure: no database.
 */
import type { ScoreForecastQuestion } from '../cull/forecast-questions.js';
import type { ProfileDefinition, ProfileRule } from '../cull/types.js';
import { canonicalJson } from '../utils/canonical-json.js';

export const CRITERION_KINDS = ['culling_profile', 'forecast', 'perspective'] as const;
export type CriterionKind = (typeof CRITERION_KINDS)[number];

/** The subject of the one Forecast. */
export const FORECAST_SUBJECT = 'forecast';

export interface ProfileContent {
  name: string;
  definition: ProfileDefinition;
  rule: ProfileRule;
}

export interface ForecastContent {
  questions: ScoreForecastQuestion[];
  enabled: boolean;
  /** Keep a photo whose highest chance of reaching `high_from_level` is at least this. */
  threshold: number;
  high_from_level: number;
}

export interface PerspectiveContent {
  display_name: string;
  description: string;
  prompt_markdown: string;
}

export interface CriterionContentByKind {
  culling_profile: ProfileContent;
  forecast: ForecastContent;
  perspective: PerspectiveContent;
}

export type CriterionContent = CriterionContentByKind[CriterionKind];

export const sameContent = (a: unknown, b: unknown): boolean => canonicalJson(a) === canonicalJson(b);

/** Whether `content` is Fixer's own version: the parts Fixer ships, ignoring what it never sets (a rubric's name). */
export function matchesFixer<K extends CriterionKind>(
  kind: K,
  content: CriterionContentByKind[K],
  fixer: CriterionContentByKind[K] | null,
): boolean {
  if (fixer === null) return false;
  if (kind === 'perspective') {
    const c = content as PerspectiveContent;
    const f = fixer as PerspectiveContent;
    return c.prompt_markdown === f.prompt_markdown && c.description === f.description;
  }
  if (kind === 'forecast') {
    const c = content as ForecastContent;
    const f = fixer as ForecastContent;
    return sameContent(
      { q: c.questions, t: c.threshold, h: c.high_from_level },
      { q: f.questions, t: f.threshold, h: f.high_from_level },
    );
  }
  return sameContent(content, fixer);
}
