import { Navigate, useLocation } from 'react-router-dom'
import {
  ACTIVITY_ROUTE,
  AI_HELPERS_ROUTE,
  CATALOG_CACHE_SECTION_ID,
  DECIDE_CRITERIA_TAB,
  DECIDE_ROUTE,
  REDISCOVER_ROUTE,
  REVIEW_AND_START_ROUTE,
  SETTINGS_ROUTE,
} from '../constants/strings'
import { photosSearchForImagesLink } from './photosLink'

/** Photos became Decide (ADR-0024); keep the search so filters and lists carry over. */
export function PhotosRedirect() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: DECIDE_ROUTE, search }} replace />
}

export function ImagesRedirect() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: DECIDE_ROUTE, search: photosSearchForImagesLink(search) }} replace />
}

/** Identity became Rediscover. */
export function IdentityRedirect() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: REDISCOVER_ROUTE, search }} replace />
}

/** Criteria became the Decide module's tools panel (ADR-0024); any section or history is kept. */
export function CriteriaRedirect() {
  const { search, hash } = useLocation()
  const params = new URLSearchParams(search)
  params.set('tab', DECIDE_CRITERIA_TAB)
  const q = params.toString()
  return <Navigate to={{ pathname: DECIDE_ROUTE, search: q ? `?${q}` : '', hash }} replace />
}

/**
 * Processing is gone: its criteria live in Decide's Criteria tools panel, providers and culling
 * models on AI helpers, the rest in Settings. Culling listed the photos Fixer set aside, which are
 * Photos with the Set aside filter; Analyze is Review and start; the job list is Activity. The rest
 * of the link (a return to Review and start, the section it pointed at) is kept.
 */
export function ProcessingRoute() {
  const { search, hash } = useLocation()
  const params = new URLSearchParams(search)
  const tab = params.get('tab')
  if (tab === 'cull') {
    return <Navigate to={{ pathname: DECIDE_ROUTE, search: '?decision=set_aside' }} replace />
  }
  if (tab === 'analyze') return <Navigate to={REVIEW_AND_START_ROUTE} replace />
  if (tab === 'jobs') return <Navigate to={ACTIVITY_ROUTE} replace />
  params.delete('tab')
  const rest = params.toString() ? `?${params.toString()}` : ''
  if (tab === 'providers' || (tab === 'settings' && hash.startsWith('#stage-'))) {
    return <Navigate to={{ pathname: AI_HELPERS_ROUTE, search: rest, hash }} replace />
  }
  if (tab === 'settings') return <Navigate to={{ pathname: SETTINGS_ROUTE, search: rest, hash }} replace />
  if (tab === 'cache') {
    return <Navigate to={{ pathname: SETTINGS_ROUTE, search: rest, hash: hash || `#${CATALOG_CACHE_SECTION_ID}` }} replace />
  }
  // Criteria is now the Decide module's tools panel.
  params.set('tab', DECIDE_CRITERIA_TAB)
  const criteriaSearch = params.toString()
  return <Navigate to={{ pathname: DECIDE_ROUTE, search: criteriaSearch ? `?${criteriaSearch}` : '', hash }} replace />
}
