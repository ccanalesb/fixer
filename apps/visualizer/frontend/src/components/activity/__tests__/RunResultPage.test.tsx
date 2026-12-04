import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteMatching } from '../../../data/cache'
import { useSocketStore } from '../../../stores/socketStore'
import { RunResultPage } from '../../../pages/RunResultPage'
import { catalogRow, fakeSocket, makeRun } from './runFixtures'

const api = vi.hoisted(() => ({ get: vi.fn(), listCatalog: vi.fn(), retry: vi.fn(), cancel: vi.fn(), getCatalog: vi.fn() }))

vi.mock('../../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/api')>()
  return {
    ...actual,
    RunsAPI: { ...actual.RunsAPI, get: api.get },
    ImagesAPI: { ...actual.ImagesAPI, listCatalog: api.listCatalog },
    JobsAPI: { ...actual.JobsAPI, retry: api.retry, cancel: api.cancel },
    ConfigAPI: { ...actual.ConfigAPI, getCatalog: api.getCatalog },
  }
})

const SET_ASIDE = ['s1', 's2', 's3']
const KEPT = ['k1']

function renderResult() {
  render(
    <MemoryRouter initialEntries={['/activity/run-1']}>
      <Routes>
        <Route path="/activity/:runId" element={<RunResultPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  deleteMatching(() => true)
  vi.clearAllMocks()
  useSocketStore.setState({ socket: fakeSocket() as never, connected: true, connect: () => {} })
  api.getCatalog.mockResolvedValue({ catalog_kind: 'folder' })
  api.listCatalog.mockImplementation((params: { run_decision?: string }) => {
    const keys =
      params.run_decision === 'set_aside' ? SET_ASIDE : params.run_decision === 'kept' ? KEPT : [...KEPT, ...SET_ASIDE]
    return Promise.resolve({ total: keys.length, images: keys.map(catalogRow) })
  })
})

describe('a run’s results page', () => {
  it('opens on every photo of the run, and a number in the summary shows exactly those photos', async () => {
    api.get.mockResolvedValue(
      makeRun({ status: 'finished', progress: 100, summary: { photos: 4, checked: null, kept: 1, set_aside: 3, to_do: 0, kept_to_do: 0 } }),
    )
    renderResult()

    expect(await screen.findByRole('heading', { name: /Street 4/ })).toBeTruthy()
    await waitFor(() => expect(api.listCatalog).toHaveBeenCalledWith(expect.objectContaining({ run: 'run-1' })))
    expect(await screen.findAllByRole('img')).toHaveLength(4)

    fireEvent.click(screen.getByRole('button', { name: '3 set aside' }))
    await waitFor(() =>
      expect(api.listCatalog).toHaveBeenLastCalledWith(
        expect.objectContaining({ run: 'run-1', run_decision: 'set_aside' }),
      ),
    )
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(3))
    expect(screen.getByRole('tab', { name: 'Set aside' }).getAttribute('aria-selected')).toBe('true')
  })

  it('names the culling profiles the run used, and says when they were chosen for that run', async () => {
    api.get.mockResolvedValue(
      makeRun({
        status: 'finished',
        progress: 100,
        summary: { photos: 4, checked: null, kept: 1, set_aside: 3, to_do: 0, kept_to_do: 0 },
        culling_profiles: { names: ['Weddings'], combine: 'any', chosen_for_run: true },
      }),
    )
    renderResult()

    expect(await screen.findByTestId('run-culling-profiles')).toHaveTextContent(
      'Culling profiles: Weddings · chosen for this run',
    )
  })

  it('a stopped run shows what was done and how many are still to do, and Resume continues it', async () => {
    api.get.mockResolvedValue(
      makeRun({ status: 'stopped', progress: 30, summary: { photos: 4, checked: null, kept: 1, set_aside: 1, to_do: 2, kept_to_do: 0 } }),
    )
    api.retry.mockResolvedValue({})
    renderResult()

    expect(await screen.findByText('Stopped by you · 2 still to do')).toBeTruthy()
    expect(screen.getByText('2 of 4 done; these are below.')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Still to do' })).toBeTruthy()

    api.get.mockResolvedValue(makeRun({ status: 'queued', progress: 0 }))
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    await waitFor(() => expect(api.retry).toHaveBeenCalledWith('run-1'))
    expect(await screen.findByRole('button', { name: 'Stop' })).toBeTruthy()
  })

  it('a paused run names what failed, keeps its photos, and Retry continues it', async () => {
    api.get.mockResolvedValue(
      makeRun({
        status: 'paused',
        progress: 50,
        summary: { photos: 4, checked: null, kept: 1, set_aside: 1, to_do: 2, kept_to_do: 0 },
        pause: {
          layer: 'key',
          message: 'OpenRouter refused the key.',
          provider_id: 'openrouter',
          provider_name: 'OpenRouter',
          model: 'qwen-vl',
          detail: 'HTTP 401',
          resets_at: null,
          paused_at: '2026-10-24T18:20:00',
        },
      }),
    )
    api.retry.mockResolvedValue({})
    renderResult()

    expect(await screen.findByText('Paused, the AI service refused the key')).toBeTruthy()
    expect(screen.getByText('The 2 photos already done are kept. The 2 photos still to do wait here.')).toBeTruthy()
    expect(screen.getByText('Key')).toBeTruthy()

    api.get.mockResolvedValue(makeRun({ status: 'queued', progress: 50 }))
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(api.retry).toHaveBeenCalledWith('run-1'))
  })

  it('fills in while the archive is prepared: how many photos are prepared and checked', async () => {
    api.get.mockResolvedValue(
      makeRun({
        status: 'running',
        summary: { photos: 120, checked: null, kept: 30, set_aside: 50, to_do: 40, kept_to_do: 0 },
        preparation: { prepared: 120, photos: 120, archive_prepared: 2400, archive_photos: 20000, reading: false },
      }),
    )
    renderResult()

    const panel = await screen.findByTestId('run-filling-in')
    expect(panel.textContent).toContain('Your photos: 120 of 120 prepared.')
    expect(panel.textContent).toContain('Checked 80 of 120.')
    expect(panel.textContent).toContain('The whole archive: 2,400 of 20,000 prepared.')
  })

  it('a describe run that sets photos aside is named so, and shows what it kept and set aside', async () => {
    api.get.mockResolvedValue(
      makeRun({
        type: 'batch_describe',
        name: null,
        decides: true,
        status: 'finished',
        progress: 100,
        summary: { photos: 36, checked: 36, kept: 11, set_aside: 25, to_do: 0, kept_to_do: 0 },
      }),
    )
    renderResult()

    expect(await screen.findByRole('heading', { name: /Set aside and describe/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: '11 kept' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '25 set aside' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Set aside' })).toBeTruthy()
  })

  it('a describe and score run with set aside off is not named after setting aside, and counts no kept photos', async () => {
    api.get.mockResolvedValue(
      makeRun({
        type: 'batch_analyze',
        name: null,
        decides: false,
        status: 'finished',
        progress: 100,
        summary: { photos: 28, checked: 28, kept: 28, set_aside: 0, to_do: 0, kept_to_do: 0 },
      }),
    )
    renderResult()

    expect(await screen.findByRole('heading', { name: /^Describe and score/ })).toBeTruthy()
    expect(screen.getByText(/Fixer worked on/).textContent).toBe('Fixer worked on 28 photos.')
    expect(screen.queryByRole('button', { name: '28 kept' })).toBeNull()
    expect(screen.queryByRole('tab', { name: 'Kept' })).toBeNull()
  })

  it('counts every photo of the run, and says how many it checked when the others were already decided', async () => {
    api.get.mockResolvedValue(
      makeRun({
        status: 'finished',
        progress: 100,
        summary: { photos: 68, checked: 1, kept: 40, set_aside: 28, to_do: 0, kept_to_do: 0 },
      }),
    )
    renderResult()

    expect((await screen.findByText(/^Of /)).textContent).toBe('Of 68 photos, Fixer kept 40 and set aside 28.')
    expect(screen.getByText('It checked 1 photo; the other 67 were already decided.')).toBeTruthy()
  })

  it('while running, its counts agree: what is done and what it kept and set aside so far', async () => {
    api.get.mockResolvedValue(
      makeRun({
        status: 'running',
        progress: 72,
        current_step: '[cull] Deciding',
        summary: { photos: 67, checked: 67, kept: 8, set_aside: 28, to_do: 31, kept_to_do: 0 },
      }),
    )
    renderResult()

    expect(await screen.findByText('Setting aside')).toBeTruthy()
    expect(screen.queryByText(/72%/)).toBeNull()
    expect(screen.getByText(/36 of 67 done/)).toBeTruthy()
    expect(screen.getByText(/^Of /).textContent).toBe('Of 67 photos, so far Fixer kept 8 and set aside 28. 31 still to do.')
    expect(screen.queryByText(/checked/i)).toBeNull()
  })

  it('while it describes what it kept, its still to do counts those kept photos, and says so', async () => {
    api.get.mockResolvedValue(
      makeRun({
        type: 'batch_describe',
        decides: true,
        status: 'running',
        progress: 52,
        current_step: '[cull] Deciding',
        summary: { photos: 28, checked: 28, kept: 3, set_aside: 4, to_do: 24, kept_to_do: 3 },
      }),
    )
    renderResult()

    expect(await screen.findByText(/4 of 28 done/)).toBeTruthy()
    expect(screen.getByText(/^Of /).textContent).toBe(
      'Of 28 photos, so far Fixer kept 3 and set aside 4. 24 still to do, 3 of them kept and not described yet.',
    )
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('14')
  })

  it('while running over photos partly decided before, says what it checks, not what it checked', async () => {
    api.get.mockResolvedValue(
      makeRun({
        status: 'running',
        summary: { photos: 28, checked: 27, kept: 1, set_aside: 1, to_do: 26, kept_to_do: 0 },
      }),
    )
    renderResult()

    expect(await screen.findByText('It checks 27 photos; the other 1 was already decided.')).toBeTruthy()
    expect(screen.getByText(/2 of 28 done/)).toBeTruthy()
  })

  it('a describe run still running covers its photos rather than having worked on them', async () => {
    api.get.mockResolvedValue(
      makeRun({
        type: 'batch_describe',
        decides: false,
        status: 'running',
        current_step: '[describe] Describing',
        summary: { photos: 298, checked: 298, kept: 0, set_aside: 0, to_do: 170, kept_to_do: 0 },
      }),
    )
    renderResult()

    expect(await screen.findByText(/128 of 298 done/)).toBeTruthy()
    expect(screen.getByText(/This run covers/).textContent).toBe('This run covers 298 photos; 170 still to do.')
    expect(screen.queryByText(/Fixer worked on/)).toBeNull()
  })

  it('while Fixer still reads the files, counts the photos found so far rather than a total', async () => {
    api.get.mockResolvedValue(
      makeRun({
        type: 'batch_describe',
        decides: false,
        status: 'running',
        progress: 0,
        summary: null,
        preparation: { prepared: 0, photos: 384, archive_prepared: 0, archive_photos: 384, reading: true },
      }),
    )
    renderResult()

    const panel = await screen.findByTestId('run-filling-in')
    expect(panel.textContent).toContain('Your photos: 0 prepared of 384 found so far.')
    expect(panel.textContent).toContain('Checked 0 so far.')
    expect(panel.textContent).toContain('The whole archive: 0 prepared of 384 found so far; Fixer is still reading your files.')
    expect(panel.textContent).not.toContain('of 384 prepared')
  })

  it('while a run is choosing its photos, says they are coming', async () => {
    api.get.mockResolvedValue(
      makeRun({
        type: 'batch_describe',
        decides: false,
        status: 'running',
        progress: 0,
        summary: null,
        preparation: { prepared: 79, photos: 298, archive_prepared: 120, archive_photos: 692, reading: false },
      }),
    )
    renderResult()

    expect(await screen.findByText('Fixer is choosing the photos for this run; they show here once it starts on them.')).toBeTruthy()
    expect(screen.queryByText(/does not work on a set of photos/)).toBeNull()
  })

  it('a stopped run with one photo done says that photo is kept', async () => {
    api.get.mockResolvedValue(
      makeRun({ status: 'stopped', progress: 30, summary: { photos: 4, checked: 4, kept: 1, set_aside: 0, to_do: 3, kept_to_do: 0 } }),
    )
    renderResult()

    expect(await screen.findByText('The 1 photo already done is kept; Resume continues with the same request.')).toBeTruthy()
  })

  it('leaves out the panel once the archive is prepared', async () => {
    api.get.mockResolvedValue(makeRun({ status: 'running', preparation: null }))
    renderResult()

    expect(await screen.findByRole('heading', { name: /Street 4/ })).toBeTruthy()
    expect(screen.queryByTestId('run-filling-in')).toBeNull()
  })
})
