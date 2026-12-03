import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HomeRediscoverCards } from '../HomeRediscoverCards'
import { IdentityAPI, type MirrorResponse, type PostNextCandidate } from '../../../services/api'
import { deleteMatching } from '../../../data/cache'
import { EMPTY_MIRROR_RESPONSE, EMPTY_POST_NEXT_META } from '../../../__test-utils__/identityFixtures'

function candidate(imageKey: string): PostNextCandidate {
  return {
    image_key: imageKey,
    filename: `${imageKey}.jpg`,
    date_taken: '2024-01-01',
    rating: 3,
    peak_percentile: 0.9,
    peak_perspective_slug: 'street',
    peak_perspective_display_name: 'Street',
    is_signature: false,
    perspectives_covered: 1,
    per_perspective: [],
    reason_codes: [],
    reasons: ['Top 10% of your Street photos'],
  }
}

function section(slug: string, name: string): MirrorResponse['sections'][number] {
  return {
    perspective_slug: slug,
    display_name: name,
    win_rate: 0.5,
    chance_rate: 0.2,
    z_score: 4,
    strength_label: 'A clear strength',
    leading_not_distinctive: false,
    crowned: true,
    votes: 10,
    photos_on: 50,
    low_coverage: false,
    coverage: 0.8,
    descriptors: [],
    exemplars: [],
    exemplar_total: 0,
  }
}

describe('HomeRediscoverCards', () => {
  beforeEach(() => {
    deleteMatching(() => true)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows a few Worth showing photos and Your style in one sentence, each leading to Rediscover', async () => {
    vi.spyOn(IdentityAPI, 'getSuggestions').mockResolvedValue({
      candidates: [candidate('a'), candidate('b')],
      total: 2,
      meta: EMPTY_POST_NEXT_META,
      empty_state: null,
    })
    vi.spyOn(IdentityAPI, 'getMirror').mockResolvedValue({
      ...EMPTY_MIRROR_RESPONSE,
      sections: [section('framing', 'Framing'), section('light', 'Light')],
    })

    render(
      <MemoryRouter>
        <HomeRediscoverCards />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('img', { name: 'a.jpg' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'b.jpg' })).toBeInTheDocument()
    expect(
      await screen.findByText('Framing and Light are your strongest perspectives.'),
    ).toBeInTheDocument()
    for (const link of screen.getAllByRole('link', { name: 'Rediscover' })) {
      expect(link).toHaveAttribute('href', '/rediscover')
    }
    expect(IdentityAPI.getSuggestions).toHaveBeenCalledWith({ limit: 6, offset: 0 })
  })
})
