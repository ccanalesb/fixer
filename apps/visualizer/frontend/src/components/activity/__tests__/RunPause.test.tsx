import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useSocketStore } from '../../../stores/socketStore'
import { ActivityPage } from '../../../pages/ActivityPage'
import type { Run } from '../../../types/run'
import { fakeSocket, makeRun } from './runFixtures'

const api = vi.hoisted(() => ({
  list: vi.fn(),
  switchModel: vi.fn(),
  waitForLimit: vi.fn(),
  retry: vi.fn(),
  models: vi.fn(),
}))

vi.mock('../../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/api')>()
  return {
    ...actual,
    RunsAPI: { ...actual.RunsAPI, list: api.list, switchModel: api.switchModel, waitForLimit: api.waitForLimit },
    JobsAPI: { ...actual.JobsAPI, retry: api.retry },
    ProvidersAPI: { ...actual.ProvidersAPI, listDescriptionModels: api.models },
  }
})

const PAUSE_BASE = {
  provider_id: 'openrouter',
  provider_name: 'OpenRouter',
  model: 'qwen-vl',
  detail: 'connect ECONNREFUSED',
  resets_at: null,
  paused_at: '2026-10-24T18:20:00',
}

function showActive(run: Run) {
  api.list.mockImplementation(({ state }: { state: string }) =>
    Promise.resolve(state === 'active' ? { total: 1, data: [run], pagination: {} } : { total: 0, data: [], pagination: {} }),
  )
  render(
    <MemoryRouter>
      <ActivityPage />
    </MemoryRouter>,
  )
}

const card = async () => (await screen.findByRole('heading', { name: 'Street 4' })).closest('div.rounded-card') as HTMLElement

beforeEach(() => {
  vi.clearAllMocks()
  useSocketStore.setState({ socket: fakeSocket() as never, connected: true, connect: () => {} })
  api.models.mockResolvedValue({
    models: [
      { provider_id: 'openrouter', provider_name: 'OpenRouter', model_id: 'qwen-vl', model_name: 'Qwen VL', tool_calling: false },
      { provider_id: 'ollama', provider_name: 'Ollama', model_id: 'llava', model_name: 'LLaVA', tool_calling: false },
    ],
  })
})

describe('A run that pauses instead of failing', () => {
  it('names the layer, keeps done and pending photos, and Switch model for this run continues it', async () => {
    const paused = makeRun({
      status: 'paused',
      provider_id: 'openrouter',
      provider_model: 'qwen-vl',
      pause: { ...PAUSE_BASE, layer: 'not_answering', message: 'OpenRouter is not answering.' },
    })
    api.switchModel.mockResolvedValue({ ...paused, status: 'queued', pause: null })
    showActive(paused)

    const run = await card()
    expect(within(run).getByText('Paused, the AI isn’t answering')).toBeTruthy()
    expect(within(run).getByText('Paused')).toBeTruthy()
    expect(within(run).getByText('The 227 photos already done are kept. The 185 photos still to do wait here.')).toBeTruthy()
    expect(within(run).getByRole('button', { name: 'Retry' })).toBeTruthy()
    expect(within(run).queryByRole('button', { name: 'Retry when the limit resets' })).toBeNull()

    const select = await within(run).findByRole('combobox', { name: 'Model for this run' })
    expect(within(select).queryByText(/Qwen VL/)).toBeNull()
    fireEvent.click(within(run).getByRole('button', { name: 'Continue with it' }))
    await waitFor(() => expect(api.switchModel).toHaveBeenCalledWith('run-1', { provider_id: 'ollama', model: 'llava' }))
  })

  it('names the answer when the AI answered with nothing Fixer can use', async () => {
    showActive(
      makeRun({
        status: 'paused',
        pause: { ...PAUSE_BASE, layer: 'answer', message: "OpenRouter answered, but Fixer can't use its answers." },
      }),
    )

    const run = await card()
    expect(within(run).getByText('Paused, the AI’s answers can’t be used')).toBeTruthy()
    expect(within(run).getByText('Answer')).toBeTruthy()
    expect(within(run).getByText(/OpenRouter answered, but Fixer can't use its answers\./)).toBeTruthy()
  })

  it('a run stopped by its culling model names the stage and the layer, leading to AI helpers', async () => {
    showActive(
      makeRun({
        status: 'failed',
        error: 'Decide profile: Cull host does not answer (fetch failed: connect ECONNREFUSED 127.0.0.1:11510)',
        problem: {
          ...PAUSE_BASE,
          layer: 'address',
          provider_name: 'Cull host',
          message: "Decide profile: Cull host isn't answering on this Mac; it may have been closed.",
          stage: 'culling_profile',
        },
      }),
    )

    const run = await card()
    expect(within(run).getByText('Stopped, the Decide model isn’t answering · 185 still to do')).toBeTruthy()
    expect(within(run).getByText('Address')).toBeTruthy()
    expect(within(run).getByText(/Decide profile: Cull host isn't answering on this Mac/)).toBeTruthy()
    expect(within(run).getByRole('link', { name: 'Open AI helpers' }).getAttribute('href')).toBe('/ai-helpers')
  })

  it('offers Retry when the limit resets on a run paused by a limit', async () => {
    const paused = makeRun({
      status: 'paused',
      pause: { ...PAUSE_BASE, layer: 'limit', message: 'OpenRouter limit reached.', resets_at: null },
    })
    api.waitForLimit.mockResolvedValue({ ...paused, status: 'waiting' })
    showActive(paused)

    const run = await card()
    expect(within(run).getByText('Paused, OpenRouter’s limit is reached')).toBeTruthy()
    fireEvent.click(within(run).getByRole('button', { name: 'Retry when the limit resets' }))
    await waitFor(() => expect(api.waitForLimit).toHaveBeenCalledWith('run-1'))
  })

  it('shows a limit wait with the time left, continuing on its own', async () => {
    const until = new Date(Date.now() + 4 * 60_000 - 5_000).toISOString()
    showActive(
      makeRun({
        status: 'waiting',
        wait: { reason: 'limit', until, provider_id: 'openrouter', provider_name: 'OpenRouter', since: '2026-10-24T18:20:00' },
      }),
    )

    const run = await card()
    expect(within(run).getByText('Waiting for OpenRouter’s limit to reset, about 4 min')).toBeTruthy()
    expect(within(run).getByText('Waiting')).toBeTruthy()
    expect(within(run).getByText(/Fixer continues on its own in 3:5\d; nothing is lost\./)).toBeTruthy()
    expect(within(run).queryByRole('button', { name: 'Retry when the limit resets' })).toBeNull()
  })

  it('shows kept photos waiting for an AI helper, leading to AI helpers', async () => {
    showActive(
      makeRun({
        name: 'Street 4',
        status: 'waiting',
        wait: { reason: 'ai_helper', until: null, provider_id: null, provider_name: null, since: '2026-10-24T18:20:00' },
      }),
    )

    const run = await card()
    expect(within(run).getByText('Waiting for an AI helper that can read photos')).toBeTruthy()
    expect(within(run).getByRole('link', { name: 'Open AI helpers' }).getAttribute('href')).toBe('/ai-helpers')
  })

  it('shows a run waiting for its culling model to finish preparing', async () => {
    showActive(
      makeRun({
        name: 'Street 4',
        status: 'waiting',
        wait: { reason: 'culling_model', model: 'sensenova-decision-4b', until: null, provider_id: null, provider_name: null, since: '2026-10-24T18:20:00' },
      }),
    )

    const run = await card()
    expect(within(run).getByText('Waiting for sensenova-decision-4b to finish preparing on this Mac')).toBeTruthy()
    expect(within(run).getByText(/Nothing runs on a photo before it sets aside frames/)).toBeTruthy()
  })

  it('shows a run waiting for Fixer to finish reading the files, with how many it found so far', async () => {
    showActive(
      makeRun({
        name: 'Street 4',
        status: 'waiting',
        summary: null,
        wait: { reason: 'reading', found: 256, until: null, provider_id: null, provider_name: null, since: '2026-10-24T18:20:00' },
      }),
    )

    const run = await card()
    expect(within(run).getByText('Waiting for Fixer to finish reading your files (256 found so far)')).toBeTruthy()
    expect(within(run).getByText('Waiting for Fixer to finish reading your files (256 found so far).')).toBeTruthy()
  })
})
