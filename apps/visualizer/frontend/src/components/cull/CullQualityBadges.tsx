import { Badge } from '../ui/badges'
import type { CatalogImage, QualityBucket } from '../../services/api'
import {
  CULL_BUCKET_BLURRED,
  CULL_BUCKET_CLOSED_EYES,
  CULL_BUCKET_DUPLICATE_RANK,
  CULL_BUCKET_DUPLICATES,
  CULL_BUCKET_HIGHLIGHTS,
  CULL_BUCKET_MAYBE,
  CULL_BUCKET_SCORE,
  CULL_BUCKET_SELECTED,
  CULL_BUCKET_SOFT,
  CULL_BUCKET_UNRATED,
} from '../../constants/strings'

const BUCKET_LABEL: Record<QualityBucket, string> = {
  selected: CULL_BUCKET_SELECTED,
  highlights: CULL_BUCKET_HIGHLIGHTS,
  maybe: CULL_BUCKET_MAYBE,
  duplicates: CULL_BUCKET_DUPLICATES,
  blurred: CULL_BUCKET_BLURRED,
  closed_eyes: CULL_BUCKET_CLOSED_EYES,
  unrated: CULL_BUCKET_UNRATED,
}

const BUCKET_VARIANT: Record<QualityBucket, 'default' | 'success' | 'warning' | 'error' | 'accent'> = {
  selected: 'success',
  highlights: 'accent',
  maybe: 'accent',
  duplicates: 'warning',
  blurred: 'error',
  closed_eyes: 'error',
  unrated: 'default',
}

/**
 * The Cull gallery's per-photo quality tags: the bucket the quality pass put the photo in (its pick,
 * when it made one), a duplicate's rank within its group when it is not the best, Soft when it is soft
 * but not blurred, Closed eyes when the eye flag is on, and its score.
 */
export function cullQualityBadges(image: CatalogImage) {
  const q = image.quality
  if (!q) return null
  const badges = []
  const bucket = q.bucket
  if (bucket !== null) {
    const duplicateRank =
      bucket === 'duplicates' && q.duplicate_rank !== null && q.duplicate_group_size !== null && !q.duplicate_best
        ? ` ${CULL_BUCKET_DUPLICATE_RANK(q.duplicate_rank, q.duplicate_group_size)}`
        : ''
    badges.push(
      <Badge key="bucket" variant={BUCKET_VARIANT[bucket]}>
        {`${BUCKET_LABEL[bucket]}${duplicateRank}`}
      </Badge>,
    )
  }
  if (q.sharpness === 'soft') badges.push(<Badge key="sharpness" variant="warning">{CULL_BUCKET_SOFT}</Badge>)
  if (q.flags.closedEyes && bucket !== 'closed_eyes') {
    badges.push(<Badge key="eyes" variant="error">{CULL_BUCKET_CLOSED_EYES}</Badge>)
  }
  badges.push(<Badge key="score" variant="default">{CULL_BUCKET_SCORE(q.score)}</Badge>)
  return <>{badges}</>
}
