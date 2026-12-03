import { Suspense, useCallback, useState, useTransition } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Tabs, Tab } from '../components/ui/Tabs';
import { CatalogCacheTab } from '../components/processing/CatalogCacheTab';
import { JobQueueTab } from '../components/processing/JobQueueTab';
import { JobsHealthBanner } from '../components/processing/JobsHealthBanner';
import { ProvidersTab } from '../components/processing/ProvidersTab';
import { SettingsTab } from '../components/processing/SettingsTab';
import { PerspectivesTab } from '../components/processing/PerspectivesTab';
import { CullReviewTab } from '../components/cull/CullReviewTab';
import { Button } from '../components/ui/Button';
import { useJobSocket } from '../hooks/useJobSocket';
import { usePageTab } from '../hooks/usePageTab';
import { JobsAPI } from '../services/api';
import { ErrorBoundary, ErrorState, cullingChanged, keys, catalogCacheChanged, perspectivesChanged, providersChanged, retryJobsList, useQuery } from '../data';
import { PROCESSING_TAB_IDS, usePageUiStore } from '../stores/pageUiStore';
import {
  REVIEW_AND_START_OPEN,
  REVIEW_AND_START_RETURN_PARAM,
  REVIEW_AND_START_RETURN_VALUE,
  REVIEW_AND_START_ROUTE,
  RS_RETURN_BACK,
  RS_RETURN_NOTICE,
  TAB_CULL,
  TAB_PERSPECTIVES,
  TAB_CATALOG_CACHE,
  TAB_JOB_QUEUE,
  TAB_PROVIDERS,
  TAB_SETTINGS,
  NAV_PROCESSING,
  PROCESSING_JOB_QUEUE_ROUTE,
} from '../constants/strings';

const PAGE_SIZE = 50;

const JOBS_RECOVERED_BANNER =
  'Some jobs were automatically resumed after the last server restart. Check the job queue for progress.';

const tabSuspenseFallback = (
  <div className="rounded-card border border-border bg-surface p-8 text-center text-sm text-text-secondary">
    Loading…
  </div>
);

function JobQueueTabWithData({
  connected,
  refreshJobList,
}: {
  connected: boolean;
  refreshJobList: () => void;
}) {
  const [jobsOffset, setJobsOffset] = useState(0);
  const [isPending, startTransition] = useTransition();
  const listResponse = useQuery(
    keys.jobs.list({ limit: PAGE_SIZE, offset: jobsOffset }),
    () => JobsAPI.list({ limit: PAGE_SIZE, offset: jobsOffset }),
  );

  const jobs = Array.isArray(listResponse?.data) ? listResponse.data : [];
  const jobsTotal = typeof listResponse?.total === 'number' ? listResponse.total : 0;

  return (
    <JobQueueTab
      jobs={jobs}
      connected={connected}
      onRefreshJobs={refreshJobList}
      onInvalidateJobList={refreshJobList}
      isPending={isPending}
      pagination={{
        offset: jobsOffset,
        limit: PAGE_SIZE,
        total: jobsTotal,
      }}
      onOffsetChange={(offset) => startTransition(() => setJobsOffset(offset))}
    />
  );
}

export function ProcessingPage() {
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
    defaultTab: 'cull',
    storedTab: processingTab,
    setStoredTab: setProcessingTab,
  });

  const [jobsRecoveredBanner, setJobsRecoveredBanner] = useState<string | null>(null);

  const { connected, jobListRevision, refreshJobList } = useJobSocket({
    onJobsRecovered: () => setJobsRecoveredBanner(JOBS_RECOVERED_BANNER),
  });
  // jobListRevision drives ProcessingPage re-renders so JobQueueTabWithData
  // re-renders after the jobs list cache is cleared.
  void jobListRevision;

  const openJobQueueTab = useCallback(() => {
    navigate(PROCESSING_JOB_QUEUE_ROUTE, { replace: true });
  }, [navigate]);

  const tabs: Tab[] = [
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
            <CatalogCacheTab onOpenJobQueue={openJobQueueTab} />
          </Suspense>
        </ErrorBoundary>
      ),
    },
    {
      id: 'jobs',
      label: TAB_JOB_QUEUE,
      content: (
        <ErrorBoundary
          fallback={({ error, reset }) => (
            <ErrorState
              error={error}
              reset={() => {
                retryJobsList();
                reset();
              }}
            />
          )}
        >
          <Suspense fallback={tabSuspenseFallback}>
            <JobQueueTabWithData
              connected={connected}
              refreshJobList={refreshJobList}
            />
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
            Descriptions, scoring, catalog cache management, and job monitoring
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

      {jobsRecoveredBanner ? (
        <div
          className="mb-4 flex items-start justify-between gap-4 rounded-card border border-border bg-surface p-4 shadow-card"
          role="status"
        >
          <p className="text-sm text-text">{jobsRecoveredBanner}</p>
          <Button
            variant="secondary"
            size="sm"
            type="button"
            onClick={() => setJobsRecoveredBanner(null)}
          >
            Dismiss
          </Button>
        </div>
      ) : null}

      <Tabs tabs={tabs} activeTab={activeTab} onTabChange={handleTabChange} />
    </div>
  );
}
