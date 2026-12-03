import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ArchiveRestOffer } from '../ArchiveRestOffer'
import { deleteMatching } from '../../../data/cache'
import { OnboardingAPI, ReviewAndStartAPI, RunsAPI, type OnboardingView, type WorkPlan } from '../../../services/api'
import { makeRun } from '../../activity/__tests__/runFixtures'
import { HOME_ARCHIVE_REST_REVIEW } from '../../../constants/strings'

const view = (step: 'done' | 'review'): OnboardingView =>
  ({
    state: {
      step,
      capabilities: { cull: true, describe: true, score: false, rediscover: false },
      scope_choice: 'last_week',
      first_run_id: 'run-1',
      reopened: false,
    },
    active: step !== 'done',
    laya_base: {},
    changes: null,
  }) as unknown as OnboardingView

const REQUEST = { scope: { kind: 'selection', image_keys: ['a'], label: 'The last week' }, describe: true, score: false }
const restPlan = {
  photos: 20000,
  cull: { on: true, new: 19880 },
  describe: { chosen: true, new: 19880 },
  score: { chosen: false, new: 0 },
  estimate: { seconds: 7 * 3600 },
} as unknown as WorkPlan

function renderHome() {
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<ArchiveRestOffer />} />
        <Route path="/review-and-start" element={<p>review and start</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.restoreAllMocks()
  deleteMatching(() => true)
  vi.spyOn(RunsAPI, 'get').mockResolvedValue(
    makeRun({ name: 'The last week', status: 'finished', summary: { photos: 120, checked: null, kept: 70, set_aside: 50, to_do: 0, kept_to_do: 0 } }),
  )
  vi.spyOn(ReviewAndStartAPI, 'current').mockResolvedValue({ request: REQUEST, source: 'last' } as never)
  vi.spyOn(ReviewAndStartAPI, 'plan').mockResolvedValue(restPlan)
  vi.spyOn(ReviewAndStartAPI, 'saveDraft').mockResolvedValue({} as never)
  vi.spyOn(ReviewAndStartAPI, 'newShoot').mockResolvedValue({ shoot: null })
})

describe('Home after the first result', () => {
  it('shows the first result and the rest of the archive with what running the same on it takes', async () => {
    vi.spyOn(OnboardingAPI, 'get').mockResolvedValue(view('done'))
    renderHome()

    expect(await screen.findByText('120 photos · 70 kept · 50 set aside')).toBeTruthy()
    await waitFor(() =>
      expect(screen.getByTestId('home-archive-rest-line').textContent).toBe(
        '19,880 photos not checked yet. Running the same on them takes about 7 hours.',
      ),
    )
    expect(ReviewAndStartAPI.plan).toHaveBeenCalledWith(
      expect.objectContaining({ describe: true, scope: expect.objectContaining({ kind: 'all' }) }),
    )

    fireEvent.click(screen.getByRole('button', { name: HOME_ARCHIVE_REST_REVIEW }))
    expect(await screen.findByText('review and start')).toBeTruthy()
    expect(ReviewAndStartAPI.saveDraft).toHaveBeenCalledWith(expect.objectContaining({ scope: expect.objectContaining({ kind: 'all' }) }))
  })

  it('leaves the rest of the archive out when all it holds is the new photos already offered', async () => {
    vi.spyOn(OnboardingAPI, 'get').mockResolvedValue(view('done'))
    vi.mocked(ReviewAndStartAPI.plan).mockResolvedValue({
      ...restPlan,
      cull: { on: true, new: 10 },
      describe: { chosen: true, new: 10 },
      estimate: { seconds: 40 },
    } as unknown as WorkPlan)
    vi.mocked(ReviewAndStartAPI.newShoot).mockResolvedValue({
      shoot: { count: 10, when: 'Dec 2', folder_name: null },
    } as never)
    renderHome()

    expect(await screen.findByText('120 photos · 70 kept · 50 set aside')).toBeTruthy()
    await waitFor(() => expect(ReviewAndStartAPI.plan).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByTestId('home-archive-rest-line')).toBeNull())
    expect(screen.queryByRole('button', { name: HOME_ARCHIVE_REST_REVIEW })).toBeNull()
  })

  it('shows nothing before setup’s first run', async () => {
    vi.spyOn(OnboardingAPI, 'get').mockResolvedValue(view('review'))
    renderHome()

    await waitFor(() => expect(OnboardingAPI.get).toHaveBeenCalled())
    expect(RunsAPI.get).not.toHaveBeenCalled()
    expect(screen.queryByTestId('home-archive-rest')).toBeNull()
  })
})
