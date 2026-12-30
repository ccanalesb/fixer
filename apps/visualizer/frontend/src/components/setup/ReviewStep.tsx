import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../ui/Button'
import { InlineNotice } from '../ui/InlineNotice'
import { ReadinessNote } from '../review-and-start/ReadinessNote'
import { useReviewAndStart } from '../../hooks/useReviewAndStart'
import { onboardingChanged } from '../../data'
import {
  OnboardingAPI,
  type DecideModelOffer,
  type OnboardingCapabilities,
  type OnboardingStep,
  type OnboardingView,
  type PlanReadiness,
  type WorkPlan,
} from '../../services/api'
import {
  formatEstimate,
  RS_CULL_CRITERIA,
  RS_MODEL_NAME,
  RS_PHOTO_COUNT,
  RS_PHOTO_COUNT_PENDING,
  runResultsRoute,
  SETUP_CHANGE,
  SETUP_REVIEW_AI,
  SETUP_REVIEW_CHANGED,
  SETUP_REVIEW_CRITERIA,
  SETUP_REVIEW_FILES,
  SETUP_REVIEW_FIXER_WILL,
  SETUP_REVIEW_LIGHTROOM,
  SETUP_REVIEW_NO_CRITERIA,
  SETUP_REVIEW_NOTHING_WRITTEN,
  SETUP_REVIEW_PHOTOS,
  SETUP_REVIEW_PREPARING_CULL,
  SETUP_REVIEW_PREPARING_PHOTOS,
  SETUP_REVIEW_STILL_PREPARING,
  SETUP_REVIEW_TAKES,
  SETUP_SAVE_AND_START,
  SETUP_SAVE_WITHOUT_RUNNING,
  SETUP_START,
  SETUP_START_WHILE_PREPARING,
  SETUP_STARTING,
} from '../../constants/strings'
import { chosenCapabilityTitles } from './capabilities'

function Row({
  label,
  changed,
  onChange,
  children,
}: {
  label: string
  changed?: boolean
  onChange?: () => void
  children: ReactNode
}) {
  return (
    <div className="grid gap-1 px-4 py-3 sm:grid-cols-[9rem_1fr_auto] sm:items-baseline">
      <dt className="text-text-secondary">
        {label}
        {changed ? (
          <span className="ml-2 rounded-full bg-accent-light px-1.5 py-0.5 text-[11px] font-medium text-accent">
            {SETUP_REVIEW_CHANGED}
          </span>
        ) : null}
      </dt>
      <dd className="min-w-0 space-y-1 text-text">{children}</dd>
      {onChange ? (
        <button type="button" className="justify-self-start text-sm font-medium text-accent hover:underline" onClick={onChange}>
          {SETUP_CHANGE}
        </button>
      ) : null}
    </div>
  )
}

function aiLine(plan: WorkPlan, caps: OnboardingCapabilities): string {
  const m = plan.describe.model
  return [
    caps.cull && plan.cull.on ? plan.cull.model : null,
    caps.describe || caps.score ? RS_MODEL_NAME(m.model, m.provider_name) : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

function criteriaLine(plan: WorkPlan): string {
  return [
    plan.cull.on ? RS_CULL_CRITERIA(plan.cull.profiles, plan.cull.forecast, plan.cull.forecast_version) : null,
    plan.score.chosen ? plan.score.perspectives.map((p) => p.name).join(', ') : null,
  ]
    .filter(Boolean)
    .join(' · ') || SETUP_REVIEW_NO_CRITERIA
}

/** Review what setup will run, with what changed since it was reopened, and start it. */
export function ReviewStep({
  view,
  scopeLabel,
  archivePercent,
  catalogKind,
  onGoTo,
}: {
  view: OnboardingView
  scopeLabel: string | null
  /** How far the archive's preparation is, while it runs. */
  archivePercent: number | null
  catalogKind: 'folder' | 'lightroom'
  onGoTo: (step: OnboardingStep) => void
}) {
  const navigate = useNavigate()
  const rs = useReviewAndStart()
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const state = view.state!
  const caps = state.capabilities
  const changes = view.changes
  const decideModel: DecideModelOffer = view.decide_model
  const { plan } = rs
  const cullPreparing = caps.cull && decideModel.offered && decideModel.status === 'preparing'
  const stillPreparing = !state.reopened && (archivePercent !== null || cullPreparing)

  const readiness = (r: PlanReadiness) =>
    r.ready && !r.message ? null : (
      <ReadinessNote
        readiness={r}
        checking={rs.planning}
        onOpen={(where) => onGoTo(where === 'ai_helpers' ? 'ai' : 'criteria')}
        onRepaired={rs.refreshPlan}
      />
    )

  const start = async () => {
    setStarting(true)
    setError(null)
    try {
      const { job } = await OnboardingAPI.start()
      onboardingChanged()
      navigate(runResultsRoute(job.id))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      rs.refreshPlan()
    } finally {
      setStarting(false)
    }
  }
  const close = async () => {
    setError(null)
    try {
      await OnboardingAPI.close()
      onboardingChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const canStart = plan !== null && plan.ready && plan.photos > 0 && !rs.planning && !starting
  const photosLine = plan ? `${scopeLabel ? `${scopeLabel} · ` : ''}${RS_PHOTO_COUNT(plan.photos)}` : RS_PHOTO_COUNT_PENDING

  return (
    <>
      <dl className="divide-y divide-border rounded-card border border-border text-sm">
        <Row label={SETUP_REVIEW_PHOTOS} changed={changes?.scope} onChange={() => onGoTo('scope')}>
          <p data-testid="setup-review-photos">{photosLine}</p>
        </Row>
        <Row label={SETUP_REVIEW_FIXER_WILL} changed={changes?.capabilities} onChange={() => onGoTo('capabilities')}>
          <p>{chosenCapabilityTitles(caps).join(' → ')}</p>
        </Row>
        <Row label={SETUP_REVIEW_AI} changed={changes?.ai} onChange={() => onGoTo('ai')}>
          {plan ? (
            <>
              <p>{aiLine(plan, caps)}</p>
              {plan.cull.on ? readiness(plan.cull.readiness) : null}
              {plan.describe.chosen ? readiness(plan.describe.readiness) : null}
              {plan.score.chosen && !plan.describe.chosen ? readiness(plan.score.readiness) : null}
            </>
          ) : (
            <p className="text-text-secondary">{RS_PHOTO_COUNT_PENDING}</p>
          )}
        </Row>
        <Row label={SETUP_REVIEW_CRITERIA} changed={changes?.criteria} onChange={() => onGoTo('criteria')}>
          <p>{plan ? criteriaLine(plan) : RS_PHOTO_COUNT_PENDING}</p>
        </Row>
        {stillPreparing ? (
          <Row label={SETUP_REVIEW_STILL_PREPARING}>
            <p data-testid="setup-review-preparing">
              {[
                archivePercent !== null && plan ? SETUP_REVIEW_PREPARING_PHOTOS(archivePercent, plan.photos) : null,
                cullPreparing ? SETUP_REVIEW_PREPARING_CULL(decideModel.name) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </Row>
        ) : null}
        <Row label={SETUP_REVIEW_TAKES}>
          <p data-testid="setup-review-estimate">{plan ? formatEstimate(plan.estimate.seconds) : RS_PHOTO_COUNT_PENDING}</p>
        </Row>
        <Row label={catalogKind === 'folder' ? SETUP_REVIEW_FILES : SETUP_REVIEW_LIGHTROOM}>
          <p>{SETUP_REVIEW_NOTHING_WRITTEN}</p>
        </Row>
      </dl>
      {state.reopened ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={!canStart} onClick={() => void start()}>
            {starting ? SETUP_STARTING : SETUP_SAVE_AND_START(scopeLabel ?? RS_PHOTO_COUNT(plan?.photos ?? 0))}
          </Button>
          <Button onClick={() => void close()}>{SETUP_SAVE_WITHOUT_RUNNING}</Button>
        </div>
      ) : (
        <>
          <Button variant="primary" disabled={!canStart} onClick={() => void start()}>
            {starting ? SETUP_STARTING : SETUP_START}
          </Button>
          {stillPreparing ? <p className="text-xs text-text-tertiary">{SETUP_START_WHILE_PREPARING}</p> : null}
        </>
      )}
      {rs.planError ? <InlineNotice tone="error">{rs.planError}</InlineNotice> : null}
      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
    </>
  )
}
