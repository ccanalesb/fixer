import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NewShootOffer } from '../NewShootOffer'
import { deleteMatching } from '../../../data/cache'
import { ConfigAPI, ReviewAndStartAPI, type NewShoot, type WorkRequestResponse } from '../../../services/api'
import { REVIEW_AND_START_OPEN } from '../../../constants/strings'

const SHOOT: NewShoot = {
  count: 412,
  when: 'Oct 24',
  first_date: '2026-10-24',
  last_date: '2026-10-24',
  folder: '/Volumes/Photos/Street 4',
  folder_name: 'Street 4',
  found_at: '2026-10-25T08:00:00Z',
  label: 'Street 4 · 412 new photos',
}

function renderHome() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<NewShootOffer />} />
        <Route path="/review-and-start" element={<p>Review and start page</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('NewShootOffer', () => {
  beforeEach(() => {
    deleteMatching(() => true)
    vi.spyOn(ConfigAPI, 'getCatalog').mockResolvedValue({
      catalog_path: '/Volumes/Photos',
      resolved_path: '/Volumes/Photos',
      exists: true,
      catalog_kind: 'folder',
      photo_count: 442,
      folder_count: 2,
      unreadable_directories: [],
      picker_available: false,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('offers the photos found since the last run', async () => {
    vi.spyOn(ReviewAndStartAPI, 'newShoot').mockResolvedValue({ shoot: SHOOT })
    renderHome()
    expect(await screen.findByRole('heading', { name: '412 new photos from Oct 24. Review them?' })).toBeInTheDocument()
    expect(await screen.findByText('Found when Fixer synced your folder · Street 4')).toBeInTheDocument()
  })

  it('accepting keeps the draft for the shoot and opens Review and start', async () => {
    vi.spyOn(ReviewAndStartAPI, 'newShoot').mockResolvedValue({ shoot: SHOOT })
    const draft = vi
      .spyOn(ReviewAndStartAPI, 'draftNewShoot')
      .mockResolvedValue({ source: 'draft' } as WorkRequestResponse)
    renderHome()
    fireEvent.click(await screen.findByRole('button', { name: REVIEW_AND_START_OPEN }))
    await waitFor(() => expect(draft).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('Review and start page')).toBeInTheDocument()
  })

  it('shows nothing when no photo was found since the last run', async () => {
    const read = vi.spyOn(ReviewAndStartAPI, 'newShoot').mockResolvedValue({ shoot: null })
    const { container } = renderHome()
    await waitFor(() => expect(read).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})
