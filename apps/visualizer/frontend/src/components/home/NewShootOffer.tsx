import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { Badge } from '../ui/badges'
import {
  NEW_SHOOT_BADGE,
  NEW_SHOOT_FOUND,
  NEW_SHOOT_OFFER,
  NEW_SHOOT_OPENING,
  NEW_SHOOT_SAME_CHOICES,
  REVIEW_AND_START_OPEN,
  REVIEW_AND_START_ROUTE,
} from '../../constants/strings'
import { keys, useQuery } from '../../data'
import { useCatalogKind } from '../../hooks/useCatalogKind'
import { ReviewAndStartAPI, type NewShoot } from '../../services/api'

/** The offer is optional on Home: a failed read shows nothing rather than an error. */
const readNewShoot = (): Promise<{ shoot: NewShoot | null }> =>
  ReviewAndStartAPI.newShoot().catch(() => ({ shoot: null }))

/**
 * Photos found on sync since the last run, offered as a shoot to review. Accepting keeps a
 * Review and start draft with the last run's choices and these photos, then opens it.
 */
export function NewShootOffer() {
  const { shoot } = useQuery(keys.newShoot(), readNewShoot, { initialValue: { shoot: null } })
  const catalogKind = useCatalogKind()
  const navigate = useNavigate()
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!shoot) return null

  const review = async () => {
    setOpening(true)
    setError(null)
    try {
      await ReviewAndStartAPI.draftNewShoot()
      navigate(REVIEW_AND_START_ROUTE)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setOpening(false)
    }
  }

  return (
    <section aria-labelledby="new-shoot-heading">
      <Card padding="md">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="new-shoot-heading" className="text-card-title text-text">
              {NEW_SHOOT_OFFER(shoot.count, shoot.when)}
            </h2>
            <p className="text-sm text-text-secondary">
              {NEW_SHOOT_FOUND(catalogKind === 'folder' ? 'folder' : 'catalog', shoot.folder_name)}
            </p>
          </div>
          <Badge variant="accent">{NEW_SHOOT_BADGE}</Badge>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="primary" size="sm" onClick={() => void review()} disabled={opening}>
            {opening ? NEW_SHOOT_OPENING : REVIEW_AND_START_OPEN}
          </Button>
          <span className="text-xs text-text-tertiary">{NEW_SHOOT_SAME_CHOICES}</span>
        </div>
        {error ? (
          <p className="mt-2 text-sm text-error" role="alert">
            {error}
          </p>
        ) : null}
      </Card>
    </section>
  )
}
