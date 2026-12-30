import { ModulePhotoPage } from './ModulePhotoPage'
import { DescribePanel } from '../components/cull/DescribePanel'
import { FILTER_PERSIST_KEYS } from '../stores/pageUiStore'
import { NAV_DESCRIBE, DESCRIBE_PAGE_LEAD } from '../constants/strings'

/** Describe: description + AI score, with its heavy-model controls in the side panel (ADR-0024). */
export function DescribePage() {
  return (
    <ModulePhotoPage
      title={NAV_DESCRIBE}
      lead={DESCRIBE_PAGE_LEAD}
      aside={<DescribePanel />}
      filterKeys={['analyzed', 'descriptionSearch', 'scorePerspective', 'minCatalogScore', 'sortByScore']}
      persistKey={FILTER_PERSIST_KEYS.describe}
    />
  )
}
