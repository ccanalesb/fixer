import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ReviewAndStartPage } from '../ReviewAndStartPage'
import type { WorkPlan, WorkRequest } from '../../services/api'
import {
  REVIEW_AND_START_AI_HELPERS_ROUTE,
  REVIEW_AND_START_DISCARD,
  REVIEW_AND_START_LEAD_DRAFT,
  REVIEW_AND_START_LEAD_SAME,
  RS_FIX_IN_AI_HELPERS,
  RS_FOLLOW_RUN,
  RS_START,
  RS_TURN_BACK_ON,
  runResultsRoute,
} from '../../constants/strings'

vi.mock('../../components/ui/ProviderModelSelect', () => ({ ProviderModelSelect: () => null }))
vi.mock('../../components/ui/WorkerSlider', () => ({ WorkerSlider: () => null }))

const FOLDER = '/Volumes/Photos/2026/Oct 24 Street'

const api = vi.hoisted(() => ({
  stored: null as unknown,
  storedSource: 'draft',
  last: null as unknown,
  plan: vi.fn(),
  start: vi.fn(),
  saveDraft: vi.fn(),
  updateProvider: vi.fn(),
}))

vi.mock('../../services/api', () => ({
  ReviewAndStartAPI: {
    current: async () =>
      api.stored
        ? { request: api.stored, source: api.storedSource }
        : { request: api.last, source: 'last' },
    saveDraft: async (r: unknown) => {
      api.saveDraft(r)
      api.stored = r
      return { request: r, source: 'draft' }
    },
    discardDraft: async () => {
      api.stored = null
      return { request: api.last, source: 'last' }
    },
    plan: (r: unknown) => api.plan(r),
    start: (r: unknown, stage: string) => api.start(r, stage),
    folders: async () => ({ folders: [{ path: FOLDER, label: 'Oct 24 Street', photos: 412 }] }),
  },
  PerspectivesAPI: { list: async () => [{ slug: 'street', display_name: 'Street' }] },
  ProvidersAPI: { update: (id: string, body: unknown) => api.updateProvider(id, body) },
}))

const folderRequest: WorkRequest = {
  scope: { kind: 'folder', folder: FOLDER, date_filter: null, image_keys: null, label: null },
  min_rating: null,
  describe: true,
  score: true,
  perspective_slugs: null,
  model: null,
  redo: { cull: false, describe: false, score: false },
  max_workers: 4,
  backfill_visual_tags: false,
}

const READY = { ready: true, message: null, repair: null, provider_id: null }
const model = { provider_id: 'local', provider_name: 'Local', model: 'small', for_this_run: false }

function planFor(over: Partial<WorkPlan> = {}): WorkPlan {
  return {
    photos: 412,
    cull: { on: false, profiles: [], choosable: [], combine: 'any', for_this_run: false, forecast: false, forecast_version: null, model: null, readiness: READY, reused: 0, new: 0, redecide_only: false, redecided: 0, answers_needed: 0, left: 0 },
    describe: { chosen: true, model, readiness: READY, reused: 100, new: 312 },
    score: { chosen: true, model, perspectives: [{ slug: 'street', name: 'Street' }], readiness: READY, reused: 50, new: 362 },
    ready: true,
    estimate: { seconds: 2 * 3600 + 30 * 60, basis: 'typical' },
    ...over,
  }
}

function Where() {
  const l = useLocation()
  return <span data-testid="where">{`${l.pathname}${l.search}${l.hash}`}</span>
}

function renderPage(initial = '/review-and-start') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <Where />
      <Routes>
        <Route path="/review-and-start" element={<ReviewAndStartPage />} />
        <Route path="/settings" element={<p>AI helpers</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  api.stored = null
  api.storedSource = 'draft'
  api.last = folderRequest
  api.plan.mockReset().mockResolvedValue(planFor())
  api.start.mockReset()
  api.saveDraft.mockReset()
  api.updateProvider.mockReset().mockResolvedValue({})
})

describe('Review and start', () => {
  it('a folder of 412 photos: what is already described or scored, what is new, the models and an estimate', async () => {
    renderPage()
    expect(await screen.findByTestId('rs-photo-count')).toHaveTextContent('412 photos')
    const describeLine = document.querySelector('[data-line="describe"]') as HTMLElement
    expect(within(describeLine).getByText('100 already described · 312 to describe')).toBeInTheDocument()
    expect(within(describeLine).getByText('small on Local')).toBeInTheDocument()
    const scoreLine = document.querySelector('[data-line="score"]') as HTMLElement
    expect(within(scoreLine).getByText('50 already scored · 362 to score')).toBeInTheDocument()
    expect(screen.getByTestId('rs-estimate')).toHaveTextContent('about 2.5 hours')
    expect(api.plan).toHaveBeenCalledWith(folderRequest)
    expect(screen.getByRole('button', { name: RS_START })).toBeEnabled()
  })

  it('a describe model that is not answering says so, and after AI helpers the request is intact', async () => {
    api.plan.mockResolvedValue(
      planFor({
        ready: false,
        describe: {
          chosen: true,
          model,
          reused: 100,
          new: 312,
          readiness: { ready: false, message: 'Local is not answering: connection refused', repair: 'ai_helpers', provider_id: null },
        },
      }),
    )
    const first = renderPage()
    const message = await screen.findByText('Local is not answering: connection refused')
    const describeLine = message.closest('[data-line="describe"]') as HTMLElement
    expect(describeLine).not.toBeNull()
    expect(screen.getByRole('button', { name: RS_START })).toBeDisabled()

    // A choice made before leaving.
    fireEvent.click(screen.getByLabelText('Score through perspectives'))
    fireEvent.click(within(describeLine).getByRole('button', { name: RS_FIX_IN_AI_HELPERS }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(REVIEW_AND_START_AI_HELPERS_ROUTE))
    const kept = { ...folderRequest, score: false }
    expect(api.saveDraft).toHaveBeenLastCalledWith(kept)
    first.unmount()

    // Back from AI helpers, with the model answering now.
    api.plan.mockResolvedValue(planFor())
    renderPage()
    expect(await screen.findByTestId('rs-photo-count')).toHaveTextContent('412 photos')
    expect(screen.getByLabelText('Score through perspectives')).not.toBeChecked()
    expect(api.plan).toHaveBeenLastCalledWith(kept)
  })

  it('a choice is kept as a draft once edits settle, so leaving and quitting keep it', async () => {
    renderPage()
    await screen.findByTestId('rs-photo-count')
    fireEvent.click(screen.getByLabelText('Describe'))
    await waitFor(() => expect(api.saveDraft).toHaveBeenCalledWith({ ...folderRequest, describe: false }))
    await waitFor(() => expect(api.plan).toHaveBeenLastCalledWith({ ...folderRequest, describe: false }))
  })

  it('photos Home offered open with the same choices as last time, and as you left them once changed', async () => {
    api.stored = { ...folderRequest, scope: { kind: 'all', folder: null, date_filter: null, image_keys: null, label: null } }
    api.storedSource = 'same_as_last'
    renderPage()
    expect(await screen.findByText(REVIEW_AND_START_LEAD_SAME)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: REVIEW_AND_START_DISCARD })).toBeNull()

    fireEvent.click(screen.getByLabelText('Describe'))
    expect(await screen.findByText(REVIEW_AND_START_LEAD_DRAFT)).toBeInTheDocument()
  })

  it('a provider that is turned off is turned back on in place, and the line is checked again', async () => {
    api.plan.mockResolvedValueOnce(
      planFor({
        ready: false,
        describe: {
          chosen: true,
          model,
          reused: 100,
          new: 312,
          readiness: { ready: false, message: 'Local is turned off.', repair: 'turn_provider_on', provider_id: 'local' },
        },
      }),
    )
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: RS_TURN_BACK_ON }))
    await waitFor(() => expect(api.updateProvider).toHaveBeenCalledWith('local', { enabled: true }))
    await waitFor(() => expect(screen.getByRole('button', { name: RS_START })).toBeEnabled())
    expect(screen.getByTestId('where')).toHaveTextContent('/review-and-start')
  })

  it('Start starts one run and leads to following it', async () => {
    api.start.mockResolvedValue({ job: { id: 'job-1', type: 'batch_analyze', status: 'pending' } })
    renderPage()
    await screen.findByTestId('rs-photo-count')
    fireEvent.click(screen.getByRole('button', { name: RS_START }))
    await waitFor(() => expect(api.start).toHaveBeenCalledWith(folderRequest, 'all'))
    expect(await screen.findByText('Started on 412 photos. You can leave this page.', { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: RS_FOLLOW_RUN })).toHaveAttribute('href', runResultsRoute('job-1'))
  })

  it('the set aside counts account for every photo: decided, to check, and left out of this run', async () => {
    api.plan.mockResolvedValue(planFor({ cull: { ...planFor().cull, on: true, reused: 1, new: 60, left: 7 } }))
    renderPage()
    const cullLine = (await screen.findByText(/already decided under these criteria/)).closest('[data-line="cull"]') as HTMLElement
    expect(
      within(cullLine).getByText('1 already decided under these criteria · 60 to check · 7 not checked by this run'),
    ).toBeInTheDocument()
  })

  it('names the culling criteria with the Forecast’s version, as Criteria does', async () => {
    api.plan.mockResolvedValue(
      planFor({
        cull: {
          ...planFor().cull,
          on: true,
          profiles: [{ slug: 'default', name: 'Default culling profile', version: 2 }],
          forecast: true,
          forecast_version: 3,
        },
      }),
    )
    renderPage()
    expect(await screen.findByText('Default culling profile v2 · Forecast v3')).toBeInTheDocument()
  })

  it('choosing only Weddings makes this run use that profile, and leaves Criteria as it is', async () => {
    const both = [
      { slug: 'street', name: 'Street', version: 1 },
      { slug: 'weddings', name: 'Weddings', version: 2 },
    ]
    const cull = {
      ...planFor().cull,
      on: true,
      profiles: both,
      choosable: both.map((p) => ({ ...p, active: true })),
    }
    api.plan.mockImplementation(async (r: WorkRequest) =>
      planFor({
        cull: r.culling_profiles
          ? { ...cull, profiles: both.filter((p) => r.culling_profiles!.includes(p.slug)), for_this_run: true }
          : cull,
      }),
    )
    renderPage()
    const choice = await screen.findByTestId('rs-profiles-for-run')
    expect(within(choice).getByRole('radio', { name: 'Set aside if any active profile says so' })).toBeChecked()
    fireEvent.click(within(choice).getByLabelText('Street v1 · active'))
    await waitFor(() => expect(api.plan).toHaveBeenLastCalledWith(expect.objectContaining({ culling_profiles: ['weddings'] })))
    await waitFor(() => expect(within(choice).getByLabelText('Weddings v2 · active')).toBeDisabled())
    expect(within(choice).queryByRole('radio')).toBeNull()
    fireEvent.click(within(choice).getByLabelText('Street v1 · active'))
    await waitFor(() => expect(api.plan).toHaveBeenLastCalledWith(expect.objectContaining({ culling_profiles: null })))
  })
})
