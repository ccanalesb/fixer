import type { CriteriaMadeUnder } from '../../services/api'
import { useApplyToChecked } from '../../hooks/useApplyToChecked'
import { Button } from '../ui/Button'
import {
  CRITERIA_DECIDED_CULLING_OFF,
  CRITERIA_DECIDED_CULLING_STILL_OFF,
  CRITERIA_MADE_UNDER,
  CRITERIA_MADE_UNDER_CURRENT,
  CRITERIA_MADE_UNDER_LATEST,
  CRITERIA_REDECIDE,
  CRITERIA_REFS,
  CRITERIA_RUN_AGAIN,
} from '../../constants/strings'

/** Which criteria a set of photos was decided under and, when newer ones are saved, the ways to apply them. */
export function MadeUnder({ madeUnder, runId }: { madeUnder: CriteriaMadeUnder; runId: string | null }) {
  const { apply, busy, error } = useApplyToChecked()
  const under = CRITERIA_REFS(madeUnder.made_under)
  const current = CRITERIA_REFS(madeUnder.current)
  return (
    <div className="space-y-2 text-sm" data-testid="made-under">
      <p className="text-text-secondary">
        {madeUnder.made_under.length === 0
          ? madeUnder.outdated
            ? CRITERIA_DECIDED_CULLING_OFF(current)
            : CRITERIA_DECIDED_CULLING_STILL_OFF
          : madeUnder.outdated
            ? CRITERIA_MADE_UNDER(under, current)
            : madeUnder.chosen_for_run
            ? CRITERIA_MADE_UNDER_LATEST(under)
            : CRITERIA_MADE_UNDER_CURRENT(under)}
      </p>
      {madeUnder.outdated ? (
        <div className="flex flex-wrap gap-2">
          {madeUnder.redecidable > 0 ? (
            <Button size="sm" variant="primary" disabled={busy} onClick={() => void apply({ run_id: runId, redecide_only: true })}>
              {CRITERIA_REDECIDE}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant={madeUnder.redecidable > 0 ? undefined : 'primary'}
            disabled={busy}
            onClick={() => void apply({ run_id: runId, redecide_only: false })}
          >
            {CRITERIA_RUN_AGAIN(current)}
          </Button>
        </div>
      ) : null}
      {error ? (
        <p className="text-xs text-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
