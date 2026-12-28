import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CatalogImage, QualityOutcome } from '../../../services/api'
import { cullQualityBadges } from '../CullQualityBadges'
import {
  CULL_BUCKET_BLURRED,
  CULL_BUCKET_CLOSED_EYES,
  CULL_BUCKET_DUPLICATE_RANK,
  CULL_BUCKET_DUPLICATES,
  CULL_BUCKET_HIGHLIGHTS,
  CULL_BUCKET_MAYBE,
  CULL_BUCKET_SELECTED,
  CULL_BUCKET_SOFT,
  CULL_BUCKET_UNRATED,
} from '../../../constants/strings'

function outcome(overrides: Partial<NonNullable<QualityOutcome>> = {}): NonNullable<QualityOutcome> {
  return {
    image_key: 'k',
    bucket: 'selected',
    score: 82.4,
    rating: 5,
    label: 'Green',
    keywords: ['selected'],
    flags: { blurred: false, soft: false, highlights: false, closedEyes: false },
    sharpness: 'sharp',
    duplicate_group_id: null,
    duplicate_rank: null,
    duplicate_best: false,
    duplicate_group_size: null,
    reasons: [],
    computed_at: '2026-01-01T00:00:00+00:00',
    ...overrides,
  }
}

function renderBadges(quality: QualityOutcome) {
  const image = { key: 'k', quality } as CatalogImage
  return render(<>{cullQualityBadges(image)}</>)
}

describe('cullQualityBadges', () => {
  it('renders nothing for a photo with no quality outcome', () => {
    const { container } = renderBadges(null)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the bucket and the score on a selected photo', () => {
    renderBadges(outcome())
    expect(screen.getByText(CULL_BUCKET_SELECTED)).toBeInTheDocument()
    expect(screen.getByText('82.4')).toBeInTheDocument()
  })

  it('labels each bucket with its own tag', () => {
    const { rerender } = renderBadges(outcome({ bucket: 'highlights' }))
    expect(screen.getByText(CULL_BUCKET_HIGHLIGHTS)).toBeInTheDocument()
    rerender(<>{cullQualityBadges({ key: 'k', quality: outcome({ bucket: 'maybe' }) } as CatalogImage)}</>)
    expect(screen.getByText(CULL_BUCKET_MAYBE)).toBeInTheDocument()
    rerender(<>{cullQualityBadges({ key: 'k', quality: outcome({ bucket: 'unrated' }) } as CatalogImage)}</>)
    expect(screen.getByText(CULL_BUCKET_UNRATED)).toBeInTheDocument()
    rerender(<>{cullQualityBadges({ key: 'k', quality: outcome({ bucket: 'blurred', sharpness: 'blur' }) } as CatalogImage)}</>)
    expect(screen.getByText(CULL_BUCKET_BLURRED)).toBeInTheDocument()
    rerender(<>{cullQualityBadges({ key: 'k', quality: outcome({ bucket: 'closed_eyes' }) } as CatalogImage)}</>)
    expect(screen.getByText(CULL_BUCKET_CLOSED_EYES)).toBeInTheDocument()
  })

  it('shows a non-best duplicate with its rank inside the group', () => {
    renderBadges(
      outcome({
        bucket: 'duplicates',
        duplicate_group_id: 'dup-1',
        duplicate_rank: 2,
        duplicate_best: false,
        duplicate_group_size: 3,
      }),
    )
    expect(screen.getByText(`${CULL_BUCKET_DUPLICATES} ${CULL_BUCKET_DUPLICATE_RANK(2, 3)}`)).toBeInTheDocument()
  })

  it('tags a soft photo Soft and a closed-eyes flag beside its own bucket', () => {
    renderBadges(outcome({ flags: { blurred: false, soft: true, highlights: false, closedEyes: true }, sharpness: 'soft' }))
    expect(screen.getByText(CULL_BUCKET_SOFT)).toBeInTheDocument()
    expect(screen.getByText(CULL_BUCKET_CLOSED_EYES)).toBeInTheDocument()
  })
})
