import type { CriteriaEffect } from '../../services/api'
import { Badge } from '../ui/badges'
import {
  CRITERIA_CHECKED_DEFAULT_NAME,
  CRITERIA_IMPACT_ANSWERS,
  CRITERIA_IMPACT_INSTANT,
  CRITERIA_IMPACT_LATER,
  CRITERIA_IMPACT_NO_AI_NEEDED,
  CRITERIA_IMPACT_NO_CHANGE,
  CRITERIA_IMPACT_NONE_CHECKED,
  CRITERIA_IMPACT_PENDING,
  CRITERIA_IMPACT_RUBRIC_UNCHANGED,
  CRITERIA_IMPACT_SCORES,
  CRITERIA_IMPACT_TIME,
  CRITERIA_IMPACT_TITLE,
  CRITERIA_NEEDS_AI,
  CRITERIA_NO_AI,
  formatEstimate,
} from '../../constants/strings'

export function ImpactBox({
  effect,
  error,
  rubricUnchanged = false,
}: {
  effect: CriteriaEffect | null
  error: string | null
  /** A perspective draft that leaves the rubric text, which scores are made from, as saved. */
  rubricUnchanged?: boolean
}) {
  if (error) {
    return (
      <p className="text-sm text-error" role="alert">
        {error}
      </p>
    )
  }
  if (!effect) return <p className="text-sm text-text-tertiary">{CRITERIA_IMPACT_PENDING}</p>
  const scope = effect.scope.name ?? CRITERIA_CHECKED_DEFAULT_NAME
  if (effect.scope.photos === 0) return <p className="text-sm text-text-secondary">{CRITERIA_IMPACT_NONE_CHECKED}</p>
  const needsAi = effect.answers_needed > 0 || effect.scores_needed > 0
  return (
    <div className="rounded-base border border-border bg-surface px-3.5 py-2.5 text-sm space-y-2" data-testid="impact">
      <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">
        {CRITERIA_IMPACT_TITLE(scope, effect.scope.photos)}
      </div>
      {effect.instant ? (
        <p className="text-text">
          <Badge variant="success">{CRITERIA_NO_AI}</Badge>{' '}
          {effect.instant.to_kept === 0 && effect.instant.to_set_aside === 0
            ? CRITERIA_IMPACT_NO_CHANGE
            : CRITERIA_IMPACT_INSTANT(scope, effect.instant.to_kept, effect.instant.to_set_aside)}
          {needsAi ? null : ` ${CRITERIA_IMPACT_NO_AI_NEEDED}`}
          {!needsAi && rubricUnchanged ? ` ${CRITERIA_IMPACT_RUBRIC_UNCHANGED}` : null}
        </p>
      ) : effect.answers_needed > 0 ? (
        <p className="text-text-secondary">{CRITERIA_IMPACT_LATER}</p>
      ) : null}
      {needsAi ? (
        <div className="space-y-1 text-text">
          {effect.answers_needed > 0 ? (
            <p>
              <Badge variant="warning">{CRITERIA_NEEDS_AI}</Badge> {CRITERIA_IMPACT_ANSWERS(effect.answers_needed)}
            </p>
          ) : null}
          {effect.scores_needed > 0 ? (
            <p>
              <Badge variant="warning">{CRITERIA_NEEDS_AI}</Badge> {CRITERIA_IMPACT_SCORES(effect.scores_needed)}
            </p>
          ) : null}
          <p className="text-text-secondary">{CRITERIA_IMPACT_TIME(formatEstimate(effect.estimate.seconds))}</p>
        </div>
      ) : null}
    </div>
  )
}
