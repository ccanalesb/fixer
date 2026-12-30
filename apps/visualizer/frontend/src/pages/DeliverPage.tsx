import { Suspense } from 'react'
import { ModuleShell } from '../components/catalog/ModuleShell'
import { CatalogTab } from '../components/images/CatalogTab'
import { deliverBadges } from '../components/lightroom/DeliverBadges'
import { DeliverPanel } from '../components/lightroom/DeliverPanel'
import { SkeletonGrid } from '../components/ui/page-states'
import { FILTER_PERSIST_KEYS } from '../stores/pageUiStore'
import { NAV_DELIVER, DELIVER_PAGE_LEAD } from '../constants/strings'

const gridSuspenseFallback = <SkeletonGrid count={12} />

/**
 * Deliver: write stars/reject to Lightroom Classic, over the catalog grid. The gallery shows the
 * write-back outcome per photo (reject / N★); the side panel is the write-back switches and action.
 */
export function DeliverPage() {
  return (
    <ModuleShell>
      <div className="mb-5">
        <h1 className="text-section text-text mb-2">{NAV_DELIVER}</h1>
        <p className="text-text-secondary">{DELIVER_PAGE_LEAD}</p>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="order-2 min-w-0 flex-1 lg:order-1">
          <Suspense fallback={gridSuspenseFallback}>
            <CatalogTab
              overlayRenderer={(img) => deliverBadges(img)}
              filterKeys={['decision', 'minRating']}
              persistKey={FILTER_PERSIST_KEYS.deliver}
            />
          </Suspense>
        </div>
        <DeliverPanel />
      </div>
    </ModuleShell>
  )
}
