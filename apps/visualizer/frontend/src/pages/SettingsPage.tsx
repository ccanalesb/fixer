import { Suspense, useCallback, useEffect, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AboutSection } from '../components/processing/AboutSection'
import { AppPortSettingRow } from '../components/processing/AppPortSettingRow'
import { CatalogCacheTab } from '../components/processing/CatalogCacheTab'
import { CatalogSettingRow } from '../components/processing/CatalogSettingRow'
import { CullingModelsSection } from '../components/processing/CullingModelsSection'
import { DeleteAllDataSection } from '../components/processing/DeleteAllDataSection'
import { JobsHealthBanner } from '../components/processing/JobsHealthBanner'
import { LightroomWritebackSection } from '../components/processing/LightroomWritebackSection'
import { ProvidersTab } from '../components/processing/ProvidersTab'
import { StackDetectionSettingRow } from '../components/processing/StackDetectionSettingRow'
import { ReviewAndStartReturnNotice } from '../components/review-and-start/ReviewAndStartReturnNotice'
import { ErrorBoundary, ErrorState, catalogCacheChanged, providersChanged } from '../data'
import {
  ACTIVITY_ROUTE,
  AI_PROVIDERS_SECTION_ID,
  CATALOG_CACHE_SECTION_ID,
  LIGHTROOM_MARKS_LEAD,
  LIGHTROOM_MARKS_SECTION,
  SETTINGS_AI_PROVIDERS,
  SETTINGS_CATALOG_CACHE,
  SETTINGS_GENERAL,
  SETTINGS_GENERAL_LEAD,
  SETTINGS_LEAD,
  SETTINGS_TITLE,
} from '../constants/strings'

const loading = (
  <div className="rounded-card border border-border bg-surface p-8 text-center text-sm text-text-secondary">Loading…</div>
)

function Section({ id, title, lead, children }: { id: string; title: string; lead?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="space-y-3 scroll-mt-24">
      <div>
        <h2 id={`${id}-title`} className="text-card-title text-text">
          {title}
        </h2>
        {lead ? <p className="mt-1 text-sm text-text-secondary">{lead}</p> : null}
      </div>
      {children}
    </section>
  )
}

function Loaded({ children, onReset }: { children: ReactNode; onReset: () => void }) {
  return (
    <ErrorBoundary
      fallback={({ error, reset }) => (
        <ErrorState
          error={error}
          reset={() => {
            onReset()
            reset()
          }}
        />
      )}
    >
      <Suspense fallback={loading}>{children}</Suspense>
    </ErrorBoundary>
  )
}

/** Settings: Lightroom marks, the archive and the app, AI providers and the catalog cache. */
export function SettingsPage() {
  const navigate = useNavigate()
  const { hash } = useLocation()
  const openActivity = useCallback(() => navigate(ACTIVITY_ROUTE), [navigate])

  useEffect(() => {
    const id = hash.slice(1)
    if (id === CATALOG_CACHE_SECTION_ID || id === AI_PROVIDERS_SECTION_ID) {
      document.getElementById(id)?.scrollIntoView({ block: 'start' })
    }
  }, [hash])

  return (
    <div className="max-w-5xl">
      <h1 className="text-section text-text mb-2">{SETTINGS_TITLE}</h1>
      <p className="mb-6 text-text-secondary">{SETTINGS_LEAD}</p>
      <ReviewAndStartReturnNotice />
      <JobsHealthBanner />
      <div className="space-y-10">
        <Section id="lightroom-marks" title={LIGHTROOM_MARKS_SECTION} lead={LIGHTROOM_MARKS_LEAD}>
          <LightroomWritebackSection />
        </Section>
        <Section id="general" title={SETTINGS_GENERAL} lead={SETTINGS_GENERAL_LEAD}>
          <div className="divide-y divide-border rounded-base border border-border bg-bg">
            <AppPortSettingRow />
            <CatalogSettingRow />
            <StackDetectionSettingRow />
          </div>
          <CullingModelsSection />
        </Section>
        <Section id={AI_PROVIDERS_SECTION_ID} title={SETTINGS_AI_PROVIDERS}>
          <Loaded onReset={providersChanged}>
            <ProvidersTab />
          </Loaded>
        </Section>
        <Section id={CATALOG_CACHE_SECTION_ID} title={SETTINGS_CATALOG_CACHE}>
          <Loaded onReset={catalogCacheChanged}>
            <CatalogCacheTab onOpenActivity={openActivity} />
          </Loaded>
        </Section>
        <AboutSection />
        <DeleteAllDataSection />
      </div>
    </div>
  )
}
