import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteMatching } from '../../../data/cache'
import { RUN_REFRESH_MS } from '../../../hooks/useRuns'
import { useSocketStore } from '../../../stores/socketStore'
import { ActivityIndicator } from '../ActivityIndicator'
import { RunFinishNotice } from '../RunFinishNotice'
import { fakeSocket, jobPayload, makeRun } from './runFixtures'

const api = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn() }))

vi.mock('../../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/api')>()
  return { ...actual, RunsAPI: { list: api.list, get: api.get } }
})

let socket: ReturnType<typeof fakeSocket>

function Chrome() {
  return (
    <>
      <ActivityIndicator />
      <RunFinishNotice />
    </>
  )
}

function renderOnRediscover() {
  render(
    <MemoryRouter initialEntries={['/identity']}>
      <Chrome />
      <Routes>
        <Route path="/identity" element={<p>Rediscover</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  deleteMatching(() => true)
  vi.clearAllMocks()
  socket = fakeSocket()
  useSocketStore.setState({ socket: socket as never, connected: true, connect: () => {} })
})

describe('the running-work indicator and the finish notice', () => {
  it('shows the running cull from any page, follows how many of its photos are done, and says when it is done', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    api.list.mockResolvedValue({ total: 1, data: [makeRun()], pagination: {} })
    renderOnRediscover()

    expect(await screen.findByText('1 running · Street 4, 55%')).toBeTruthy()

    act(() => socket.emit('job_updated', jobPayload({ progress: 80 })))
    expect(screen.getByText('1 running · Street 4, 55%')).toBeTruthy()

    const moreDone = { photos: 412, checked: null, kept: 90, set_aside: 240, to_do: 82, kept_to_do: 0 }
    api.list.mockResolvedValue({ total: 1, data: [makeRun({ progress: 80, summary: moreDone })], pagination: {} })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RUN_REFRESH_MS)
    })
    expect(screen.getByText('1 running · Street 4, 80%')).toBeTruthy()
    vi.useRealTimers()

    api.list.mockResolvedValue({ total: 0, data: [], pagination: {} })
    api.get.mockResolvedValue(
      makeRun({ status: 'finished', progress: 100, summary: { photos: 412, checked: null, kept: 63, set_aside: 349, to_do: 0, kept_to_do: 0 } }),
    )
    act(() => socket.emit('job_updated', jobPayload({ status: 'completed', progress: 100 })))

    expect(await screen.findByText('Street 4 is done: 63 kept, 349 set aside')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open result' }).getAttribute('href')).toBe('/activity/run-1')
    await waitFor(() => expect(screen.getByText('Activity')).toBeTruthy())
    expect(screen.getByText('Rediscover')).toBeTruthy()
  })

  it('stays quiet for a follow-up of another run and for one-photo runs', async () => {
    api.list.mockResolvedValue({ total: 0, data: [], pagination: {} })
    renderOnRediscover()
    await screen.findByText('Activity')
    act(() => {
      socket.emit('job_updated', jobPayload({ id: 'w', type: 'lr_writeback', status: 'completed', metadata: { part_of_run: 'run-1' } }))
      socket.emit('job_updated', jobPayload({ id: 'd', type: 'single_describe', status: 'completed' }))
    })
    expect(api.get).not.toHaveBeenCalled()
  })

  it('stays quiet when a sync Fixer started on its own finishes', async () => {
    api.list.mockResolvedValue({ total: 0, data: [], pagination: {} })
    renderOnRediscover()
    await screen.findByText('Activity')
    act(() => {
      socket.emit('job_updated', jobPayload({ id: 's', type: 'catalog_sync', status: 'running', metadata: { automatic: true } }))
      socket.emit('job_updated', jobPayload({ id: 's', type: 'catalog_sync', status: 'completed', metadata: { automatic: true } }))
    })
    expect(api.get).not.toHaveBeenCalled()
    expect(screen.getByText('Activity')).toBeTruthy()
  })
})
