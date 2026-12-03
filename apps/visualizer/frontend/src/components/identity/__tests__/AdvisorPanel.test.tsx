import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AdvisorPanel } from '../AdvisorPanel'
import { IdentityAPI, ImagesAPI, type PostNextCandidate } from '../../../services/api'
import { deleteMatching } from '../../../data/cache'
import { invalidate, keys as queryKeys } from '../../../data'
import { CULL_MODAL_NEXT } from '../../../constants/strings'
import { EMPTY_POST_NEXT_META } from '../../../__test-utils__/identityFixtures'
import {
  clickModalNav,
  expectModalFilename,
  mockImageDetailFilenames,
  mockImageDetailModalDeps,
  stepModalPrevNext,
} from '../../image-view/__tests__/modalNavTestUtils'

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
    reasons: ['Strong on street'],
  }
}

describe('AdvisorPanel', () => {
  beforeEach(() => {
    deleteMatching(() => true)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('steps through post-next rows with Prev / Next', async () => {
    const keys = ['adv-a', 'adv-b', 'adv-c']
    vi.spyOn(IdentityAPI, 'getSuggestions').mockResolvedValue({
      candidates: keys.map(candidate),
      total: 3,
      meta: EMPTY_POST_NEXT_META,
      empty_state: null,
    })
    mockImageDetailModalDeps()
    mockImageDetailFilenames(keys)

    render(
      <MemoryRouter>
        <AdvisorPanel />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText('adv-b.jpg')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'adv-b.jpg' }))
    await stepModalPrevNext('adv-a.jpg', 'adv-b.jpg', 'adv-c.jpg')
  })

  it('stays on the photo stepped to when the post-next rows reload in a new order', async () => {
    const keys = ['adv-a', 'adv-b', 'adv-c']
    const getSuggestions = vi.spyOn(IdentityAPI, 'getSuggestions').mockResolvedValue({
      candidates: keys.map(candidate),
      total: 3,
      meta: EMPTY_POST_NEXT_META,
      empty_state: null,
    })
    mockImageDetailModalDeps()
    mockImageDetailFilenames([...keys, 'adv-new'])

    render(
      <MemoryRouter>
        <AdvisorPanel />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText('adv-b.jpg')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: 'adv-b.jpg' }))
    await expectModalFilename('adv-b.jpg')
    clickModalNav('next')
    await expectModalFilename('adv-c.jpg')

    getSuggestions.mockResolvedValue({
      candidates: ['adv-new', ...keys].map(candidate),
      total: 4,
      meta: EMPTY_POST_NEXT_META,
      empty_state: null,
    })
    const calls = getSuggestions.mock.calls.length
    act(() => invalidate(queryKeys.identity.postNext(null)))
    await waitFor(() => expect(getSuggestions.mock.calls.length).toBeGreaterThan(calls))
    await waitFor(() => expect(screen.getByText('adv-new.jpg')).toBeInTheDocument())

    await expectModalFilename('adv-c.jpg')
    expect(screen.getByRole('button', { name: new RegExp(CULL_MODAL_NEXT) })).toBeDisabled()
  })

  it('gives each photo its reasons in words, with no raw percentile', async () => {
    vi.spyOn(IdentityAPI, 'getSuggestions').mockResolvedValue({
      candidates: [
        {
          ...candidate('adv-a'),
          peak_percentile: 0.973,
          reasons: ['Top 5% of your Street photos', "Among the strongest photos you haven't posted"],
          reason_codes: ['high_score_unposted'],
        },
      ],
      total: 1,
      meta: EMPTY_POST_NEXT_META,
      empty_state: null,
    })

    render(
      <MemoryRouter>
        <AdvisorPanel />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Top 5% of your Street photos')).toBeInTheDocument()
    expect(screen.getByText("Among the strongest photos you haven't posted")).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/97\.3|0\.97|percentile|High peak/)
  })

  it('opens the list in Photos', async () => {
    vi.spyOn(IdentityAPI, 'getSuggestions').mockResolvedValue({
      candidates: [candidate('adv-a')],
      total: 1,
      meta: EMPTY_POST_NEXT_META,
      empty_state: null,
    })
    function At() {
      const { pathname, search } = useLocation()
      return <p data-testid="at">{`${pathname}${search}`}</p>
    }

    render(
      <MemoryRouter initialEntries={['/rediscover']}>
        <Routes>
          <Route path="/rediscover" element={<AdvisorPanel />} />
          <Route path="/photos" element={<At />} />
        </Routes>
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Open in Photos' }))
    expect(screen.getByTestId('at')).toHaveTextContent('/photos?worth_showing=true')
  })

  it('takes a photo off the list when it is marked as posted, and Undo brings it back', async () => {
    vi.spyOn(IdentityAPI, 'getSuggestions').mockResolvedValue({
      candidates: [candidate('adv-a'), candidate('adv-b')],
      total: 2,
      meta: EMPTY_POST_NEXT_META,
      empty_state: null,
    })
    const setPosted = vi
      .spyOn(ImagesAPI, 'setInstagramPosted')
      .mockImplementation(async (key, posted) => ({ key, instagram_posted: posted }))

    render(
      <MemoryRouter>
        <AdvisorPanel />
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Mark adv-a.jpg as posted' }))
    expect(setPosted).toHaveBeenCalledWith('adv-a', true)
    expect(screen.queryByText('adv-a.jpg')).not.toBeInTheDocument()
    expect(screen.getByText('adv-b.jpg')).toBeInTheDocument()
    expect(screen.getByText(/1 marked as posted/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(screen.getByText('adv-a.jpg')).toBeInTheDocument())
    expect(setPosted).toHaveBeenCalledWith('adv-a', false)
  })
})
