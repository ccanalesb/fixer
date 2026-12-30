import { ModulePhotoPage } from './ModulePhotoPage'
import { DecidePanel } from '../components/cull/DecidePanel'
import { FILTER_PERSIST_KEYS } from '../stores/pageUiStore'
import { NAV_DECIDE, DECIDE_PAGE_LEAD } from '../constants/strings'

/** Decide: the shipped System One layer (Decide profile and Score forecast), with its controls in the side panel (ADR-0024). */
export function DecidePage() {
  return (
    <ModulePhotoPage
      title={NAV_DECIDE}
      lead={DECIDE_PAGE_LEAD}
      aside={<DecidePanel />}
      filterKeys={['decision', 'why', 'keptByYou']}
      persistKey={FILTER_PERSIST_KEYS.decide}
    />
  )
}
