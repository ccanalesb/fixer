import { Navigate, useLocation } from 'react-router-dom'
import { PHOTOS_ROUTE, REDISCOVER_ROUTE } from '../constants/strings'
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

/** Processing → Culling listed the photos Fixer set aside: they are Photos with the Set aside filter. */
export function ProcessingRoute() {
  const { search } = useLocation()
  if (new URLSearchParams(search).get('tab') === 'cull') {
    return <Navigate to={{ pathname: PHOTOS_ROUTE, search: '?decision=set_aside' }} replace />
  }
  return <ProcessingPage />
}
