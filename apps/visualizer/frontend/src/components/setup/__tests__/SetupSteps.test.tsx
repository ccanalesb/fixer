import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Suspense } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { SetupSteps } from '../SetupSteps'
import { deleteMatching } from '../../../data/cache'
import {
  AiHelpersAPI,
  CullingModelsAPI,
  OnboardingAPI,
  ReviewAndStartAPI,
  type OnboardingView,
  type WorkPlan,
} from '../../../services/api'
import type { useFirstRunSetup } from '../../../hooks/useFirstRunSetup'
import {
  SETUP_AI_ADD_OWN,
  SETUP_AI_DECIDE_MODEL_ADD,
  SETUP_AI_NO_CULL_MODEL,
  SETUP_AI_WITHOUT_CULL,
  SETUP_ARCHIVE_TITLE,
  SETUP_EXAMPLE_FROM_YOUR_MODEL,
  SETUP_REVIEW_CHANGED,
  SETUP_SAVE_WITHOUT_RUNNING,
  SETUP_START,
  SETUP_STARTING_CRITERIA,
} from '../../../constants/strings'

vi.mock('../../ai-helpers/DescribeHelperCard', () => ({ DescribeHelperCard: () => <div>describe helper</div> }))
vi.mock('../../ai-helpers/OnlineConsentCard', () => ({ OnlineConsentCard: () => <div>consent</div> }))
vi.mock('../welcomeBack', () => ({ welcomeBackPending: () => true, markWelcomeBackSaid: () => {} }))
vi.mock('../../../pages/CriteriaPage', () => ({ CriteriaPage: () => <div>criteria editor</div> }))

const DECIDE_MODEL = {
  offered: true,
  status: 'not_added' as const,
  job_id: null,
  last_error: null,
  name: 'sensenova-decision-4b',
  repository: 'sensenova/SenseNova-Decision-4B-GGUF-Q4',
  source_url: 'https://huggingface.co/sensenova/SenseNova-Decision-4B-GGUF-Q4',
  licence: 'Apache-2.0',
  licence_url: 'https://www.apache.org/licenses/LICENSE-2.0',
  licence_terms: 'Commercial use allowed, with attribution and the license text.',
  download_mb: 3435,
  tools: '',
}

function view(over: Partial<NonNullable<OnboardingView['state']>> = {}, rest: Partial<OnboardingView> = {}): OnboardingView {
  return {
    state: {
      step: 'capabilities',
      capabilities: { cull: true, describe: true, score: true, rediscover: true },
      scope_choice: null,
      first_run_id: null,
      reopened: false,
      ...over,
    },
    active: true,
    decide_model: DECIDE_MODEL,
    changes: null,
    ...rest,
  }
}

const firstRun = {
  importRunning: true,
  importJob: { id: 'build', progress: 40, metadata: {} },
  catalog: { status: { catalogKind: 'folder', path: '/Photos', resolvedPath: '/Photos', photoCount: 20000 } },
} as unknown as ReturnType<typeof useFirstRunSetup>

const READY = { ready: true, message: null, repair: null, provider_id: null }
const plan = {
  photos: 120,
  ready: true,
  cull: { on: true, model: 'sensenova-decision-4b', profiles: [{ name: 'Default', version: 1 }], forecast: true, readiness: READY },
  describe: { chosen: true, model: { model: 'qwen2.5vl', provider_name: 'Ollama' }, readiness: READY },
  score: { chosen: true, perspectives: [{ name: 'Street' }], readiness: READY },
  estimate: { seconds: 600, basis: 'typical' },
} as unknown as WorkPlan

function setupTree(v: OnboardingView, setup: ReturnType<typeof useFirstRunSetup> = firstRun) {
  return (
    <MemoryRouter initialEntries={['/']}>
      <Suspense fallback="loading">
        <Routes>
          <Route path="/" element={<SetupSteps view={v} firstRun={setup} />} />
          <Route path="/activity/:id" element={<p>results page</p>} />
        </Routes>
      </Suspense>
    </MemoryRouter>
  )
}

function renderSetup(v: OnboardingView, setup?: ReturnType<typeof useFirstRunSetup>) {
  return render(setupTree(v, setup))
}

beforeEach(() => {
  vi.restoreAllMocks()
  deleteMatching(() => true)
  vi.spyOn(AiHelpersAPI, 'status').mockResolvedValue({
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
  } as never)
  vi.spyOn(CullingModelsAPI, 'usable').mockResolvedValue({
    culling_profile: { on: false, problem: null, model: null, endpoint: 'this_app', job_id: null, provider_name: null },
    score_forecast: { on: false, problem: null, model: null, endpoint: 'this_app', job_id: null, provider_name: null },
    culling_profile_filter: false,
  } as never)
  vi.spyOn(OnboardingAPI, 'scopes').mockResolvedValue({
    scopes: [
      { id: 'last_week', label: 'The last week', detail: 'Photos taken in the last seven days', photos: 120, scope: { kind: 'selection' } },
      { id: 'last_year', label: 'The last 12 months', detail: 'Photos taken in the last year', photos: 4000, scope: { kind: 'dates' } },
    ],
  } as never)
  vi.spyOn(OnboardingAPI, 'update').mockResolvedValue(view())
  vi.spyOn(ReviewAndStartAPI, 'current').mockResolvedValue({ request: {} as never, source: 'draft' } as never)
  vi.spyOn(ReviewAndStartAPI, 'plan').mockResolvedValue(plan)
})

describe('setup on Home', () => {
  it('shows each capability with an example, and the model’s own answer once it answered', async () => {
    vi.mocked(AiHelpersAPI.status).mockResolvedValue({
      describe: {
        provider_id: 'ollama',
        provider_name: 'Ollama',
        model: 'qwen2.5vl',
        where: 'local',
        enabled: true,
        needs_consent: false,
        reads_photos: true,
        last_test: { ok: true, layer: null, message: null, answer: 'A man walks past a lit mural at night.', image_key: 'k', tested_at: 'now' },
      },
      online_providers: [],
    } as never)
    renderSetup(view())

    expect(screen.getByText(SETUP_ARCHIVE_TITLE)).toBeInTheDocument()
    expect(screen.getByTestId('setup-example-score')).toHaveTextContent('Street · 8/10')
    await waitFor(() =>
      expect(screen.getByTestId('setup-example-describe')).toHaveTextContent('A man walks past a lit mural at night.'),
    )
    expect(screen.getByTestId('setup-example-describe')).toHaveTextContent(SETUP_EXAMPLE_FROM_YOUR_MODEL)

    fireEvent.click(screen.getByRole('checkbox', { name: 'Describe' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(OnboardingAPI.update).toHaveBeenCalledWith({
      capabilities: { cull: true, describe: false, score: true, rediscover: true },
      step: 'ai',
    })
  })

  it('offers the Decide model with its size, source and licence before anything downloads', async () => {
    const accept = vi.spyOn(OnboardingAPI, 'acceptDecideModel').mockResolvedValue(view({ step: 'ai' }))
    renderSetup(view({ step: 'ai' }))

    const offer = screen.getByTestId('setup-decide-model')
    expect(offer).toHaveTextContent('About 3435 MB')
    expect(within(offer).getByRole('link', { name: 'From sensenova/SenseNova-Decision-4B-GGUF-Q4 on Hugging Face.' })).toHaveAttribute(
      'href',
      'https://huggingface.co/sensenova/SenseNova-Decision-4B-GGUF-Q4',
    )
    expect(offer).toHaveTextContent('Licence Apache-2.0')
    expect(accept).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: SETUP_AI_DECIDE_MODEL_ADD }))
    expect(accept).toHaveBeenCalledTimes(1)
  })

  it('says there is no culling model Fixer can offer yet, and offers adding one’s own', async () => {
    renderSetup(view({ step: 'ai' }, { decide_model: { ...DECIDE_MODEL, offered: false } }))

    const card = screen.getByTestId('setup-no-cull-model')
    expect(card).toHaveTextContent(SETUP_AI_NO_CULL_MODEL)
    expect(within(card).getByRole('link', { name: SETUP_AI_ADD_OWN })).toHaveAttribute('href', '/ai-helpers#this-app')
    expect(screen.queryByTestId('setup-decide-model')).toBeNull()

    fireEvent.click(within(card).getByRole('button', { name: SETUP_AI_WITHOUT_CULL }))
    expect(OnboardingAPI.update).toHaveBeenCalledWith({
      capabilities: { cull: false, describe: true, score: true, rediscover: true },
    })
  })

  it('with Score unticked, says Continue waits for describing only', async () => {
    renderSetup(view({ step: 'ai', capabilities: { cull: false, describe: true, score: false, rediscover: false } }))
    expect(
      await screen.findByText('Continue unlocks when describing has a model that answers its test.'),
    ).toBeInTheDocument()
  })

  it('opens on the criteria step with the choices kept, says so, and that preparation continues', () => {
    renderSetup(view({ step: 'criteria', capabilities: { cull: true, describe: true, score: false, rediscover: false } }))

    expect(screen.getByText(/Welcome back\. Your choices are kept and you are on step 4\./)).toHaveTextContent(
      'Preparation is continuing from where it stopped',
    )
    expect(screen.getByText(SETUP_STARTING_CRITERIA)).toBeInTheDocument()
    expect(screen.getByText('criteria editor')).toBeInTheDocument()
    expect(screen.getByText('Set aside frames not worth your time · Describe')).toBeInTheDocument()
  })

  it('right after Import, on the first step after the archive, says nothing about coming back', () => {
    renderSetup(view())

    expect(screen.queryByText(/Welcome back/)).toBeNull()
  })

  it('on the first step after the archive, says preparation continues once it is known to have resumed', () => {
    const { rerender } = renderSetup(view())
    expect(screen.queryByText(/Welcome back/)).toBeNull()

    rerender(setupTree(view(), { ...firstRun, importResumed: true }))

    expect(screen.getByText(/Welcome back\. Your choices are kept and you are on step 2\./)).toHaveTextContent(
      'Preparation is continuing from where it stopped (40%).',
    )
  })

  it('starts the run from Review and start and opens its results page', async () => {
    vi.spyOn(OnboardingAPI, 'start').mockResolvedValue({ job: { id: 'run-7' } } as never)
    renderSetup(view({ step: 'review', scope_choice: 'last_week' }, { decide_model: { ...DECIDE_MODEL, status: 'preparing' } }))

    await waitFor(() => expect(screen.getByTestId('setup-review-photos')).toHaveTextContent('The last week · 120 photos'))
    expect(screen.getByTestId('setup-review-preparing')).toHaveTextContent('these 120 come first')
    expect(screen.getByTestId('setup-review-preparing')).toHaveTextContent('sensenova-decision-4b (setting aside waits for it')
    fireEvent.click(screen.getByRole('button', { name: SETUP_START }))
    expect(await screen.findByText('results page')).toBeInTheDocument()
  })

  it('with Describe only, Review and start says no criteria are used', async () => {
    vi.mocked(ReviewAndStartAPI.plan).mockResolvedValue({
      ...plan,
      cull: { ...plan.cull, on: false },
      score: { ...plan.score, chosen: false },
    } as WorkPlan)
    renderSetup(
      view({ step: 'review', scope_choice: 'last_week', capabilities: { cull: false, describe: true, score: false, rediscover: false } }),
    )
    const row = (await screen.findByText('Criteria')).closest('div') as HTMLElement
    await waitFor(() => expect(row).toHaveTextContent('None: describing does not use criteria.'))
  })

  it('reopened, leaves out the archive and marks what changed on Review and start', async () => {
    renderSetup(
      view(
        { step: 'review', scope_choice: 'last_week', reopened: true },
        { changes: { capabilities: false, ai: true, criteria: false, scope: false } },
      ),
    )

    expect(screen.queryByText(SETUP_ARCHIVE_TITLE)).toBeNull()
    expect(screen.queryByText(/Welcome back/)).toBeNull()
    await waitFor(() => expect(screen.getByTestId('setup-review-photos')).toHaveTextContent('120 photos'))
    const changed = screen.getAllByText(SETUP_REVIEW_CHANGED)
    expect(changed).toHaveLength(1)
    expect(changed[0]!.closest('dt')).toHaveTextContent('AI')
    expect(screen.getByRole('button', { name: SETUP_SAVE_WITHOUT_RUNNING })).toBeInTheDocument()
  })
})
