import { Badge } from '../ui/badges'
import type { CatalogImage, QualityBucket, QualityOutcome } from '../../services/api'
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

/** The pick the quality pass made for a photo, with a non-best duplicate's rank inside its group. */
export function cullQualityPickLabel(q: NonNullable<QualityOutcome>): string | null {

  const bucket = q.bucket
  if (bucket === null) return null
  const duplicateRank =
    bucket === 'duplicates' && q.duplicate_rank !== null && q.duplicate_group_size !== null && !q.duplicate_best
      ? ` ${CULL_BUCKET_DUPLICATE_RANK(q.duplicate_rank, q.duplicate_group_size)}`
      : ''
  return `${BUCKET_LABEL[bucket]}${duplicateRank}`
}

/** The quality tags for one outcome: its pick, Soft, Closed eyes and its score. Nothing without an outcome. */
export function CullQualityBadges({ quality }: { quality: QualityOutcome | null }) {
  const q = quality
  if (!q) return null
  const badges = []
  const pick = cullQualityPickLabel(q)
  if (q.bucket !== null && pick !== null) {
    badges.push(
      <Badge key="bucket" variant={BUCKET_VARIANT[q.bucket]}>
        {pick}
      </Badge>,
    )
  }
  if (q.sharpness === 'soft') badges.push(<Badge key="sharpness" variant="warning">{CULL_BUCKET_SOFT}</Badge>)
  if (q.flags.closedEyes && q.bucket !== 'closed_eyes') {
    badges.push(<Badge key="eyes" variant="error">{CULL_BUCKET_CLOSED_EYES}</Badge>)
  }
  badges.push(<Badge key="score" variant="default">{CULL_BUCKET_SCORE(q.score)}</Badge>)
  return <>{badges}</>
}

/**
 * The Cull gallery's per-photo quality tags: the bucket the quality pass put the photo in (its pick,
 * when it made one), a duplicate's rank within its group when it is not the best, Soft when it is soft
 * but not blurred, Closed eyes when the eye flag is on, and its score.
 */
export function cullQualityBadges(image: CatalogImage) {
  return image.quality ? <CullQualityBadges quality={image.quality} /> : null
}
