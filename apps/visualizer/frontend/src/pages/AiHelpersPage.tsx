import { Suspense, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { DescribeHelperCard } from '../components/ai-helpers/DescribeHelperCard'
import { OnlineConsentCard } from '../components/ai-helpers/OnlineConsentCard'
import { SetAsideHelperCard } from '../components/ai-helpers/SetAsideHelperCard'
import { CullingModelsSection } from '../components/processing/CullingModelsSection'
import { ProvidersTab } from '../components/processing/ProvidersTab'
import { ReviewAndStartReturnNotice } from '../components/review-and-start/ReturnNotice'
import { ReopenSetupButton } from '../components/setup/ReopenSetupButton'
import { FoldingCard } from '../components/ui/Card/FoldingCard'
import { ErrorBoundary, ErrorState, cullingModelsChanged, providersChanged } from '../data'
import {
  AI_HELPERS_ADVANCED,
  AI_HELPERS_ADVANCED_ID,
  AI_HELPERS_ADVANCED_LEAD,
  AI_HELPERS_LEAD,
  AI_HELPERS_TITLE,
  THIS_APP_SECTION_ID,
} from '../constants/strings'

const loading = (
  <div className="rounded-card border border-border bg-surface p-6 text-center text-sm text-text-secondary">Loading…</div>
)

function Section({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return (
    <ErrorBoundary
      fallback={({ error, reset }) => (
        <ErrorState
          error={error}
          reset={() => {
            onRetry()
            reset()
          }}
        />
      )}
    >
      <Suspense fallback={loading}>{children}</Suspense>
    </ErrorBoundary>
  )
}

/** Links that land on a row inside Providers and models, culling models included. */
const linksIntoAdvanced = (hash: string) =>
  hash === `#${AI_HELPERS_ADVANCED_ID}` ||
  hash === '#system-one-providers' ||
  hash === `#${THIS_APP_SECTION_ID}` ||
  hash.startsWith('#task-') ||
  hash.startsWith('#stage-')

/** Who answers each task, its last test with a photo, consent for online services, and providers in the advanced part. */
export function AiHelpersPage() {
  const { hash } = useLocation()
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-section text-text mb-2">{AI_HELPERS_TITLE}</h1>
          <p className="text-text-secondary">{AI_HELPERS_LEAD}</p>
        </div>
        <ReopenSetupButton at="ai" />
      </div>

      <ReviewAndStartReturnNotice />

      <div className="space-y-6">
        <Section onRetry={providersChanged}>
          <DescribeHelperCard />
        </Section>
        <Section onRetry={cullingModelsChanged}>
          <SetAsideHelperCard />
        </Section>
        <Section onRetry={providersChanged}>
          <OnlineConsentCard />
        </Section>
        <FoldingCard
          id={AI_HELPERS_ADVANCED_ID}
          title={AI_HELPERS_ADVANCED}
          summary={AI_HELPERS_ADVANCED_LEAD}
          storageKey="ai-helpers.advanced"
          linkedInside={linksIntoAdvanced(hash)}
        >
          <div className="space-y-6">
            <Section onRetry={providersChanged}>
              <ProvidersTab />
            </Section>
            <Section onRetry={cullingModelsChanged}>
              <CullingModelsSection />
            </Section>
          </div>
        </FoldingCard>
      </div>
    </div>
  )
}
