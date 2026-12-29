import { Suspense } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CatalogTab, type CatalogSelection } from '../components/images/CatalogTab'
import type { CatalogImage } from '../services/api'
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
 * An optional `aside` renders beside the grid — the module's own controls panel.
 */
export function ModulePhotoPage({
  title,
  lead,
  aside,
  overlayRenderer,
  filterKeys,
  persistKey,
  onSelectionChange,
  hideDecisionBar,
}: {
  title: string
  lead: string
  aside?: ReactNode
  overlayRenderer?: (image: CatalogImage) => ReactNode
  filterKeys?: readonly string[]
  persistKey?: string
  onSelectionChange?: (selection: CatalogSelection) => void
  hideDecisionBar?: boolean
}) {
  const firstRun = useFirstRunSetup()

  return (
    <ModuleShell>
      <div className="mb-6">
        <h1 className="text-section text-text mb-2">{title}</h1>
        <p className="text-text-secondary">{lead}</p>
      </div>

      {firstRun.showImagesReadingCatalog ? (
        <p className="py-12 text-center text-text-secondary">{FIRST_RUN_READING_CATALOG}</p>
      ) : firstRun.showImagesEmpty ? (
        <LibraryEmptyPrompt hint={FIRST_RUN_PHOTOS_EMPTY_HINT} />
      ) : (
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1 lg:order-1">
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
                <CatalogTab
                  overlayRenderer={overlayRenderer}
                  filterKeys={filterKeys}
                  persistKey={persistKey}
                  onSelectionChange={onSelectionChange}
                  hideDecisionBar={hideDecisionBar}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
          {aside}
        </div>
      )}
    </ModuleShell>
  )
}
