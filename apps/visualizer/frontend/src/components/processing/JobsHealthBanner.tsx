import { Suspense, useEffect, useState } from 'react';
import { ErrorBoundary, invalidateAll, keys, prefixOf, useQuery } from '../../data';
import { JobsAPI } from '../../services/api';
import { Link } from 'react-router-dom';
import {
  CATALOG_LIBRARY_UNAVAILABLE,
  CATALOG_LIBRARY_UNAVAILABLE_SETTINGS,
  CATALOG_LIBRARY_UNAVAILABLE_TITLE,
  PROCESSING_SETTINGS_ROUTE,
  TECHNICAL_DETAILS,
} from '../../constants/strings';

export interface JobsHealthBannerProps {
  /** Polling interval in ms. Defaults to 30s. Set to 0 to disable polling. */
  pollIntervalMs?: number;
}

function JobsHealthBannerBody({
  pollIntervalMs,
}: Required<Pick<JobsHealthBannerProps, 'pollIntervalMs'>>) {
  const [pollTick, setPollTick] = useState(0);

  useEffect(() => {
    if (pollIntervalMs <= 0) return;
    const timer = window.setInterval(() => {
      invalidateAll(prefixOf(keys.jobs.health(), 1));
      setPollTick((n) => n + 1);
    }, pollIntervalMs);
    return () => window.clearInterval(timer);
  }, [pollIntervalMs]);

  const health = useQuery(
    keys.jobs.health(pollTick),
    () => JobsAPI.health(),
  );

  if (!health || health.catalog_available) {
    return null;
  }

  const reason =
    health.library_db.reason ??
    CATALOG_LIBRARY_UNAVAILABLE;

  return (
    <div
      className="mb-4 rounded-card border border-error bg-error/10 p-4"
      role="alert"
      data-testid="jobs-health-banner-unavailable"
    >
      <p className="text-sm font-semibold text-text">{CATALOG_LIBRARY_UNAVAILABLE_TITLE}</p>
      <p className="mt-1 text-sm text-text-secondary">{reason}</p>
      <Link to={PROCESSING_SETTINGS_ROUTE} className="mt-2 inline-block text-sm font-medium text-accent hover:underline">
        {CATALOG_LIBRARY_UNAVAILABLE_SETTINGS}
      </Link>
      <details className="mt-2 text-xs text-text-tertiary">
        <summary className="cursor-pointer">{TECHNICAL_DETAILS}</summary>
        {health.library_db.path ? (
          <p className="mt-1 font-mono">
            library_db: {health.library_db.path} (source: {health.library_db.source})
          </p>
        ) : null}
        <p className="mt-1">Blocked job types: {health.jobs_requiring_catalog.join(', ')}</p>
      </details>
    </div>
  );
}

function JobsHealthErrorBanner({ error }: { error: Error }) {
  return (
    <div
      className="mb-4 rounded-card border border-error bg-error/10 p-4 text-sm text-text"
      role="alert"
      data-testid="jobs-health-banner-error"
    >
      <strong className="font-semibold">Could not reach job health endpoint.</strong>{' '}
      <span className="text-text-secondary">{error.message}</span>
    </div>
  );
}

/**
 * Surface backend catalog-availability problems on the Processing page.
 *
 * Polls ``/api/jobs/health`` and renders an error banner when the catalog library
 * is missing or misconfigured. This warns the user *before*
 * they enqueue a job that will either fail immediately or deadlock the queue.
 */
export function JobsHealthBanner({ pollIntervalMs = 30_000 }: JobsHealthBannerProps) {
  return (
    <ErrorBoundary
      resetKeys={[pollIntervalMs]}
      fallback={({ error }) => <JobsHealthErrorBanner error={error} />}
    >
      <Suspense fallback={null}>
        <JobsHealthBannerBody pollIntervalMs={pollIntervalMs} />
      </Suspense>
    </ErrorBoundary>
  );
}
