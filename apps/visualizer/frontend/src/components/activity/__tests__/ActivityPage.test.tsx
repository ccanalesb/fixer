import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useSocketStore } from '../../../stores/socketStore'
import { ActivityPage } from '../../../pages/ActivityPage'
import { fakeSocket, makeRun } from './runFixtures'

const api = vi.hoisted(() => ({ list: vi.fn(), cancel: vi.fn() }))

vi.mock('../../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/api')>()
  return {
    ...actual,
    RunsAPI: { ...actual.RunsAPI, list: api.list },
    JobsAPI: { ...actual.JobsAPI, cancel: api.cancel },
  }
})

beforeEach(() => {
  vi.clearAllMocks()
  useSocketStore.setState({ socket: fakeSocket() as never, connected: true, connect: () => {} })
  api.list.mockImplementation(({ state }: { state: string }) =>
    Promise.resolve(
      state === 'active'
        ? { total: 1, data: [makeRun()], pagination: {} }
        : {
            total: 2,
            data: [
              makeRun({
                id: 'street-3',
                name: 'Street 3',
                status: 'finished',
                progress: 100,
                completed_at: '2026-10-24T18:51:00',
                summary: { photos: 412, checked: null, kept: 61, set_aside: 351, to_do: null, kept_to_do: null },
              }),
              makeRun({ id: 'prep', type: 'catalog_cache_build', name: null, status: 'finished', photo_run: false, summary: null }),
              makeRun({
                id: 'with-write',
                name: 'Last 3 months',
                status: 'finished',
                progress: 100,
                completed_at: '2026-10-24T18:51:00',
                summary: { photos: 66, checked: 66, kept: 40, set_aside: 26, to_do: null, kept_to_do: null },
                follow_ups: [{ id: 'w1', type: 'lr_writeback', status: 'finished' }],
              }),
            ],
            pagination: {},
          },
    ),
  )
})

describe('Activity', () => {
  it('lists the running run in words with Stop, and past runs leading to their results', async () => {
    render(
      <MemoryRouter>
        <ActivityPage />
      </MemoryRouter>,
    )
    const running = (await screen.findByRole('heading', { name: 'Street 4' })).closest('div.rounded-card') as HTMLElement
    expect(within(running).getByText('Setting aside · 55%')).toBeTruthy()
    expect(within(running).getByText('412 photos')).toBeTruthy()
    expect(within(running).getByText('Set aside frames not worth your time')).toBeTruthy()
    expect(within(running).getByText('40 kept · 187 set aside')).toBeTruthy()

    expect(await screen.findByText(/412 photos · 61 kept, 351 set aside/)).toBeTruthy()
    expect(screen.queryByText(/Finished · /)).toBeNull()
    expect(screen.queryByText(/\d · Finished$/)).toBeNull()
    const links = screen.getAllByRole('link', { name: 'Open result' })
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/activity/street-3', '/activity/with-write'])
    expect(screen.getByText('Preparing your photos')).toBeTruthy()
    expect(screen.getByText('Then: Write marks to Lightroom · Finished')).toBeTruthy()

    api.cancel.mockResolvedValue(undefined)
    fireEvent.click(within(running).getByRole('button', { name: 'Stop' }))
    await waitFor(() => expect(api.cancel).toHaveBeenCalledWith('run-1'))
  })
})
