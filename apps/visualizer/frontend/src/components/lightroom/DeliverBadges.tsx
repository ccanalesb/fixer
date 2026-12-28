import { Badge } from '../ui/badges'
import type { CatalogImage } from '../../services/api'
import { CATALOG_CHIP_REJECTED } from '../../constants/strings'

/**
 * The Deliver gallery's per-photo tags (ADR-0024): what write-back will do with each photo —
 * `reject` for the set-aside, `N★` for the stars it would write, nothing for a photo that
 * gets neither. The prototype draws exactly these two tags.
 */
export function deliverBadges(image: CatalogImage) {
  const badges = []
  if (image.decision === 'set_aside') badges.push(<Badge key="reject" variant="error">{CATALOG_CHIP_REJECTED}</Badge>)
  if (typeof image.rating === 'number' && image.rating > 0) {
    badges.push(<Badge key="stars" variant="success">{image.rating}★</Badge>)
  }
  return badges.length > 0 ? <>{badges}</> : null
}
