import type { CriteriaEffect, ScoreForecastQuestion } from '../../services/api'
import { Button } from '../ui/Button'
import {
  CRITERIA_FOLLOW_AFTER,
  CRITERIA_FOLLOW_ASK,
  CRITERIA_FOLLOW_BEFORE,
  CRITERIA_FOLLOW_HAND_WRITTEN,
  CRITERIA_FOLLOW_KEEP,
  CRITERIA_FOLLOW_LEVEL,
  CRITERIA_FOLLOW_TITLE,
  CRITERIA_FOLLOW_UPDATE,
} from '../../constants/strings'

export type FollowChoice = 'update' | 'keep' | null

type Follow = CriteriaEffect['forecast_questions'][number]

/** The parts of the question the rubric edit changes, as they read on one side. */
function changedParts(q: ScoreForecastQuestion, other: ScoreForecastQuestion): string[] {
  const parts: string[] = []
  if (q.name !== other.name) parts.push(q.name)
  if (q.instructions !== other.instructions) parts.push(q.instructions)
  q.levels.forEach((l, i) => {
    if (l !== other.levels[i]) parts.push(CRITERIA_FOLLOW_LEVEL(i + 1, l))
  })
  if (q.applies !== other.applies && q.applies) parts.push(q.applies)
  return parts
}

/**
 * A rubric draft's forecast questions: each that follows the rubric, before and after, with the choice to
 * update it; each written by hand, left as it is.
 */
export function ForecastFollow({
  follow,
  choice,
  onChoose,
}: {
  follow: readonly Follow[]
  choice: FollowChoice
  onChoose: (c: Exclude<FollowChoice, null>) => void
}) {
  if (follow.length === 0) return null
  return (
    <div className="space-y-2 rounded-base border border-border bg-surface px-3.5 py-2.5 text-sm" data-testid="forecast-follow">
      <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{CRITERIA_FOLLOW_TITLE}</div>
      {follow.map((f) =>
        f.after ? (
          <div key={f.id} className="space-y-2">
            <p className="text-text">{CRITERIA_FOLLOW_ASK(f.name)}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <div className="text-xs text-text-tertiary">{CRITERIA_FOLLOW_BEFORE}</div>
                {changedParts(f.before, f.after).map((t) => (
                  <p key={t} className="text-text-secondary">
                    {t}
                  </p>
                ))}
              </div>
              <div>
                <div className="text-xs text-text-tertiary">{CRITERIA_FOLLOW_AFTER}</div>
                {changedParts(f.after, f.before).map((t) => (
                  <p key={t} className="text-text">
                    {t}
                  </p>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <p key={f.id} className="text-text-secondary">
            {CRITERIA_FOLLOW_HAND_WRITTEN(f.name)}
          </p>
        ),
      )}
      {follow.some((f) => f.after) ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={choice === 'update' ? 'primary' : 'secondary'} aria-pressed={choice === 'update'} onClick={() => onChoose('update')}>
            {CRITERIA_FOLLOW_UPDATE}
          </Button>
          <Button size="sm" variant={choice === 'keep' ? 'primary' : 'secondary'} aria-pressed={choice === 'keep'} onClick={() => onChoose('keep')}>
            {CRITERIA_FOLLOW_KEEP}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
