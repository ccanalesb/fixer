import { Suspense, useCallback, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Tabs, Tab } from '../components/ui/Tabs';
import { CatalogCacheTab } from '../components/processing/CatalogCacheTab';
import { JobsHealthBanner } from '../components/processing/JobsHealthBanner';
import { ProvidersTab } from '../components/processing/ProvidersTab';
import { SettingsTab } from '../components/processing/SettingsTab';
import { PerspectivesTab } from '../components/processing/PerspectivesTab';
import { Button } from '../components/ui/Button';
import { usePageTab } from '../hooks/usePageTab';
import { ErrorBoundary, ErrorState, catalogCacheChanged, perspectivesChanged, providersChanged } from '../data';
import { PROCESSING_TAB_IDS, usePageUiStore } from '../stores/pageUiStore';
import {
  REVIEW_AND_START_OPEN,
  REVIEW_AND_START_RETURN_PARAM,
  REVIEW_AND_START_RETURN_VALUE,
  REVIEW_AND_START_ROUTE,
  RS_RETURN_BACK,
  RS_RETURN_NOTICE,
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
  const location = useLocation();
  // Read once: the tab sync below rewrites the query string to the tab alone.
  const [fromReviewAndStart, setFromReviewAndStart] = useState(
    () => new URLSearchParams(location.search).get(REVIEW_AND_START_RETURN_PARAM) === REVIEW_AND_START_RETURN_VALUE,
  );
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
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-section text-text mb-2">{NAV_PROCESSING}</h1>
          <p className="text-text-secondary">
            Perspectives, catalog cache management and AI providers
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

      {fromReviewAndStart ? (
        <div
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-accent/25 bg-accent-light p-4"
          role="status"
        >
          <p className="text-sm text-text">{RS_RETURN_NOTICE}</p>
          <div className="flex gap-2">
            <Link to={REVIEW_AND_START_ROUTE} className="text-sm font-semibold text-accent underline">
              {RS_RETURN_BACK}
            </Link>
            <Button variant="ghost" size="sm" type="button" onClick={() => setFromReviewAndStart(false)}>
              Dismiss
            </Button>
          </div>
        </div>
      ) : null}

      <JobsHealthBanner />

      <Tabs tabs={tabs} activeTab={activeTab} onTabChange={handleTabChange} />
    </div>
  );
}
