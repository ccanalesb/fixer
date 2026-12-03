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

/** On a page Review and start sent the photographer to: their choices are kept, and the way back. */
export function ReviewAndStartReturnNotice() {
  const location = useLocation()
  // Read once: the page may rewrite its query string afterwards.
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
