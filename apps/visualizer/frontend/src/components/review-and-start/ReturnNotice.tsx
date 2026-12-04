import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Button } from '../ui/Button'
import {
  REVIEW_AND_START_RETURN_PARAM,
  REVIEW_AND_START_RETURN_VALUE,
  REVIEW_AND_START_ROUTE,
  RS_RETURN_BACK,
  RS_RETURN_NOTICE,
} from '../../constants/strings'

/** A page opened from Review and start says the request is kept and leads back to it. */
export function ReviewAndStartReturnNotice() {
  const location = useLocation()
  // Read once: a page may rewrite its query string after opening.
  const [shown, setShown] = useState(
    () => new URLSearchParams(location.search).get(REVIEW_AND_START_RETURN_PARAM) === REVIEW_AND_START_RETURN_VALUE,
  )
  if (!shown) return null
  return (
    <div
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-accent/25 bg-accent-light p-4"
      role="status"
    >
      <p className="text-sm text-text">{RS_RETURN_NOTICE}</p>
      <div className="flex gap-2">
        <Link to={REVIEW_AND_START_ROUTE} className="text-sm font-semibold text-accent underline">
          {RS_RETURN_BACK}
        </Link>
        <Button variant="ghost" size="sm" type="button" onClick={() => setShown(false)}>
          Dismiss
        </Button>
      </div>
    </div>
  )
}
