import { Suspense, useCallback, useState } from 'react'
import { ModuleShell } from '../components/catalog/ModuleShell'
import { QualityPanel } from '../components/cull/QualityPanel'
import { CatalogTab, type CatalogSelection } from '../components/images/CatalogTab'
import { cullQualityBadges } from '../components/cull/CullQualityBadges'
import { SkeletonGrid } from '../components/ui/page-states'
import { FILTER_PERSIST_KEYS } from '../stores/pageUiStore'
import { NAV_CULL, CULL_PAGE_LEAD } from '../constants/strings'

const gridSuspenseFallback = <SkeletonGrid count={12} />

/**
 * Cull: the local, offline quality pass (ADR-0024). The catalog grid stays visible at the centre, and
 * the run summary sits in a right-side panel — the module shell's constant-gallery shape. Running Cull
 * over the selected photos measures them, cuts them by the album's own sharpness median, scores them,
 * groups duplicates and assigns each photo its pick (Selected, Highlights, Maybe, Duplicates, Blurred,
 * Closed eyes, Unrated).
 */
export function CullPage() {
  const [selection, setSelection] = useState<CatalogSelection>({
    allMatching: false,
    keys: [],
    total: 0,
    catalogQuery: null,
  })
  const onSelectionChange = useCallback((next: CatalogSelection) => setSelection(next), [])

  return (
    <ModuleShell>
      <div className="mb-5">
        <h1 className="text-section text-text mb-2">{NAV_CULL}</h1>
        <p className="text-text-secondary">{CULL_PAGE_LEAD}</p>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="order-2 min-w-0 flex-1 lg:order-1">
          <Suspense fallback={gridSuspenseFallback}>
            <CatalogTab
              includeQuality
              sortByQuality
              filterKeys={['cullBucket']}
              persistKey={FILTER_PERSIST_KEYS.cull}
              overlayRenderer={(img) => cullQualityBadges(img)}
              onSelectionChange={onSelectionChange}
              hideDecisionBar
            />
          </Suspense>
        </div>
        <QualityPanel selection={selection} />
      </div>
    </ModuleShell>
  )
}
