import { Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ModuleShell } from '../components/catalog/ModuleShell'
import { TabNav } from '../components/ui/Tabs'
import { CriteriaPage } from './CriteriaPage'
import { ModulePhotoGrid } from './ModulePhotoPage'
import {
  DECIDE_CRITERIA_TAB,
  DECIDE_PAGE_LEAD,
  DECIDE_TAB_CRITERIA,
  DECIDE_TAB_PHOTOS,
  NAV_DECIDE,
} from '../constants/strings'

/**
 * Decide: the shipped System One culling (culling profile + Score forecast → filtered/passed/
 * pending) over the catalog grid, with Criteria as its tools panel (ADR-0024). Photos and Criteria
 * are two views of the same module; the shipped Criteria page is embedded unchanged.
 */
export function DecidePage() {
  const [params, setParams] = useSearchParams()
  const onCriteria = params.get('tab') === DECIDE_CRITERIA_TAB

  const tabs = [
    { id: 'photos', label: DECIDE_TAB_PHOTOS },
    { id: DECIDE_CRITERIA_TAB, label: DECIDE_TAB_CRITERIA },
  ]

  const onTabChange = (id: string) => {
    const next = new URLSearchParams(params)
    if (id === DECIDE_CRITERIA_TAB) next.set('tab', DECIDE_CRITERIA_TAB)
    else next.delete('tab')
    setParams(next, { replace: true })
  }

  return (
    <ModuleShell>
      <div className="mb-6">
        <h1 className="text-section text-text mb-2">{NAV_DECIDE}</h1>
        <p className="text-text-secondary">{DECIDE_PAGE_LEAD}</p>
      </div>

      <TabNav tabs={tabs} activeTab={onCriteria ? DECIDE_CRITERIA_TAB : 'photos'} onTabChange={onTabChange} />

      <div className="mt-6">
        {onCriteria ? (
          <Suspense fallback={<p className="text-sm text-text-secondary p-6">{DECIDE_TAB_CRITERIA}…</p>}>
            <CriteriaPage embedded />
          </Suspense>
        ) : (
          <ModulePhotoGrid />
        )}
      </div>
    </ModuleShell>
  )
}
