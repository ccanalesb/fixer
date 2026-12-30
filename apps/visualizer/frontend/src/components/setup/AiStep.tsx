import { Suspense, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../ui/Button'
import { Badge } from '../ui/badges'
import { DescribeHelperCard } from '../ai-helpers/DescribeHelperCard'
import { OnlineConsentCard } from '../ai-helpers/OnlineConsentCard'
import { ErrorBoundary, ErrorState, keys, providersChanged, useQuery } from '../../data'
import {
  AiHelpersAPI,
  CullingModelsAPI,
  type AiHelpersStatus,
  type CullingModelsUsable,
  type DecideModelOffer,
  type OnboardingCapabilities,
} from '../../services/api'
import {
  AI_HELPERS_THIS_APP_ROUTE,
  SETUP_AI_ADD_OWN,
  SETUP_AI_CULL,
  SETUP_AI_CULL_OWN_READY,
  SETUP_AI_DECIDE_MODEL_ADD,
  SETUP_AI_DECIDE_MODEL_BACKGROUND,
  SETUP_AI_DECIDE_MODEL_FAILED,
  SETUP_AI_DECIDE_MODEL_LICENCE,
  SETUP_AI_DECIDE_MODEL_PREPARING,
  SETUP_AI_DECIDE_MODEL_READY,
  SETUP_AI_DECIDE_MODEL_RETRY,
  SETUP_AI_DECIDE_MODEL_SIZE,
  SETUP_AI_DECIDE_MODEL_SOURCE,
  SETUP_AI_DECIDE_MODEL_SUBTITLE,
  SETUP_AI_NEEDS_CULL,
  SETUP_AI_NEEDS_DESCRIBE,
  SETUP_AI_NO_CULL_MODEL,
  SETUP_AI_WITHOUT_CULL,
  SETUP_CONTINUE,
} from '../../constants/strings'

const loading = <div className="rounded-card border border-border bg-surface p-4 text-sm text-text-secondary">Loading…</div>

function Section({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary
      fallback={({ error, reset }) => (
        <ErrorState
          error={error}
          reset={() => {
            providersChanged()
            reset()
          }}
        />
      )}
    >
      <Suspense fallback={loading}>{children}</Suspense>
    </ErrorBoundary>
  )
}

/** The Decide model before anything downloads: its size, source and licence, then its download. */
function DecideModelCard({ offer, busy, onAccept }: { offer: DecideModelOffer; busy: boolean; onAccept: () => void }) {
  return (
    <div className="space-y-2 rounded-card border border-border p-4" data-testid="setup-decide-model">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-text">{SETUP_AI_CULL}</div>
          <p className="text-sm text-text-secondary">{SETUP_AI_DECIDE_MODEL_SUBTITLE(offer.name)}</p>
        </div>
        {offer.status === 'not_added' ? (
          <div className="flex flex-col items-end gap-1">
            <Button size="sm" variant="primary" disabled={busy} onClick={onAccept}>
              {offer.last_error ? SETUP_AI_DECIDE_MODEL_RETRY : SETUP_AI_DECIDE_MODEL_ADD}
            </Button>
            <span className="text-xs text-text-tertiary">{SETUP_AI_DECIDE_MODEL_SIZE(offer.download_mb)}</span>
          </div>
        ) : offer.status === 'preparing' ? (
          <Badge variant="accent">{SETUP_AI_DECIDE_MODEL_PREPARING}</Badge>
        ) : (
          <Badge variant="success">{SETUP_AI_DECIDE_MODEL_READY}</Badge>
        )}
      </div>
      <p className="text-xs text-text-tertiary">
        <a href={offer.source_url} target="_blank" rel="noreferrer" className="text-accent hover:underline">
          {SETUP_AI_DECIDE_MODEL_SOURCE(offer.repository)}
        </a>{' '}
        <a href={offer.licence_url} target="_blank" rel="noreferrer" className="text-accent hover:underline">
          {SETUP_AI_DECIDE_MODEL_LICENCE(offer.licence, offer.licence_terms)}
        </a>{' '}
        {SETUP_AI_DECIDE_MODEL_BACKGROUND}
      </p>
      {offer.status === 'not_added' && offer.last_error ? (
        <p className="text-sm text-error" role="alert">
          {SETUP_AI_DECIDE_MODEL_FAILED(offer.last_error)}
        </p>
      ) : null}
    </div>
  )
}

/** Whether the culling profile stage has a model it can use, or one still being prepared. */
function cullModelSet(usable: CullingModelsUsable | null): boolean {
  const s = usable?.culling_profile
  return Boolean(s?.on && s.model && (s.problem === null || s.problem === 'converting'))
}

/** No culling model Fixer can offer: add one's own, or go on without setting aside. */
function NoCullModelCard({ ownSet, onWithout }: { ownSet: boolean; onWithout: () => void }) {
  return (
    <div className="space-y-3 rounded-card border border-border p-4" data-testid="setup-no-cull-model">
      <div>
        <div className="text-sm font-semibold text-text">{SETUP_AI_CULL}</div>
        <p className="text-sm text-text-secondary">{ownSet ? SETUP_AI_CULL_OWN_READY : SETUP_AI_NO_CULL_MODEL}</p>
      </div>
      {ownSet ? null : (
        <div className="flex flex-wrap gap-2">
          <Link
            to={AI_HELPERS_THIS_APP_ROUTE}
            className="inline-flex items-center rounded-base border border-border bg-surface px-3 py-1.5 text-sm font-medium text-text hover:bg-surface-hover"
          >
            {SETUP_AI_ADD_OWN}
          </Link>
          <Button size="sm" variant="ghost" onClick={onWithout}>
            {SETUP_AI_WITHOUT_CULL}
          </Button>
        </div>
      )}
    </div>
  )
}

/** Connect the AI each chosen capability needs, with AI helpers' own cards. */
export function AiStep({
  caps,
  decideModel,
  saving,
  onAcceptDecideModel,
  onWithoutCull,
  onContinue,
}: {
  caps: OnboardingCapabilities
  decideModel: DecideModelOffer
  saving: boolean
  onAcceptDecideModel: () => Promise<void>
  onWithoutCull: () => void
  onContinue: () => void
}) {
  const [accepting, setAccepting] = useState(false)
  const status = useQuery<AiHelpersStatus | null>(
    [...keys.providers.aiHelpers(), 'setup-gate'],
    () => AiHelpersAPI.status().catch(() => null),
    { initialValue: null },
  )
  const usable = useQuery<CullingModelsUsable | null>(
    [...keys.cullingModelsUsable(), 'setup-gate'],
    () => CullingModelsAPI.usable().catch(() => null),
    { initialValue: null },
  )
  const needsVision = caps.describe || caps.score
  const visionTasks = { describe: caps.describe, score: caps.score }
  const visionReady = !needsVision || Boolean(status?.describe.last_test?.ok)
  const ownCullSet = cullModelSet(usable)
  const cullReady = !caps.cull || (decideModel.offered ? decideModel.status !== 'not_added' : ownCullSet)

  const accept = () => {
    setAccepting(true)
    void onAcceptDecideModel().finally(() => setAccepting(false))
  }

  return (
    <>
      {caps.cull ? (
        decideModel.offered ? (
          <DecideModelCard offer={decideModel} busy={accepting || saving} onAccept={accept} />
        ) : (
          <NoCullModelCard ownSet={ownCullSet} onWithout={onWithoutCull} />
        )
      ) : null}
      {needsVision ? (
        <>
          <Section>
            <DescribeHelperCard tasks={visionTasks} />
          </Section>
          <Section>
            <OnlineConsentCard />
          </Section>
        </>
      ) : null}
      <Button variant="primary" disabled={!visionReady || !cullReady || saving} onClick={onContinue}>
        {SETUP_CONTINUE}
      </Button>
      {!cullReady ? <p className="text-xs text-text-tertiary">{SETUP_AI_NEEDS_CULL}</p> : null}
      {!visionReady ? <p className="text-xs text-text-tertiary">{SETUP_AI_NEEDS_DESCRIBE(visionTasks)}</p> : null}
    </>
  )
}
