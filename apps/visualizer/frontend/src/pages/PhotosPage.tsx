import { Suspense } from 'react';
import { Link } from 'react-router-dom';
import { CatalogTab } from '../components/images/CatalogTab';
import { SkeletonGrid } from '../components/ui/page-states';
import { LibraryEmptyPrompt } from '../components/setup/LibraryEmptyPrompt';
import { ErrorBoundary, ErrorState, retryCatalogImagesTab } from '../data';
import { useFirstRunSetup } from '../hooks/useFirstRunSetup';
import {
  FIRST_RUN_PHOTOS_EMPTY_HINT,
  FIRST_RUN_IMPORT_STILL_RUNNING,
  FIRST_RUN_READING_CATALOG,
  FIRST_RUN_SEE_PROGRESS,
  FIRST_RUN_SETUP_ROUTE,
  PHOTOS_TITLE,
} from '../constants/strings';

const gridSuspenseFallback = <SkeletonGrid count={12} />;

/** Every photo, with its decision: Kept, Set aside or Not checked yet. */
function PhotosPageBody() {
  const firstRun = useFirstRunSetup();

  const subtitle =
    firstRun.catalogPhotoCount > 0
      ? `${firstRun.catalogPhotoCount.toLocaleString('en-US')} photos`
      : 'Browse your photos.';

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-section text-text mb-2">{PHOTOS_TITLE}</h1>
        <p className="text-text-secondary">{subtitle}</p>
      </div>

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
                  retryCatalogImagesTab();
                  reset();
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
    </div>
  );
}

export function PhotosPage() {
  return (
    <Suspense fallback={gridSuspenseFallback}>
      <PhotosPageBody />
    </Suspense>
  );
}
