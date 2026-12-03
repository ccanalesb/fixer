import { Suspense, useCallback } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Tabs, Tab } from '../components/ui/Tabs';
import { AnalyzeTab } from '../components/processing/AnalyzeTab';
import { CatalogCacheTab } from '../components/processing/CatalogCacheTab';
import { JobsHealthBanner } from '../components/processing/JobsHealthBanner';
import { ProvidersTab } from '../components/processing/ProvidersTab';
import { SettingsTab } from '../components/processing/SettingsTab';
import { PerspectivesTab } from '../components/processing/PerspectivesTab';
import { CullReviewTab } from '../components/cull/CullReviewTab';
import { usePageTab } from '../hooks/usePageTab';
import { ErrorBoundary, ErrorState, cullingChanged, catalogCacheChanged, perspectivesChanged, providersChanged } from '../data';
import { AnalyzeOptionsProvider } from '../stores/analyzeOptionsContext';
import { PROCESSING_TAB_IDS, usePageUiStore } from '../stores/pageUiStore';
import {
  TAB_ANALYZE,
  TAB_CULL,
  TAB_PERSPECTIVES,
  TAB_CATALOG_CACHE,
  TAB_PROVIDERS,
  TAB_SETTINGS,
  NAV_PROCESSING,
  ACTIVITY_ROUTE,
} from '../constants/strings';

const tabSuspenseFallback = (
  <div className="rounded-card border border-border bg-surface p-8 text-center text-sm text-text-secondary">
    Loading…
  </div>
);

/** The job list moved to Activity; an old link to it lands there. */
export function ProcessingPage() {
  const location = useLocation();
  if (new URLSearchParams(location.search).get('tab') === 'jobs') {
    return <Navigate to={ACTIVITY_ROUTE} replace />;
  }
  return <ProcessingTabs />;
}

function ProcessingTabs() {
  const navigate = useNavigate();
  const processingTab = usePageUiStore((s) => s.processingTab);
  const setProcessingTab = usePageUiStore((s) => s.setProcessingTab);
  const { activeTab, handleTabChange } = usePageTab({
    pagePath: '/processing',
    tabIds: PROCESSING_TAB_IDS,
    defaultTab: 'analyze',
    storedTab: processingTab,
    setStoredTab: setProcessingTab,
  });

  const openActivity = useCallback(() => {
    navigate(ACTIVITY_ROUTE);
  }, [navigate]);

  const tabs: Tab[] = [
    {
      id: 'analyze',
      label: TAB_ANALYZE,
      content: (
        <ErrorBoundary
          fallback={({ error, reset }) => (
            <ErrorState error={error} reset={reset} title="Could not load analyze tab" />
          )}
        >
          <Suspense fallback={tabSuspenseFallback}>
            <AnalyzeOptionsProvider>
              <AnalyzeTab />
            </AnalyzeOptionsProvider>
          </Suspense>
        </ErrorBoundary>
      ),
    },
    {
      id: 'cull',
      label: TAB_CULL,
      content: (
        <ErrorBoundary
          fallback={({ error, reset }) => (
            <ErrorState
              error={error}
              reset={() => {
                cullingChanged();
                reset();
              }}
            />
          )}
        >
          <Suspense fallback={tabSuspenseFallback}>
            <CullReviewTab />
          </Suspense>
        </ErrorBoundary>
      ),
    },
    {
      id: 'perspectives',
      label: TAB_PERSPECTIVES,
      content: (
        <ErrorBoundary
          fallback={({ error, reset }) => (
            <ErrorState
              error={error}
              reset={() => {
                perspectivesChanged();
                reset();
              }}
            />
          )}
        >
          <Suspense fallback={tabSuspenseFallback}>
            <PerspectivesTab />
          </Suspense>
        </ErrorBoundary>
      ),
    },
    {
      id: 'cache',
      label: TAB_CATALOG_CACHE,
      content: (
        <ErrorBoundary
          fallback={({ error, reset }) => (
            <ErrorState
              error={error}
              reset={() => {
                catalogCacheChanged();
                reset();
              }}
            />
          )}
        >
          <Suspense fallback={tabSuspenseFallback}>
            <CatalogCacheTab onOpenActivity={openActivity} />
          </Suspense>
        </ErrorBoundary>
      ),
    },
    {
      id: 'providers',
      label: TAB_PROVIDERS,
      content: (
        <ErrorBoundary
          fallback={({ error, reset }) => (
            <ErrorState
              error={error}
              reset={() => {
                providersChanged();
                reset();
              }}
            />
          )}
        >
          <Suspense fallback={tabSuspenseFallback}>
            <ProvidersTab />
          </Suspense>
        </ErrorBoundary>
      ),
    },
    { id: 'settings', label: TAB_SETTINGS, content: <SettingsTab /> },
  ];

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-section text-text mb-2">{NAV_PROCESSING}</h1>
        <p className="text-text-secondary">
          Descriptions, scoring, culling, catalog cache management and AI providers
        </p>
      </div>

      <JobsHealthBanner />

      <Tabs tabs={tabs} activeTab={activeTab} onTabChange={handleTabChange} />
    </div>
  );
}
