import { Navigate, useLocation } from 'react-router-dom'
import { PHOTOS_ROUTE, REDISCOVER_ROUTE, REVIEW_AND_START_ROUTE } from '../constants/strings'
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
 * Processing, minus two old tabs: Culling listed the photos Fixer set aside, which are Photos
 * with the Set aside filter; Analyze is Review and start now.
 */
export function ProcessingRoute() {
  const { search } = useLocation()
  const tab = new URLSearchParams(search).get('tab')
  if (tab === 'cull') {
    return <Navigate to={{ pathname: PHOTOS_ROUTE, search: '?decision=set_aside' }} replace />
  }
  if (tab === 'analyze') return <Navigate to={REVIEW_AND_START_ROUTE} replace />
  return <ProcessingPage />
}
