/**
 * What a draft would do to photos already checked, before it is saved.
 *
 * The draft is saved inside a transaction that is always rolled back, so the effect comes from the same
 * code a real save and the next run use: the stages the draft makes, the answers already stored under
 * them, and the decision rules. No model is asked. A rule, threshold or active-profile change is decided
 * at once from stored answers; a text change shows how many photos need new answers or scores instead.
 */
import { decidePhoto } from '../cull/decide.js';
import { selectPhotosToCull } from '../cull/select.js';
import { readCurrentStages } from '../cull/stages.js';
import type { CullSummaryVerdict } from '../cull/types.js';
import type { Db } from '../db/connection.js';
import { loadCurrentStageAnswers } from '../db/library/cull-stages.js';
import { listSentByHandKeys, listSetAsideByHandKeys } from '../db/library/sent-by-hand.js';
import { rolledBack } from '../db/library/write.js';
import { selectKeysWithScoreWork } from '../jobs/handlers/work-keys.js';
import { estimateRun, type RunEstimate } from '../review-and-start/estimate.js';
import { readCriterionContent } from '../db/library/criterion-versions.js';
import { forecastFollow, type ForecastQuestionFollow } from './forecast-follow.js';
import { applyCriteriaDraft, type CriteriaDraft } from './save.js';

export interface CriteriaEffect {
  /** Photos already checked that the effect is worked out on. */
  photos: number;
  /** Known at once, from stored answers; null while some photos need new answers first. */
  instant: { to_kept: number; to_set_aside: number } | null;
  /** Photos the draft leaves without the culling or Forecast answers it needs. */
  answers_needed: number;
  /** Kept photos whose score through the edited perspective would be made again. */
  scores_needed: number;
  /** Time the new answers and scores take, when applied. */
  estimate: RunEstimate;
  /** A rubric draft: the Forecast questions that follow the perspective, before and after. */
  forecast_questions: ForecastQuestionFollow[];
}

interface Decided {
  verdicts: Map<string, CullSummaryVerdict>;
  needsAnswers: Set<string>;
}

function decideFromStored(db: Db, keys: readonly string[]): Decided {
  const { pipeline, modelIds, stages } = readCurrentStages(db);
  const scoreForecastAvailable = modelIds.score_forecast !== null;
  const { needsAnswers } = selectPhotosToCull(db, { pipeline, stages, scoreForecastAvailable }, keys);
  const answers = loadCurrentStageAnswers(db, stages, keys);
  const sentByHand = listSentByHandKeys(db);
  const setAsideByHand = listSetAsideByHandKeys(db);
  const verdicts = new Map<string, CullSummaryVerdict>();
  for (const key of keys) {
    const decision = decidePhoto(pipeline.config, stages, answers.get(key) ?? {}, {
      sentByHand: sentByHand.has(key),
      setAsideByHand: setAsideByHand.has(key),
      scoreForecastAvailable,
    });
    verdicts.set(key, decision.verdict);
  }
  return { verdicts, needsAnswers };
}

function scoreWork(db: Db, slug: string, keys: readonly string[]): Set<string> {
  const pairs = keys.map((k) => [k, 'catalog'] as const);
  return new Set(pairs.length > 0 ? selectKeysWithScoreWork(db, { perspective_slugs: [slug] }, pairs) : []);
}

export function criteriaEffect(db: Db, draft: CriteriaDraft, keys: readonly string[]): CriteriaEffect {
  const before = decideFromStored(db, keys);
  const kept = keys.filter((k) => before.verdicts.get(k) === 'passed');
  const slug = draft.kind === 'perspective' ? draft.subject : null;
  const scoresBefore = slug ? scoreWork(db, slug, kept) : new Set<string>();
  const { after, scoresAfter } = rolledBack(db, () => {
    applyCriteriaDraft(db, draft);
    return { after: decideFromStored(db, keys), scoresAfter: slug ? scoreWork(db, slug, kept) : new Set<string>() };
  });

  let toKept = 0;
  let toSetAside = 0;
  let answersNeeded = 0;
  for (const key of keys) {
    if (after.needsAnswers.has(key)) {
      if (!before.needsAnswers.has(key)) answersNeeded += 1;
      continue;
    }
    const was = before.verdicts.get(key);
    const now = after.verdicts.get(key);
    if (was === 'filtered' && now === 'passed') toKept += 1;
    if (was === 'passed' && now === 'filtered') toSetAside += 1;
  }
  const scoresNeeded = [...scoresAfter].filter((k) => !scoresBefore.has(k)).length;
  const forecastQuestions =
    draft.kind === 'perspective'
      ? forecastFollow(db, draft.subject, readCriterionContent(db, 'perspective', draft.subject)!, draft.content)
      : [];
  return {
    photos: keys.length,
    instant: answersNeeded > 0 ? null : { to_kept: toKept, to_set_aside: toSetAside },
    answers_needed: answersNeeded,
    scores_needed: scoresNeeded,
    estimate: estimateRun({ cull: answersNeeded, score: scoresNeeded }),
    forecast_questions: forecastQuestions,
  };
}
