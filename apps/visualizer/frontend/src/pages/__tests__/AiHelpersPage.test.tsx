import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteMatching } from '../../data/cache'
import { providersChanged } from '../../data'
import { AiHelpersPage } from '../AiHelpersPage'
import type { AiHelpersStatus } from '../../services/api'

const api = vi.hoisted(() => ({
  status: vi.fn(),
  testDescribe: vi.fn(),
  setConsent: vi.fn(),
  models: vi.fn(),
  providers: vi.fn(),
  usable: vi.fn(),
  cullingSwitches: vi.fn(),
}))

vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/api')>()
  return {
    ...actual,
    AiHelpersAPI: { status: api.status, testDescribe: api.testDescribe, setConsent: api.setConsent },
    ProvidersAPI: { ...actual.ProvidersAPI, listDescriptionModels: api.models, list: api.providers },
    CullingModelsAPI: { ...actual.CullingModelsAPI, usable: api.usable },
    CullingProfilesAPI: { ...actual.CullingProfilesAPI, saveCullingProfileSwitches: api.cullingSwitches },
  }
})

vi.mock('../../components/processing/CullingModelsSection', () => ({ CullingModelsSection: () => <div>culling models</div> }))

const READY_STAGE = { on: true, problem: null, model: 'sensenova-decision-4b', endpoint: 'this_app', job_id: null, provider_name: null }

function status(over: Partial<AiHelpersStatus['describe']> = {}, online: AiHelpersStatus['online_providers'] = []): AiHelpersStatus {
  return {
    describe: {
      provider_id: 'openrouter',
      provider_name: 'OpenRouter',
      model: 'qwen-vl',
      where: 'online',
      enabled: true,
      needs_consent: false,
      reads_photos: true,
      last_test: null,
      ...over,
    },
    online_providers: online,
  }
}

function renderPage(path = '/ai-helpers') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AiHelpersPage />
    </MemoryRouter>,
  )
}

const card = async (title: string) => (await screen.findByRole('heading', { name: title })).closest('div') as HTMLElement

beforeEach(() => {
  deleteMatching(() => true)
  localStorage.clear()
  vi.clearAllMocks()
  api.models.mockResolvedValue({ models: [] })
  api.providers.mockResolvedValue([])
  api.usable.mockResolvedValue({ culling_profile: READY_STAGE, score_forecast: { ...READY_STAGE, on: false }, culling_profile_filter: true })
})

describe('AI helpers', () => {
  it('Test again sends one of your photos and shows the answer', async () => {
    api.status.mockResolvedValue(status())
    api.testDescribe.mockImplementation(async () => {
      api.status.mockResolvedValue(
        status({
          last_test: { ok: true, layer: null, message: null, answer: 'A man crossing a wet street at dusk.', image_key: 'k1', tested_at: '2026-10-24T18:00:00' },
        }),
      )
      providersChanged()
      return {}
    })
    renderPage()

    expect(await screen.findByText('Not tested yet with one of your photos.')).toBeTruthy()
    expect(screen.getByText(/qwen-vl · OpenRouter · Online/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Test again' }))
    await waitFor(() => expect(api.testDescribe).toHaveBeenCalledWith())
    expect(await screen.findByText('“A man crossing a wet street at dusk.”')).toBeTruthy()
  })

  it('names what failed when the model does not answer', async () => {
    api.status.mockResolvedValue(
      status({
        last_test: {
          ok: false,
          layer: 'billing',
          message: 'OpenRouter asks for payment before it answers.',
          answer: null,
          image_key: 'k1',
          tested_at: '2026-10-24T18:00:00',
        },
      }),
    )
    renderPage()

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('Billing')).toBeTruthy()
    expect(alert.textContent).toContain('OpenRouter asks for payment before it answers.')
  })

  it('asks for consent before a photo goes online, and lets it be withdrawn', async () => {
    api.status.mockResolvedValue(
      status({ needs_consent: true }, [
        { id: 'openrouter', name: 'OpenRouter', photo_consent_at: null, describes: true },
        { id: 'groq', name: 'Groq', photo_consent_at: '2026-10-20T10:00:00', describes: false },
      ]),
    )
    api.setConsent.mockResolvedValue({})
    renderPage()

    expect(((await screen.findByRole('button', { name: 'Test again' })) as HTMLButtonElement).disabled).toBe(true)
    const online = await card('Photos sent online')
    expect(within(online).getByText('Not agreed: no photo is sent')).toBeTruthy()
    fireEvent.click(within(online).getByRole('button', { name: 'Agree' }))
    await waitFor(() => expect(api.setConsent).toHaveBeenCalledWith('openrouter', true))
    fireEvent.click(within(online).getByRole('button', { name: 'Withdraw' }))
    await waitFor(() => expect(api.setConsent).toHaveBeenCalledWith('groq', false))
  })

  it('warns when a culling stage is on and cannot run, with a fix and a way to turn it off', async () => {
    api.status.mockResolvedValue(status())
    api.usable.mockResolvedValue({
      culling_profile: { ...READY_STAGE, problem: 'parked', endpoint: 's1', provider_name: 'Studio box' },
      score_forecast: { ...READY_STAGE, on: false },
      culling_profile_filter: true,
    })
    api.cullingSwitches.mockResolvedValue({})
    renderPage()

    const row = await screen.findByTestId('set-aside-culling_profile')
    expect(within(row).getByText('Studio box is parked. Fix it in AI helpers, or turn the Decide profile off.')).toBeTruthy()
    expect(within(row).getByRole('link', { name: 'Fix in AI helpers' }).getAttribute('href')).toBe('/ai-helpers#task-culling_profile')
    fireEvent.click(within(row).getByRole('button', { name: 'Turn Decide profile off' }))
    await waitFor(() => expect(api.cullingSwitches).toHaveBeenCalledWith({ enabled: false }))
    expect(within(screen.getByTestId('set-aside-score_forecast')).getByText('Off')).toBeTruthy()
  })

  it('keeps the culling models in Providers and models, opened by a link to a stage row', async () => {
    api.status.mockResolvedValue(status())
    renderPage('/ai-helpers#stage-score_forecast')

    expect(await screen.findByText('culling models')).toBeTruthy()
    const off = await screen.findByTestId('set-aside-score_forecast')
    expect(within(off).getByRole('link', { name: 'Open Decide models' }).getAttribute('href')).toBe('/ai-helpers#stage-score_forecast')
  })

  it('folds the culling models away until opened', async () => {
    api.status.mockResolvedValue(status())
    renderPage()

    await screen.findByTestId('set-aside-score_forecast')
    expect(screen.queryByText('culling models')).toBeNull()
  })

  it('opened from Review and start, it leads back there', async () => {
    api.status.mockResolvedValue(status())
    renderPage('/ai-helpers?return=review-and-start')

    expect(await screen.findByText('Your Review and start choices are kept.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to Review and start' }).getAttribute('href')).toBe('/review-and-start')
  })
})
