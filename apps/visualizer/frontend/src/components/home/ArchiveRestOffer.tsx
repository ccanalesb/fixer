import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { keys, useQuery } from '../../data'
import {
  OnboardingAPI,
  ReviewAndStartAPI,
  RunsAPI,
  type OnboardingView,
  type WorkPlan,
  type WorkRequest,
} from '../../services/api'
import type { Run } from '../../types/run'
import { runCulls, runTitle } from '../../utils/runWords'
import { useNewShoot } from '../../hooks/useNewShoot'
import {
  formatEstimate,
  HOME_ARCHIVE_REST,
  HOME_ARCHIVE_REST_CHECKING,
  HOME_ARCHIVE_REST_REVIEW,
  HOME_ARCHIVE_REST_TITLE,
  HOME_FIRST_RESULT,
  HOME_FIRST_RESULT_LINE,
  HOME_OPEN_RESULT,
  REVIEW_AND_START_ROUTE,
  runResultsRoute,
} from '../../constants/strings'

/** Photos with work left, the capability with most of it. */
function photosLeft(plan: WorkPlan): number {
  return Math.max(
    plan.cull.on ? plan.cull.new : 0,
    plan.describe.chosen ? plan.describe.new : 0,
    plan.score.chosen ? plan.score.new : 0,
  )
}

/** After setup's first run has a result: that result, and the rest of the archive with what running the same on it takes. */
export function ArchiveRestOffer() {
  const navigate = useNavigate()
  const view = useQuery<OnboardingView | null>(keys.onboarding.view(), () => OnboardingAPI.get().catch(() => null), {
    initialValue: null,
  })
  const firstRunId = view?.state?.step === 'done' ? view.state.first_run_id : null
  const [run, setRun] = useState<Run | null>(null)
  const [rest, setRest] = useState<{ request: WorkRequest; plan: WorkPlan } | null>(null)
  const [checking, setChecking] = useState(false)
  const shoot = useNewShoot()

  useEffect(() => {
    if (!firstRunId) return
    let cancelled = false
    RunsAPI.get(firstRunId)
      .then((r) => {
        if (!cancelled) setRun(r)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [firstRunId])

  const finished = run !== null && (run.status === 'finished' || run.status === 'stopped')
  useEffect(() => {
    if (!finished) return
    let cancelled = false
    setChecking(true)
    ReviewAndStartAPI.current()
      .then(async ({ request }) => {
        const whole: WorkRequest = {
          ...request,
          scope: { kind: 'all', folder: null, date_filter: null, image_keys: null, label: null },
        }
        const plan = await ReviewAndStartAPI.plan(whole)
        if (!cancelled) setRest({ request: whole, plan })
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setChecking(false)
      })
    return () => {
      cancelled = true
    }
  }, [finished])

  if (!run || !finished || !run.summary) return null
  const left = rest ? photosLeft(rest.plan) : null
  // Photos left that are all new since the last run are already offered as a new shoot.
  const onlyNewLeft = left !== null && shoot !== null && left <= shoot.count

  const review = async () => {
    if (rest) await ReviewAndStartAPI.saveDraft(rest.request).catch(() => {})
    navigate(REVIEW_AND_START_ROUTE)
  }

  return (
    <section className="space-y-3" aria-labelledby="home-first-result-heading" data-testid="home-archive-rest">
      <h2 id="home-first-result-heading" className="text-card-title text-text">
        {HOME_FIRST_RESULT}
      </h2>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold text-text">{runTitle(run)}</p>
            <p className="text-sm text-text-secondary">
              {HOME_FIRST_RESULT_LINE(run.summary.photos, run.summary.kept, run.summary.set_aside, runCulls(run))}
            </p>
          </div>
          <Link to={runResultsRoute(run.id)} className="text-sm font-medium text-accent hover:underline">
            {HOME_OPEN_RESULT}
          </Link>
        </div>
      </Card>
      {left === 0 || onlyNewLeft ? null : (
        <Card>
          <p className="font-semibold text-text">{HOME_ARCHIVE_REST_TITLE}</p>
          <p className="mt-1 text-sm text-text-secondary" data-testid="home-archive-rest-line">
            {rest && left !== null ? HOME_ARCHIVE_REST(left, formatEstimate(rest.plan.estimate.seconds)) : checking ? HOME_ARCHIVE_REST_CHECKING : null}
          </p>
          <Button className="mt-3" size="sm" variant="primary" disabled={!rest} onClick={() => void review()}>
            {HOME_ARCHIVE_REST_REVIEW}
          </Button>
        </Card>
      )}
    </section>
  )
}
