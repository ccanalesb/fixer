import { ModulePhotoPage } from './ModulePhotoPage'
import { NAV_DESCRIBE, DESCRIBE_PAGE_LEAD } from '../constants/strings'

/** Describe: description + AI score, over the same catalog grid and its AI detail tab. */
export function DescribePage() {
  return <ModulePhotoPage title={NAV_DESCRIBE} lead={DESCRIBE_PAGE_LEAD} />
}
