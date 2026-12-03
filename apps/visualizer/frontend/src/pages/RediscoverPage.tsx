import { Suspense } from 'react'
import { AdvisorPanel } from '../components/identity/AdvisorPanel'
import { MirrorPanel } from '../components/identity/MirrorPanel'
import { LibraryEmptyPrompt } from '../components/setup/LibraryEmptyPrompt'
import { SkeletonGrid } from '../components/ui/page-states'
import {
  FIRST_RUN_REDISCOVER_EMPTY_HINT,
  REDISCOVER_PAGE_SUBTITLE,
  REDISCOVER_PAGE_TITLE,
} from '../constants/strings'
import { ErrorBoundary, ErrorState, retryIdentityAdvisor, retryIdentityMirror } from '../data'
import { useFirstRunSetup } from '../hooks/useFirstRunSetup'

/** Worth showing, then Your style; every list opens in Photos. */
function RediscoverPageBody() {
  const firstRun = useFirstRunSetup()

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-section text-text mb-2">{REDISCOVER_PAGE_TITLE}</h1>
        <p className="text-text-secondary">{REDISCOVER_PAGE_SUBTITLE}</p>
      </div>

      {firstRun.showIdentityEmpty ? (
        <LibraryEmptyPrompt hint={FIRST_RUN_REDISCOVER_EMPTY_HINT} />
      ) : (
        <>
          <ErrorBoundary
            fallback={({ error, reset }) => (
              <ErrorState
                error={error}
                reset={() => {
                  retryIdentityAdvisor()
                  reset()
                }}
              />
            )}
          >
            <Suspense fallback={<SkeletonGrid count={6} />}>
              <AdvisorPanel />
            </Suspense>
          </ErrorBoundary>

          <ErrorBoundary
            fallback={({ error, reset }) => (
              <ErrorState
                error={error}
                reset={() => {
                  retryIdentityMirror()
                  reset()
                }}
              />
            )}
          >
            <Suspense fallback={<SkeletonGrid count={6} />}>
              <MirrorPanel />
            </Suspense>
          </ErrorBoundary>
        </>
      )}
    </div>
  )
}

export function RediscoverPage() {
  return (
    <Suspense fallback={<SkeletonGrid count={6} />}>
      <RediscoverPageBody />
    </Suspense>
  )
}
