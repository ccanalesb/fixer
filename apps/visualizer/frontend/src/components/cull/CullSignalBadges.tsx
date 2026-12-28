import { Badge } from '../ui/badges'
import type { CatalogImage } from '../../services/api'
import {
  CULL_SIGNAL_AESTHETICS,
  CULL_SIGNAL_BLURRED,
  CULL_SIGNAL_CLOSED_EYES,
  CULL_SIGNAL_FACE_TURNED,
  CULL_SIGNAL_RANK,
  CULL_SIGNAL_SOFT,
} from '../../constants/strings'

/**
 * The Cull gallery's per-photo signal tags: what matters to culling, not the generic decision.
 * A photo with no failure edge is unmarked — sharpness only flags `blurred`/`soft`, faces+pose only
 * `face turned`, eye state only `closed eyes`. Ranking annotates keepers; aesthetics annotates its score.
 */
export function cullSignalBadges(image: CatalogImage) {
  const s = image.signals
  if (!s) return null
  const badges = []
  if (s.rank !== null && s.rank !== undefined) badges.push(<Badge key="rank" variant="accent">{CULL_SIGNAL_RANK(s.rank)}</Badge>)
  if (s.sharpness.tier === 'blurred') badges.push(<Badge key="sharpness" variant="error">{CULL_SIGNAL_BLURRED}</Badge>)
  else if (s.sharpness.tier === 'soft') badges.push(<Badge key="sharpness" variant="warning">{CULL_SIGNAL_SOFT}</Badge>)
  if (s.eyeState.closed) badges.push(<Badge key="eyes" variant="error">{CULL_SIGNAL_CLOSED_EYES}</Badge>)
  if (s.facesPose.non_frontal) badges.push(<Badge key="faces" variant="warning">{CULL_SIGNAL_FACE_TURNED}</Badge>)
  if (s.aesthetics.score !== null && s.aesthetics.score !== undefined) {
    badges.push(<Badge key="aesthetics" variant="default">{CULL_SIGNAL_AESTHETICS(s.aesthetics.score)}</Badge>)
  }
  return badges.length > 0 ? <>{badges}</> : null
}
