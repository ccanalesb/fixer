import { useState } from 'react'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { PastRunRow, RunCard } from '../components/activity/RunCard'
import { useLiveRuns } from '../hooks/useRuns'
import {
  ACTIVITY_LOAD_FAILED,
  ACTIVITY_NO_PAST_RUNS,
  ACTIVITY_NOTHING_RUNNING,
  ACTIVITY_PAST_RUNS,
  ACTIVITY_RUNNING_NOW,
  ACTIVITY_SHOW_MORE,
  ACTIVITY_SUBTITLE,
  ACTIVITY_TITLE,
} from '../constants/strings'

const PAST_PAGE = 20

/** Runs now and past runs, each leading to its results. */
export function ActivityPage() {
  const [pastLimit, setPastLimit] = useState(PAST_PAGE)
  const active = useLiveRuns('active', { poll: true })
  const past = useLiveRuns('past', { limit: pastLimit })
  const refreshBoth = () => {
    void active.refresh()
    void past.refresh()
  }
  const error = active.error ?? past.error

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-section text-text mb-2">{ACTIVITY_TITLE}</h1>
        <p className="text-text-secondary">{ACTIVITY_SUBTITLE}</p>
      </div>
      {error && (
        <p className="mb-4 text-sm text-error" role="alert">
          {ACTIVITY_LOAD_FAILED} {error.message}
        </p>
      )}

      <h2 className="text-card-title text-text mb-3">{ACTIVITY_RUNNING_NOW}</h2>
      <div className="max-w-3xl space-y-4">
        {active.runs === null ? null : active.runs.length === 0 ? (
          <p className="text-sm text-text-secondary">{ACTIVITY_NOTHING_RUNNING}</p>
        ) : (
          active.runs.map((run) => <RunCard key={run.id} run={run} onChanged={refreshBoth} />)
        )}
      </div>

      <h2 className="text-card-title text-text mt-10 mb-3">{ACTIVITY_PAST_RUNS}</h2>
      <Card className="max-w-3xl">
        {past.runs === null ? null : past.runs.length === 0 ? (
          <p className="text-sm text-text-secondary">{ACTIVITY_NO_PAST_RUNS}</p>
        ) : (
          <div className="divide-y divide-border">
            {past.runs.map((run) => (
              <PastRunRow key={run.id} run={run} onChanged={refreshBoth} />
            ))}
          </div>
        )}
        {past.runs !== null && past.total > past.runs.length && (
          <div className="pt-3">
            <Button size="sm" variant="ghost" onClick={() => setPastLimit((n) => n + PAST_PAGE)}>
              {ACTIVITY_SHOW_MORE}
            </Button>
          </div>
        )}
      </Card>
    </div>
  )
}
