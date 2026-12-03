import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Suspense } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteMatching } from '../../../data/cache'
import { providersChanged } from '../../../data'
import { DescribeHelperCard } from '../DescribeHelperCard'
import type { AiHelpersStatus, DescriptionModel, Provider } from '../../../services/api'

const api = vi.hoisted(() => ({
  status: vi.fn(),
  testDescribe: vi.fn(),
  models: vi.fn(),
  providers: vi.fn(),
  create: vi.fn(),
  addModel: vi.fn(),
  offered: vi.fn(),
}))

vi.mock('../../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/api')>()
  return {
    ...actual,
    AiHelpersAPI: { ...actual.AiHelpersAPI, status: api.status, testDescribe: api.testDescribe },
    ProvidersAPI: {
      ...actual.ProvidersAPI,
      listDescriptionModels: api.models,
      list: api.providers,
      create: api.create,
      addModel: api.addModel,
      offeredModels: api.offered,
    },
  }
})

const NO_MODEL = {
  describe: {
    provider_id: null,
    provider_name: null,
    model: null,
    where: null,
    enabled: true,
    needs_consent: false,
    reads_photos: true,
    last_test: null,
  },
  online_providers: [],
} as unknown as AiHelpersStatus

const OLLAMA = { id: 'ollama', name: 'Ollama', protocol: 'openai', where: 'this_mac', photo_consent_at: null } as unknown as Provider
const QWEN = { provider_id: 'ollama', provider_name: 'Ollama', model_id: 'qwen2.5vl', model_name: 'Qwen 2.5 VL' } as DescriptionModel

function renderCard(tasks?: { describe: boolean; score: boolean }) {
  render(
    <Suspense fallback="loading">
      <DescribeHelperCard tasks={tasks} />
    </Suspense>,
  )
}

beforeEach(() => {
  deleteMatching(() => true)
  vi.clearAllMocks()
  api.status.mockResolvedValue(NO_MODEL)
  api.models.mockResolvedValue({ models: [] })
  api.providers.mockResolvedValue([])
  api.offered.mockResolvedValue({ answers: false, models: [], error: 'nothing answered at its address' })
})

describe('Describe and score card', () => {
  it('names only the tasks it answers where only describing was chosen', async () => {
    renderCard({ describe: true, score: false })
    expect(await screen.findByRole('heading', { name: 'Describe' })).toBeTruthy()
    expect(screen.getByText('Writes what is in each photo with this model.')).toBeTruthy()
    expect(screen.queryByText(/scor/i)).toBeNull()
  })

  it('with nothing connected, connects a model server, adds its model and offers to test it, in place', async () => {
    api.create.mockImplementation(async () => {
      api.providers.mockResolvedValue([OLLAMA])
      providersChanged()
      return OLLAMA
    })
    api.addModel.mockImplementation(async () => {
      api.models.mockResolvedValue({ models: [QWEN] })
      providersChanged()
      return {}
    })
    renderCard()

    expect(await screen.findByText(/No AI helper is connected for describing and scoring photos yet/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Ollama/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Add provider' }))
    await waitFor(() => expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ base_url: 'http://localhost:11434/v1' })))

    expect(await screen.findByRole('heading', { name: 'Add the model Ollama runs' })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Model ID'), { target: { value: 'qwen2.5vl' } })
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Qwen 2.5 VL' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add model' }))
    await waitFor(() =>
      expect(api.addModel).toHaveBeenCalledWith('ollama', { id: 'qwen2.5vl', name: 'Qwen 2.5 VL', vision: true }),
    )

    const select = (await screen.findByRole('combobox', { name: 'Use another model' })) as HTMLSelectElement
    await waitFor(() => expect(select.value).toBe('ollama\u0000qwen2.5vl'))
    expect((screen.getByRole('button', { name: 'Test and use it' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('offers the models the server lists, so none is typed by hand', async () => {
    api.providers.mockResolvedValue([OLLAMA])
    api.offered.mockResolvedValue({ answers: true, models: ['llava:7b', 'qwen2.5vl'], error: null })
    renderCard()

    expect(await screen.findByRole('heading', { name: 'Add the model Ollama runs' })).toBeTruthy()
    await waitFor(() => expect(api.offered).toHaveBeenCalledWith('ollama'))
    fireEvent.click(await screen.findByRole('button', { name: 'qwen2.5vl' }))
    expect((screen.getByLabelText('Model ID') as HTMLInputElement).value).toBe('qwen2.5vl')
    fireEvent.click(screen.getByRole('button', { name: 'Add model' }))
    await waitFor(() =>
      expect(api.addModel).toHaveBeenCalledWith('ollama', { id: 'qwen2.5vl', name: 'qwen2.5vl', vision: true }),
    )
  })
})
