import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ThisAppCard } from '../ThisAppCard'
import { AppModelsAPI, type AppModel } from '../../../services/api'
import {
  APP_MODEL_ADD,
  APP_MODEL_ADD_BUTTON,
  APP_MODEL_ADD_COST_CONFIRM,
  APP_MODEL_CHOOSE,
  APP_MODEL_CONVERTING,
  APP_MODEL_INPUT_LABEL,
  APP_MODEL_MANUAL,
  APP_MODEL_MENU_LABEL,
  APP_MODEL_READY,
  APP_MODEL_REMOVE_ACTION,
  APP_MODEL_REMOVE_BLOCKED,
  APP_MODEL_REMOVE_CANCEL,
  APP_MODEL_REMOVE_CONFIRM,
  APP_MODEL_REMOVE_CONVERTING,
  APP_MODEL_REMOVE_DEPENDENTS,
  APP_MODEL_REMOVE_FILES,
  APP_MODEL_REMOVE_READD_SENSENOVA,
  APP_MODEL_REMOVE_STAGES,
  APP_MODEL_REMOVE_TITLE,
  APP_MODEL_VIEW_JOB,
  APP_MODELS_EMPTY,
  THIS_APP_CARD_TITLE,
  CULLING_MODELS_CANCEL,
  ACTIVITY_ROUTE,
  CULLING_PROFILE_STAGE,
  SCORE_FORECAST_STAGE,
} from '../../../constants/strings'
import type { Job } from '../../../types/job'

const socket = vi.hoisted(() => ({ onJobUpdated: null as null | ((job: Job) => void) }))
vi.mock('../../../hooks/useJobSocket', () => ({
  useJobSocket: (opts: { onJobUpdated?: (job: Job) => void }) => {
    socket.onJobUpdated = opts.onJobUpdated ?? null
    return { connected: true, socket: null, jobListRevision: 0, refreshJobList: () => {} }
  },
}))

let models: AppModel[]
let pickerAvailable: boolean

const ready = (name: string, source: string): AppModel => ({
  name,
  source,
  revision: null,
  status: 'ready',
  job_id: null,
  kind: 'onnx',
  vision_from: null,
  size_bytes: 0,
  dependents: [],
})

beforeEach(() => {
  vi.restoreAllMocks()
  socket.onJobUpdated = null
  models = []
  pickerAvailable = true
  vi.spyOn(AppModelsAPI, 'list').mockImplementation(async () => ({ models, picker_available: pickerAvailable }))
  vi.spyOn(AppModelsAPI, 'add').mockImplementation(async (source) => {
    models = [
      ...models,
      { name: 'culling-model', source, revision: null, status: 'converting', job_id: 'job-1', kind: null, vision_from: null, size_bytes: 0, dependents: [] },
    ]
    return { name: 'culling-model', job_id: 'job-1' }
  })
  vi.spyOn(AppModelsAPI, 'remove').mockImplementation(async (name) => {
    models = models.filter((m) => m.name !== name)
    return { deleted: true, cancelled_job: null, stages_cleared: [] }
  })
})

function renderCard(thisAppStages?: { culling_profile: string | null; score_forecast: string | null }) {
  return render(
    <MemoryRouter>
      <ThisAppCard
        cullingProfileUsesThisApp={false}
        scoreForecastUsesThisApp={false}
        {...(thisAppStages ? { thisAppStages } : {})}
      />
    </MemoryRouter>,
  )
}

const row = (name: string) => screen.getByText(name, { selector: '.text-sm.font-medium' }).closest('[data-model]') as HTMLElement

describe('ThisAppCard', () => {
  it('lists each installed model with Ready or Converting', async () => {
    models = [
      ready('culling-model', 'owner/vision-model'),
      {
        name: 'my-run-best',
        source: '/Users/me/my-run/best',
        revision: null,
        status: 'converting',
        job_id: 'job-7',
        kind: null,
        vision_from: null,
        size_bytes: 0,
        dependents: [],
      },
    ]
    renderCard()
    expect(await screen.findByText(THIS_APP_CARD_TITLE)).toBeInTheDocument()
    expect(within(row('culling-model')).getByText(APP_MODEL_READY)).toBeInTheDocument()
    expect(within(row('my-run-best')).getByText(APP_MODEL_CONVERTING)).toBeInTheDocument()
    expect(within(row('my-run-best')).getByRole('link', { name: APP_MODEL_VIEW_JOB })).toHaveAttribute(
      'href',
      ACTIVITY_ROUTE,
    )
  })

  it('says so when nothing is installed', async () => {
    renderCard()
    expect(await screen.findByText(APP_MODELS_EMPTY)).toBeInTheDocument()
  })

  it('adds a model from a typed Hugging Face id after confirming the cost', async () => {
    renderCard()
    fireEvent.click(await screen.findByText(APP_MODEL_MANUAL))
    fireEvent.change(screen.getByLabelText(APP_MODEL_INPUT_LABEL), { target: { value: 'owner/vision-model' } })
    fireEvent.click(screen.getByRole('button', { name: APP_MODEL_ADD_BUTTON }))
    fireEvent.click(await screen.findByRole('button', { name: APP_MODEL_ADD_COST_CONFIRM }))
    await waitFor(() => expect(AppModelsAPI.add).toHaveBeenCalledWith('owner/vision-model'))
    expect(await screen.findByText(APP_MODEL_CONVERTING)).toBeInTheDocument()
  })

  it('Choose… fills the folder from the backend dialog', async () => {
    vi.spyOn(AppModelsAPI, 'pick').mockResolvedValue({ path: '/Users/me/my-run/best' })
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: APP_MODEL_CHOOSE }))
    const addRow = screen.getByText(APP_MODEL_ADD).closest('[data-add]') as HTMLElement
    fireEvent.click(within(addRow).getAllByRole('button', { name: CULLING_MODELS_CANCEL })[0]!)
    expect(screen.queryByText('best')).not.toBeInTheDocument()
  })

  it('removes a model from its ⋯ menu after confirming what goes with it', async () => {
    models = [
      { ...ready('sensenova-decision-4b', 'sensenova/SenseNova-Decision-4B-GGUF-Q4'), kind: 'sensenova', size_bytes: 3.2 * 1024 ** 3 },
    ]
    renderCard({ culling_profile: 'sensenova-decision-4b', score_forecast: 'sensenova-decision-4b' })
    const modelRow = await screen.findByText('sensenova-decision-4b', { selector: '.text-sm.font-medium' })
    fireEvent.click(within(modelRow.closest('[data-model]') as HTMLElement).getByRole('button', { name: APP_MODEL_MENU_LABEL }))
    fireEvent.click(screen.getByRole('button', { name: APP_MODEL_REMOVE_ACTION }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(APP_MODEL_REMOVE_TITLE('sensenova-decision-4b'))).toBeInTheDocument()
    expect(within(dialog).getByText(APP_MODEL_REMOVE_STAGES([CULLING_PROFILE_STAGE, SCORE_FORECAST_STAGE], 'sensenova-decision-4b'))).toBeInTheDocument()
    expect(within(dialog).getByText(APP_MODEL_REMOVE_FILES('sensenova-decision-4b', '3.2 GB'))).toBeInTheDocument()
    expect(within(dialog).getByText(APP_MODEL_REMOVE_READD_SENSENOVA('3.2 GB'))).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: APP_MODEL_REMOVE_CONFIRM }))
    await waitFor(() => expect(AppModelsAPI.remove).toHaveBeenCalledWith('sensenova-decision-4b'))
    await waitFor(() => expect(screen.queryByText('sensenova-decision-4b', { selector: '.text-sm.font-medium' })).not.toBeInTheDocument())
  })

  it('Keep it closes the confirmation without removing anything', async () => {
    models = [ready('culling-model', 'owner/vision-model')]
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: APP_MODEL_MENU_LABEL }))
    fireEvent.click(screen.getByRole('button', { name: APP_MODEL_REMOVE_ACTION }))
    fireEvent.click(await screen.findByRole('button', { name: APP_MODEL_REMOVE_CANCEL }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(AppModelsAPI.remove).not.toHaveBeenCalled()
  })

  it('blocks removing a model another one reads its vision tower from', async () => {
    models = [
      { ...ready('culling-model', 'owner/vision-model'), dependents: ['forecast-model'] },
      { ...ready('forecast-model', '/somewhere/best'), vision_from: 'culling-model' },
    ]
    renderCard()
    fireEvent.click((await screen.findAllByRole('button', { name: APP_MODEL_MENU_LABEL }))[0]!)
    fireEvent.click(screen.getByRole('button', { name: APP_MODEL_REMOVE_ACTION }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(APP_MODEL_REMOVE_DEPENDENTS(['forecast-model'], 'culling-model'))).toBeInTheDocument()
    expect(within(dialog).getByText(APP_MODEL_REMOVE_BLOCKED('culling-model'))).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: APP_MODEL_REMOVE_CONFIRM })).toBeDisabled()
  })

  it('says removing a model that is still converting cancels its install job', async () => {
    models = [
      { name: 'my-run-best', source: '/Users/me/my-run/best', revision: null, status: 'converting', job_id: 'job-7', kind: null, vision_from: null, size_bytes: 0, dependents: [] },
    ]
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: APP_MODEL_MENU_LABEL }))
    fireEvent.click(screen.getByRole('button', { name: APP_MODEL_REMOVE_ACTION }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(APP_MODEL_REMOVE_CONVERTING)).toBeInTheDocument()
  })
})
