import { useEffect, useState } from 'react'
import { Button } from '../ui/Button'
import { InlineNotice } from '../ui/InlineNotice'
import { PathSummary } from '../processing/SettingRow'
import { CriteriaPage } from '../../pages/CriteriaPage'
import { cullingModelsChanged, cullingProfilesChanged, keys, onboardingChanged, useQuery } from '../../data'
import {
  AiHelpersAPI,
  OnboardingAPI,
  type AiHelpersStatus,
  type OnboardingStep,
  type OnboardingUpdate,
  type OnboardingView,
} from '../../services/api'
import type { useFirstRunSetup } from '../../hooks/useFirstRunSetup'
import { catalogCacheBuildOverallPercent } from '../../utils/catalogCacheBuildProgress'
import { forCatalogKind } from '../../utils/catalogKindCopy'
import {
  FIRST_RUN_KIND_FOLDER,
  FIRST_RUN_KIND_LRCAT,
  FIRST_RUN_WELCOME_TITLE,
  RS_MODEL_NAME,
  SETUP_AI_OWN_CULL_MODEL,
  SETUP_AI_SUMMARY_CULL,
  SETUP_AI_SUMMARY_DESCRIBE,
  SETUP_AI_TITLE,
  SETUP_ARCHIVE_PHOTOS,
  SETUP_ARCHIVE_PREPARED,
  SETUP_ARCHIVE_PREPARING,
  SETUP_ARCHIVE_TITLE,
  SETUP_CAPABILITIES_TITLE,
  SETUP_CONTINUE,
  SETUP_CRITERIA_SUMMARY,
  SETUP_CRITERIA_TITLE,
  SETUP_LEAD,
  SETUP_NOTHING_CHOSEN,
  SETUP_OK,
  SETUP_REOPENED_CLOSE,
  SETUP_REOPENED_NOTICE,
  SETUP_REVIEW_TITLE,
  SETUP_SCOPE_PHOTOS,
  SETUP_SCOPE_TITLE,
  SETUP_SCOPE_TITLE_REOPENED,
  SETUP_STARTING_CRITERIA,
  SETUP_TITLE,
  SETUP_WELCOME_BACK,
  SETUP_WELCOME_BACK_PREPARING,
} from '../../constants/strings'
import { AiStep } from './AiStep'
import { CapabilitiesStep } from './CapabilitiesStep'
import { chosenCapabilityTitles } from './capabilities'
import { ReviewStep } from './ReviewStep'
import { ScopeStep } from './ScopeStep'
import { StepCard, StepShell } from './StepCard'
import { markWelcomeBackSaid, welcomeBackPending } from './welcomeBack'

type SetupState = ReturnType<typeof useFirstRunSetup>

const ORDER: readonly OnboardingStep[] = ['capabilities', 'ai', 'criteria', 'scope', 'review']

/** How often setup asks again while the Decide model is downloading. */
const DECIDE_MODEL_POLL_MS = 5000

/** Setup's steps after the archive: what Fixer does, its AI, criteria, the photos to start with, and Review and start. */
export function SetupSteps({ view, firstRun }: { view: OnboardingView; firstRun: SetupState }) {
  const state = view.state!
  const reopened = state.reopened
  const caps = state.capabilities
  const decideModel = view.decide_model
  const current = Math.max(0, ORDER.indexOf(state.step))
  const offset = reopened ? 1 : 2
  const num = (step: OnboardingStep) => ORDER.indexOf(step) + offset
  const status = (step: OnboardingStep) => {
    const i = ORDER.indexOf(step)
    return i < current ? 'done' : i === current ? 'active' : 'locked'
  }

  const archivePercent = firstRun.importRunning ? catalogCacheBuildOverallPercent(firstRun.importJob) : null
  // Taken when setup opens, so moving on a step greets no one; a resumed preparation is known only once its job loads.
  const [opened] = useState(() => ({
    pending: welcomeBackPending() && !reopened,
    laterStep: current > 0,
    step: current + offset,
  }))
  const [welcomeDismissed, setWelcomeDismissed] = useState(false)
  const welcome =
    opened.pending && !welcomeDismissed && (opened.laterStep || firstRun.importResumed) ? opened.step : null
  useEffect(() => markWelcomeBackSaid(), [])

  useEffect(() => {
    if (decideModel.status !== 'preparing') return
    const timer = setInterval(() => {
      onboardingChanged()
      cullingModelsChanged()
    }, DECIDE_MODEL_POLL_MS)
    return () => clearInterval(timer)
  }, [decideModel.status])

  const scopes = useQuery(keys.onboarding.scopes(), () => OnboardingAPI.scopes().catch(() => ({ scopes: [] })), {
    initialValue: { scopes: [] },
  }).scopes
  const helpers = useQuery<AiHelpersStatus | null>(
    [...keys.providers.aiHelpers(), 'setup-gate'],
    () => AiHelpersAPI.status().catch(() => null),
    { initialValue: null },
  )

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const act = async (fn: () => Promise<unknown>) => {
    setSaving(true)
    setError(null)
    try {
      await fn()
      onboardingChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }
  const save = (update: OnboardingUpdate) => act(() => OnboardingAPI.update(update))
  const goTo = (step: OnboardingStep) => void save({ step })

  const chosenScope = scopes.find((s) => s.id === state.scope_choice) ?? null
  const catalogKind = firstRun.catalog.status?.catalogKind ?? 'lightroom'
  const describeModel = helpers?.describe.model ? RS_MODEL_NAME(helpers.describe.model, helpers.describe.provider_name) : null

  return (
    <div className="mx-auto mt-6 max-w-2xl">
      {welcome !== null ? (
        <InlineNotice className="mb-4 flex items-start justify-between gap-3">
          <span>
            {SETUP_WELCOME_BACK(welcome)}
            {archivePercent !== null ? ` ${SETUP_WELCOME_BACK_PREPARING(archivePercent)}` : ''}
          </span>
          <Button size="sm" onClick={() => setWelcomeDismissed(true)}>
            {SETUP_OK}
          </Button>
        </InlineNotice>
      ) : null}
      {reopened ? (
        <InlineNotice className="mb-4 flex items-start justify-between gap-3">
          <span>{SETUP_REOPENED_NOTICE}</span>
          <Button size="sm" variant="ghost" onClick={() => void act(() => OnboardingAPI.close())}>
            {SETUP_REOPENED_CLOSE}
          </Button>
        </InlineNotice>
      ) : null}

      <div className="text-center">
        <h1 className="mb-2 text-[32px] font-bold tracking-tight text-text">{reopened ? SETUP_TITLE : FIRST_RUN_WELCOME_TITLE}</h1>
        <p className="text-text-secondary">{SETUP_LEAD}</p>
      </div>

      <div className="mt-8 space-y-3 text-left">
        {reopened ? null : (
          <StepShell n={1} status="done">
            <h2 className="font-semibold text-text">{SETUP_ARCHIVE_TITLE}</h2>
            <div className="rounded-lg border border-border bg-surface px-3.5 py-3">
              <p className="text-sm font-semibold text-text">
                {forCatalogKind(catalogKind, FIRST_RUN_KIND_LRCAT, FIRST_RUN_KIND_FOLDER)}
              </p>
              <p className="mt-1 text-sm text-text">
                <PathSummary path={firstRun.catalog.status?.resolvedPath ?? firstRun.catalog.status?.path ?? ''} />
              </p>
              {firstRun.catalog.status?.photoCount != null ? (
                <p className="mt-1 text-sm text-text-tertiary">{SETUP_ARCHIVE_PHOTOS(firstRun.catalog.status.photoCount)}</p>
              ) : null}
            </div>
            <p className="text-xs text-text-tertiary" data-testid="setup-archive-preparation">
              {archivePercent !== null ? SETUP_ARCHIVE_PREPARING(archivePercent) : SETUP_ARCHIVE_PREPARED}
            </p>
          </StepShell>
        )}

        <StepCard
          n={num('capabilities')}
          status={status('capabilities')}
          title={SETUP_CAPABILITIES_TITLE}
          onChange={() => goTo('capabilities')}
          summary={<p className="text-sm text-text-secondary">{chosenCapabilityTitles(caps).join(' · ') || SETUP_NOTHING_CHOSEN}</p>}
        >
          <CapabilitiesStep
            initial={caps}
            decideModel={decideModel}
            saving={saving}
            onContinue={(next) => void save({ capabilities: next, step: 'ai' })}
          />
        </StepCard>

        <StepCard
          n={num('ai')}
          status={status('ai')}
          title={SETUP_AI_TITLE}
          onChange={() => goTo('ai')}
          summary={
            <ul className="space-y-0.5 text-sm text-text-secondary">
              {caps.cull ? (
                <li>{SETUP_AI_SUMMARY_CULL(decideModel.offered ? decideModel.name : SETUP_AI_OWN_CULL_MODEL, decideModel.offered && decideModel.status === 'preparing')}</li>
              ) : null}
              {(caps.describe || caps.score) && describeModel ? <li>{SETUP_AI_SUMMARY_DESCRIBE(describeModel, { describe: caps.describe, score: caps.score })}</li> : null}
            </ul>
          }
        >
          <AiStep
            caps={caps}
            decideModel={decideModel}
            saving={saving}
            onAcceptDecideModel={() =>
              act(async () => {
                await OnboardingAPI.acceptDecideModel()
                cullingModelsChanged()
                cullingProfilesChanged()
              })
            }
            onWithoutCull={() => void save({ capabilities: { ...caps, cull: false } })}
            onContinue={() => goTo('criteria')}
          />
        </StepCard>

        <StepCard
          n={num('criteria')}
          status={status('criteria')}
          title={SETUP_CRITERIA_TITLE}
          onChange={() => goTo('criteria')}
          summary={<p className="text-sm text-text-secondary">{SETUP_CRITERIA_SUMMARY}</p>}
        >
          {reopened ? null : <p className="text-sm text-text-secondary">{SETUP_STARTING_CRITERIA}</p>}
          <CriteriaPage embedded />
          <Button variant="primary" disabled={saving} onClick={() => goTo('scope')}>
            {SETUP_CONTINUE}
          </Button>
        </StepCard>

        <StepCard
          n={num('scope')}
          status={status('scope')}
          title={reopened ? SETUP_SCOPE_TITLE_REOPENED : SETUP_SCOPE_TITLE}
          onChange={() => goTo('scope')}
          summary={
            chosenScope ? (
              <p className="text-sm text-text-secondary">
                {chosenScope.label} · {SETUP_SCOPE_PHOTOS(chosenScope.photos)}
              </p>
            ) : null
          }
        >
          <ScopeStep
            scopes={scopes}
            initial={state.scope_choice}
            reopened={reopened}
            saving={saving}
            onContinue={(id) => void save({ scope_choice: id, step: 'review' })}
          />
        </StepCard>

        <StepCard n={num('review')} status={status('review')} title={SETUP_REVIEW_TITLE}>
          <ReviewStep
            view={view}
            scopeLabel={chosenScope?.label ?? null}
            archivePercent={archivePercent}
            catalogKind={catalogKind}
            onGoTo={goTo}
          />
        </StepCard>
      </div>

      {error ? (
        <InlineNotice tone="error" className="mt-4">
          {error}
        </InlineNotice>
      ) : null}
    </div>
  )
}
