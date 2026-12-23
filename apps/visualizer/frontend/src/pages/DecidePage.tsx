import { ModulePhotoPage } from './ModulePhotoPage'
import { NAV_DECIDE, DECIDE_PAGE_LEAD } from '../constants/strings'

/** Decide: the shipped System One culling (culling profile + Score forecast → filtered/passed/pending). */
export function DecidePage() {
  return <ModulePhotoPage title={NAV_DECIDE} lead={DECIDE_PAGE_LEAD} />
}
