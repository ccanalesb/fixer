import { Suspense } from 'react'
import { Link } from 'react-router-dom'
import { CatalogTab } from '../components/images/CatalogTab'
import { SkeletonGrid } from '../components/ui/page-states'
import { LibraryEmptyPrompt } from '../components/setup/LibraryEmptyPrompt'
import { ModuleShell } from '../components/catalog/ModuleShell'
import { ErrorBoundary, ErrorState, retryCatalogImagesTab } from '../data'
import { useFirstRunSetup } from '../hooks/useFirstRunSetup'
import {
  FIRST_RUN_PHOTOS_EMPTY_HINT,
  FIRST_RUN_IMPORT_STILL_RUNNING,
  FIRST_RUN_READING_CATALOG,
  FIRST_RUN_SEE_PROGRESS,
  FIRST_RUN_SETUP_ROUTE,
} from '../constants/strings'

const gridSuspenseFallback = <SkeletonGrid count={12} />

/**
 * A pipeline module whose surface is the photo grid (Decide, Describe): the constant
 * Library panel on the left and the catalog grid on the right, with the module's own
 * title and lead. The grid, its decision badges and its filters are the shipped logic.
 */
export function ModulePhotoPage({ title, lead }: { title: string; lead: string }) {
  return (
    <ModuleShell>
      <div className="mb-6">
        <h1 className="text-section text-text mb-2">{title}</h1>
        <p className="text-text-secondary">{lead}</p>
      </div>
      <ModulePhotoGrid />
    </ModuleShell>
  )
}

/**
 * The photo grid itself, without the module frame or title: first-run states over the
 * shipped catalog grid. Decide hosts this alongside its Criteria tools panel (ADR-0024).
 */
export function ModulePhotoGrid() {
  const firstRun = useFirstRunSetup()

  return (
    <>
      {firstRun.showImagesReadingCatalog ? (
        <p className="py-12 text-center text-text-secondary">{FIRST_RUN_READING_CATALOG}</p>
      ) : firstRun.showImagesEmpty ? (
        <LibraryEmptyPrompt hint={FIRST_RUN_PHOTOS_EMPTY_HINT} />
      ) : (
        <>
          {firstRun.showImagesImportBanner ? (
            <p className="mb-4 text-xs text-text-tertiary">
              {FIRST_RUN_IMPORT_STILL_RUNNING}{' '}
              <Link to={FIRST_RUN_SETUP_ROUTE} className="font-medium text-accent hover:underline">
                {FIRST_RUN_SEE_PROGRESS}
              </Link>
            </p>
          ) : null}
          <ErrorBoundary
            fallback={({ error, reset }) => (
              <ErrorState
                error={error}
                reset={() => {
                  retryCatalogImagesTab()
                  reset()
                }}
              />
            )}
          >
            <Suspense fallback={gridSuspenseFallback}>
              <CatalogTab />
            </Suspense>
          </ErrorBoundary>
        </>
      )}
    </>
  )
}
