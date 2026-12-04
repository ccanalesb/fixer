/**
 * A rubric edit and the Forecast questions that follow the perspective: what each would become, shown
 * before and after so the photographer chooses whether to update it. A question written by hand is left
 * as it is.
 */
import { followRubric, followsRubric, type ScoreForecastQuestion } from '../cull/forecast-questions.js';
import type { Db } from '../db/connection.js';
import { getForecastQuestions } from '../db/library/score-forecast-questions.js';
import { sameContent, type PerspectiveContent } from './content.js';

export interface ForecastQuestionFollow {
  id: string;
  name: string;
  /** False when written by hand: Fixer leaves it as it is. */
  linked: boolean;
  before: ScoreForecastQuestion;
  /** The question written from the edited rubric; null when written by hand. */
  after: ScoreForecastQuestion | null;
}

function perspectiveOptional(db: Db, slug: string): number | null {
  const row = db.prepare('SELECT optional FROM perspectives WHERE slug = ?').get(slug) as { optional: number | null } | undefined;
  return row?.optional ?? null;
}

/**
 * The questions on perspective `slug` that the edit from `before` to `after` concerns: each linked one the
 * edit changes, and each written by hand.
 */
export function forecastFollow(
  db: Db,
  slug: string,
  before: PerspectiveContent,
  after: PerspectiveContent,
): ForecastQuestionFollow[] {
  const optional = perspectiveOptional(db, slug);
  const as = (c: PerspectiveContent) => ({ slug, ...c, optional });
  return getForecastQuestions(db)
    .questions.filter((q) => q.perspective_slug === slug)
    .flatMap((q): ForecastQuestionFollow[] => {
      if (!followsRubric(q)) return [{ id: q.id, name: q.name, linked: false, before: q, after: null }];
      const next = followRubric(q, as(before), as(after));
      return sameContent(next, q) ? [] : [{ id: q.id, name: q.name, linked: true, before: q, after: next }];
    });
}

/** The Forecast's questions with the followed ones updated. */
export function withFollowed(
  questions: readonly ScoreForecastQuestion[],
  follow: readonly ForecastQuestionFollow[],
): ScoreForecastQuestion[] {
  return questions.map((q) => follow.find((f) => f.id === q.id && f.after !== null)?.after ?? q);
}
