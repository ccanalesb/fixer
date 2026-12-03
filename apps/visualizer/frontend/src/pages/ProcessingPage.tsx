import { Suspense, useCallback } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Tabs, Tab } from '../components/ui/Tabs';
import { CatalogCacheTab } from '../components/processing/CatalogCacheTab';
import { JobsHealthBanner } from '../components/processing/JobsHealthBanner';
import { SettingsTab } from '../components/processing/SettingsTab';
import { PerspectivesTab } from '../components/processing/PerspectivesTab';
import { ReviewAndStartReturnNotice } from '../components/review-and-start/ReturnNotice';
import { usePageTab } from '../hooks/usePageTab';
import { ErrorBoundary, ErrorState, catalogCacheChanged, perspectivesChanged } from '../data';
import { PROCESSING_TAB_IDS, usePageUiStore } from '../stores/pageUiStore';
import {
  REVIEW_AND_START_OPEN,
  REVIEW_AND_START_ROUTE,
  TAB_PERSPECTIVES,
  TAB_CATALOG_CACHE,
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
    defaultTab: 'perspectives',
    storedTab: processingTab,
    setStoredTab: setProcessingTab,
  });

  const openActivity = useCallback(() => {
    navigate(ACTIVITY_ROUTE);
  }, [navigate]);

  const tabs: Tab[] = [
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
    { id: 'settings', label: TAB_SETTINGS, content: <SettingsTab /> },
  ];

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-section text-text mb-2">{NAV_PROCESSING}</h1>
          <p className="text-text-secondary">
            Perspectives, catalog cache management and settings
          </p>
        </div>
        <Link
          to={REVIEW_AND_START_ROUTE}
          className="rounded-base border-2 border-accent px-4 py-2 text-sm font-semibold text-white shadow-sm"
          style={{ backgroundColor: 'var(--color-accent)' }}
        >
          {REVIEW_AND_START_OPEN}
        </Link>
      </div>

      <ReviewAndStartReturnNotice />

      <JobsHealthBanner />

      <Tabs tabs={tabs} activeTab={activeTab} onTabChange={handleTabChange} />
    </div>
  );
}
