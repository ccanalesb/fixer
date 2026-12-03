import { Suspense, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { FirstRunSetupScreen } from '../components/setup/FirstRunSetupScreen'
import { SetupSteps } from '../components/setup/SetupSteps'
import { ReopenSetupButton } from '../components/setup/ReopenSetupButton'
import { NewShootOffer } from '../components/home/NewShootOffer'
import { ArchiveRestOffer } from '../components/home/ArchiveRestOffer'
import { useFirstRunSetup } from '../hooks/useFirstRunSetup'
import { InsightsActionCards } from '../components/insights/InsightsActionCards'
import { InsightsKpiRow } from '../components/insights/InsightsKpiRow'
import { InsightsQuickNav } from '../components/insights/InsightsQuickNav'
import { PerspectiveCoverageList } from '../components/insights/PerspectiveCoverageList'
import { HomeRediscoverCards } from '../components/insights/HomeRediscoverCards'
import {
  INSIGHTS_FOOTER_TIMEZONE,
  INSIGHTS_FOOTER_TIMEZONE_FOLDER,
  INSIGHTS_PAGE_SUBTITLE,
  INSIGHTS_PAGE_TITLE,
  INSIGHTS_SECTION_EXPLORE,
  INSIGHTS_SECTION_NEXT_ACTIONS,
  INSIGHTS_SECTION_PERSPECTIVE_COVERAGE,
} from '../constants/strings'
import { ErrorBoundary, ErrorState, catalogLibraryChanged, useQuery } from '../data'
import { keys } from '../data/keys'
import { useCatalogKind } from '../hooks/useCatalogKind'
import { forCatalogKind } from '../utils/catalogKindCopy'
import { OnboardingAPI, SystemAPI, type InsightsSummary, type OnboardingView } from '../services/api'

function errMessage(e: unknown): string {
  if (e instanceof Error) return e.message
  return String(e)
}

type DashboardBundle = {
  insights: InsightsSummary | null
  errInsights: string | null
}

async function fetchDashboardBundle(): Promise<DashboardBundle> {
  try {
    return { insights: await SystemAPI.insightsSummary(), errInsights: null }
  } catch (e) {
    return { insights: null, errInsights: errMessage(e) }
  }
}

const dashboardSuspenseFallback = (
  <div className="rounded-card border border-border bg-surface p-8 text-center text-sm text-text-secondary">
    Loading…
  </div>
)

function DashboardPageInner() {
  const firstRun = useFirstRunSetup()
  const onboarding = useQuery<OnboardingView | null>(keys.onboarding.view(), () => OnboardingAPI.get().catch(() => null))
  const location = useLocation()
  const navigate = useNavigate()

  const locationState = location.state as { startCatalogImport?: boolean } | null
  const pendingCatalogImport = Boolean(locationState?.startCatalogImport)
  const showSetup =
    firstRun.showInsightsSetup || (pendingCatalogImport && !firstRun.loading)

  useEffect(() => {
    if (pendingCatalogImport) catalogLibraryChanged()
  }, [pendingCatalogImport])

  const { loading: setupLoading, importRunning, importStarting, startImport } = firstRun
  useEffect(() => {
    if (!pendingCatalogImport || setupLoading || !showSetup) return
    navigate(location.pathname, { replace: true, state: null })
    if (!importRunning && !importStarting) {
      void startImport()
    }
  }, [
    pendingCatalogImport,
    showSetup,
    location.pathname,
    setupLoading,
    importRunning,
    importStarting,
    startImport,
    navigate,
  ])

  // Setup's later steps show once the archive is being prepared; its problems stay on the archive step.
  const archiveUnderWay =
    firstRun.catalogConfigured &&
    (firstRun.importRunning || firstRun.firstCatalogImportCompleted) &&
    !firstRun.importClipDownloadFailed &&
    !firstRun.sourceMissingPath
  if (onboarding?.active && onboarding.state && (onboarding.state.reopened || archiveUnderWay) && !pendingCatalogImport) {
    if (firstRun.loading) return dashboardSuspenseFallback
    return <SetupSteps view={onboarding} firstRun={firstRun} />
  }

  if (showSetup) {
    if (firstRun.loading) {
      return dashboardSuspenseFallback
    }
    return <FirstRunSetupScreen setup={firstRun} forceCatalogImport={pendingCatalogImport} />
  }

  return <DashboardInsightsView />
}

function DashboardInsightsView() {
  const catalogKind = useCatalogKind()
  const { insights, errInsights } = useQuery(keys.dashboard(), () => fetchDashboardBundle())
  const loadingInsights = false
  const a11yErrors = errInsights ? `Insights: ${errInsights}` : ''

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-section text-text mb-2">{INSIGHTS_PAGE_TITLE}</h1>
          <p className="text-text-secondary">{INSIGHTS_PAGE_SUBTITLE}</p>
        </div>
        <ReopenSetupButton at="capabilities" />
      </div>

      <ArchiveRestOffer />

      <NewShootOffer />

      <InsightsKpiRow
        summary={insights}
        loading={loadingInsights}
        error={errInsights}
        catalogKind={catalogKind}
      />

      {a11yErrors ? (
        <p className="sr-only" role="status" aria-live="polite">
          {a11yErrors}
        </p>
      ) : null}

      <HomeRediscoverCards />

      <section className="space-y-3" aria-labelledby="insights-next-actions-heading">
        <h2 id="insights-next-actions-heading" className="text-card-title text-text">
          {INSIGHTS_SECTION_NEXT_ACTIONS}
        </h2>
        <InsightsActionCards summary={insights} />
      </section>

      <section className="space-y-3" aria-labelledby="insights-coverage-heading">
        <h2 id="insights-coverage-heading" className="text-card-title text-text">
          {INSIGHTS_SECTION_PERSPECTIVE_COVERAGE}
        </h2>
        <PerspectiveCoverageList
          rows={insights?.perspective_coverage ?? []}
          catalogImages={insights?.catalog_images ?? 0}
        />
      </section>

      <section className="space-y-3" aria-labelledby="insights-explore-heading">
        <h2 id="insights-explore-heading" className="text-card-title text-text">
          {INSIGHTS_SECTION_EXPLORE}
        </h2>
        <InsightsQuickNav />
      </section>

      <footer className="border-t border-border pt-6 text-xs text-text-tertiary">
        <p>
          {forCatalogKind(
            catalogKind,
            INSIGHTS_FOOTER_TIMEZONE,
            INSIGHTS_FOOTER_TIMEZONE_FOLDER,
          )}
        </p>
      </footer>
    </div>
  )
}

export function DashboardPage() {
  return (
    <ErrorBoundary
      fallback={({ error, reset }) => (
        <ErrorState error={error} reset={reset} title="Could not load dashboard" />
      )}
    >
      <Suspense fallback={dashboardSuspenseFallback}>
        <DashboardPageInner />
      </Suspense>
    </ErrorBoundary>
  )
}
