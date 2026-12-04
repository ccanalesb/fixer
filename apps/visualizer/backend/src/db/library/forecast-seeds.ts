/**
 * The Forecast questions Fixer ships: one for each perspective Fixer ships, following its rubric.
 */
import { FACTORY_QUESTIONS } from '../../app-models/factory-questions.js';
import { forecastQuestionsFrom, questionsFromPerspectives, type ScoreForecastQuestion } from '../../cull/forecast-questions.js';
import type { Db } from '../connection.js';
import { factoryPerspectiveMarkdown, perspectiveSeedDescription } from './perspective-seeds.js';

interface PerspectiveSeedRow {
  slug: string;
  display_name: string;
  optional: number | null;
  source_filename: string | null;
}

/**
 * Where the Forecast's model was trained on a question (`factory-questions.json` "score_forecast"), that
 * question, so the model is asked exactly what it learned; for Fixer's other perspectives, the question
 * written from Fixer's rubric. Names are this library's perspective names.
 */
export function shippedForecastQuestions(db: Db): ScoreForecastQuestion[] {
  const rows = db
    .prepare('SELECT slug, display_name, optional, source_filename FROM perspectives ORDER BY slug')
    .all() as PerspectiveSeedRow[];
  const trained = forecastQuestionsFrom(
    FACTORY_QUESTIONS.score_forecast,
    Object.fromEntries(rows.map((r) => [r.slug, r.display_name])),
  );
  const asked = new Set(trained.map((q) => q.id));
  const written = rows.flatMap((r) => {
    if (asked.has(r.slug)) return [];
    const markdown = factoryPerspectiveMarkdown(r);
    if (markdown === null) return [];
    return questionsFromPerspectives([
      {
        slug: r.slug,
        display_name: r.display_name,
        description: perspectiveSeedDescription(markdown),
        prompt_markdown: markdown,
        optional: r.optional,
      },
    ]).questions;
  });
  return [...trained, ...written];
}
