import { Navigate, useLocation } from 'react-router-dom'
import { AI_HELPERS_ROUTE, PHOTOS_ROUTE, REDISCOVER_ROUTE, REVIEW_AND_START_ROUTE } from '../constants/strings'
import { ProcessingPage } from '../pages/ProcessingPage'
import { photosSearchForImagesLink } from './photosLink'

export function ImagesRedirect() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: PHOTOS_ROUTE, search: photosSearchForImagesLink(search) }} replace />
}

/** Identity became Rediscover. */
export function IdentityRedirect() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: REDISCOVER_ROUTE, search }} replace />
}

/**
 * Processing, minus three old tabs: Culling listed the photos Fixer set aside, which are Photos
 * with the Set aside filter; Analyze is Review and start now; Providers is AI helpers, which
 * keeps the rest of the link (a return to Review and start, the section it pointed at).
 */
export function ProcessingRoute() {
  const { search, hash } = useLocation()
  const sp = new URLSearchParams(search)
  const tab = sp.get('tab')
  if (tab === 'providers') {
    sp.delete('tab')
    const rest = sp.toString()
    return <Navigate to={{ pathname: AI_HELPERS_ROUTE, search: rest ? `?${rest}` : '', hash }} replace />
  }
  if (tab === 'cull') {
    return <Navigate to={{ pathname: PHOTOS_ROUTE, search: '?decision=set_aside' }} replace />
  }
  if (tab === 'analyze') return <Navigate to={REVIEW_AND_START_ROUTE} replace />
  return <ProcessingPage />
}
