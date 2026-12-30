import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { Suspense } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { DashboardPage } from './DashboardPage'
import { deleteMatching } from '../data/cache'
import {
  ConfigAPI,
  IdentityAPI,
  JobsAPI,
  OnboardingAPI,
  ReviewAndStartAPI,
  SystemAPI,
} from '../services/api'
import {
  EMPTY_MIRROR_RESPONSE,
  EMPTY_POST_NEXT_META,
} from '../__test-utils__/identityFixtures'
import {
  FIRST_RUN_CHOOSE_FOLDER,
  FIRST_RUN_CHOOSE_LRCAT,
  FIRST_RUN_WELCOME_TITLE,
  INSIGHTS_KPI_SCORING_9_PLUS,
  INSIGHTS_PAGE_TITLE,
  INSIGHTS_SECTION_EXPLORE,
  WORTH_SHOWING_TITLE,
  YOUR_STYLE_TITLE,
  INSIGHTS_SECTION_NEXT_ACTIONS,
  INSIGHTS_SECTION_PERSPECTIVE_COVERAGE,
  INSIGHTS_FOOTER_TIMEZONE_FOLDER,
  SETUP_CAPABILITIES_TITLE,
} from '../constants/strings'

const completedImportPipeline = {
  catalog_sync: null,
  embed_catalog: null,
  stack_detect: null,
  catalog_similarity: null,
  catalog_cache_build: {
    job_id: 'done',
    type: 'catalog_cache_build',
    status: 'completed',
    created_at: '2026-01-01T00:00:00Z',
    started_at: '2026-01-01T00:00:01Z',
    completed_at: '2026-01-01T00:00:02Z',
    error: null,
  },
}

describe('DashboardPage', () => {
  beforeEach(() => {
    deleteMatching(() => true)
    vi.spyOn(ConfigAPI, 'getCatalog').mockResolvedValue({
      catalog_path: '/tmp/test.lrcat',
      resolved_path: '/tmp/test.lrcat',
      exists: true,
      catalog_kind: 'lightroom',
      photo_count: 0,
      folder_count: null,
      unreadable_directories: [],
      picker_available: false,
    })
    vi.spyOn(SystemAPI, 'cachePipelineStatus').mockResolvedValue(completedImportPipeline)
    vi.spyOn(SystemAPI, 'clipModel').mockResolvedValue({
      model_on_disk: true,
      cache_dir: '/tmp/clip',
    })
    vi.spyOn(SystemAPI, 'insightsSummary').mockResolvedValue({
      first_catalog_import_completed: true,
      catalog_images: 1,
      scoring_9_plus: 2,
      burst_stacks: 3,
      pending_stack_suggestions: 6,
      unscored_on_active_perspectives: 4,
      no_current_score: 5,
      frame_substance_flagged: 2,
      frame_substance_unknown: { never_judged: 10 },
      frame_substance_run: null,
      perspective_coverage: [
        {
          slug: 'framing',
          display_name: 'Framing',
          active: true,
          scored_images: 1,
        },
      ],
    })
    vi.spyOn(IdentityAPI, 'getSuggestions').mockResolvedValue({
      candidates: [],
      total: 0,
      meta: EMPTY_POST_NEXT_META,
      empty_state: null,
    })
    vi.spyOn(IdentityAPI, 'getMirror').mockResolvedValue(EMPTY_MIRROR_RESPONSE)
    vi.spyOn(ReviewAndStartAPI, 'newShoot').mockResolvedValue({ shoot: null })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders insights title and section headings, with Worth showing and Your style', async () => {
    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <DashboardPage />
        </Suspense>
      </MemoryRouter>,
    )

    expect(
      await screen.findByRole('heading', { level: 1, name: INSIGHTS_PAGE_TITLE }),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(IdentityAPI.getSuggestions).toHaveBeenCalled()
    })
    expect(SystemAPI.insightsSummary).toHaveBeenCalled()
    expect(screen.getByRole('link', { name: new RegExp(INSIGHTS_KPI_SCORING_9_PLUS) })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: WORTH_SHOWING_TITLE })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: YOUR_STYLE_TITLE })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: INSIGHTS_SECTION_NEXT_ACTIONS }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: INSIGHTS_SECTION_PERSPECTIVE_COVERAGE }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: INSIGHTS_SECTION_EXPLORE }),
    ).toBeInTheDocument()
  })

  it('shows setup’s steps instead while setup is under way', async () => {
    vi.spyOn(OnboardingAPI, 'get').mockResolvedValue({
      state: {
        step: 'capabilities',
        capabilities: { cull: false, describe: true, score: true, rediscover: true },
        scope_choice: null,
        first_run_id: null,
        reopened: false,
      },
      active: true,
      decide_model: {
        offered: true,
        status: 'not_added',
        job_id: null,
        last_error: null,
        name: 'sensenova-decision-4b',
        repository: 'sensenova/SenseNova-Decision-4B-GGUF-Q4',
        source_url: 'https://huggingface.co/sensenova/SenseNova-Decision-4B-GGUF-Q4',
        licence: 'Apache-2.0',
        licence_url: 'https://www.apache.org/licenses/LICENSE-2.0',
        licence_terms: 'Commercial use allowed.',
        download_mb: 3435,
        tools: '',
      },
      changes: null,
    })
    vi.spyOn(OnboardingAPI, 'scopes').mockResolvedValue({ scopes: [] })
    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <DashboardPage />
        </Suspense>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { level: 2, name: SETUP_CAPABILITIES_TITLE })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: INSIGHTS_PAGE_TITLE })).toBeNull()
  })

  it('offers the photos found on sync since the last run', async () => {
    vi.spyOn(ReviewAndStartAPI, 'newShoot').mockResolvedValue({
      shoot: {
        count: 412,
        when: 'Oct 24',
        first_date: '2026-10-24',
        last_date: '2026-10-24',
        folder: null,
        folder_name: null,
        found_at: '2026-10-25T08:00:00Z',
        label: '412 new photos from Oct 24',
      },
    })
    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <DashboardPage />
        </Suspense>
      </MemoryRouter>,
    )
    expect(
      await screen.findByRole('heading', { level: 2, name: '412 new photos from Oct 24. Review them?' }),
    ).toBeInTheDocument()
  })

  it('shows folder-specific capture-date copy in the footer on a folder catalog', async () => {
    vi.spyOn(ConfigAPI, 'getCatalog').mockResolvedValue({
      catalog_path: '/tmp/photos',
      resolved_path: '/tmp/photos',
      exists: true,
      catalog_kind: 'folder',
      photo_count: 10,
      folder_count: 2,
      unreadable_directories: [],
      picker_available: false,
    })

    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <DashboardPage />
        </Suspense>
      </MemoryRouter>,
    )

    expect(await screen.findByText(INSIGHTS_FOOTER_TIMEZONE_FOLDER)).toBeInTheDocument()
  })
})

describe('DashboardPage first-run setup', () => {
  beforeEach(() => {
    deleteMatching(() => true)
    deleteMatching(() => true)
    vi.spyOn(ConfigAPI, 'getCatalog').mockResolvedValue({
      catalog_path: '',
      resolved_path: '',
      exists: false,
      catalog_kind: 'lightroom',
      photo_count: null,
      folder_count: null,
      unreadable_directories: [],
      picker_available: true,
    })
    vi.spyOn(SystemAPI, 'cachePipelineStatus').mockResolvedValue({
      catalog_sync: null,
      embed_catalog: null,
      stack_detect: null,
      catalog_similarity: null,
      catalog_cache_build: null,
    })
    vi.spyOn(SystemAPI, 'clipModel').mockResolvedValue({
      model_on_disk: true,
      cache_dir: '/tmp/clip',
    })
    vi.spyOn(SystemAPI, 'insightsSummary').mockResolvedValue({
      first_catalog_import_completed: false,
      catalog_images: 0,
      scoring_9_plus: 0,
      burst_stacks: 0,
      pending_stack_suggestions: 0,
      unscored_on_active_perspectives: 0,
      no_current_score: 0,
      frame_substance_flagged: 0,
      frame_substance_unknown: { never_judged: 0 },
      frame_substance_run: null,
      perspective_coverage: [],
    })
    vi.spyOn(OnboardingAPI, 'get').mockRejectedValue(new Error('no setup in this library'))
    vi.spyOn(ReviewAndStartAPI, 'newShoot').mockResolvedValue({ shoot: null })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows the setup screen when no import has finished', async () => {
    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <DashboardPage />
        </Suspense>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: FIRST_RUN_WELCOME_TITLE })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: FIRST_RUN_CHOOSE_FOLDER })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: FIRST_RUN_CHOOSE_LRCAT })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: INSIGHTS_PAGE_TITLE })).not.toBeInTheDocument()
  })

  it('starts import on setup when navigated after switching to an empty catalog', async () => {
    vi.spyOn(ConfigAPI, 'getCatalog').mockResolvedValue({
      catalog_path: '/tmp/new.lrcat',
      resolved_path: '/tmp/new.lrcat',
      exists: true,
      catalog_kind: 'lightroom',
      photo_count: 50,
      folder_count: null,
      unreadable_directories: [],
      picker_available: true,
    })
    let insightsCalls = 0
    vi.spyOn(SystemAPI, 'insightsSummary').mockImplementation(() => {
      insightsCalls += 1
      return Promise.resolve({
        first_catalog_import_completed: insightsCalls >= 2 ? false : true,
        catalog_images: insightsCalls >= 2 ? 0 : 1000,
        scoring_9_plus: 0,
        burst_stacks: 0,
        pending_stack_suggestions: 0,
        unscored_on_active_perspectives: 0,
        no_current_score: 0,
        frame_substance_flagged: 0,
        frame_substance_unknown: { never_judged: 0 },
        frame_substance_run: null,
        perspective_coverage: [],
      })
    })
    const createSpy = vi.spyOn(JobsAPI, 'create').mockResolvedValue({
      id: 'import-job',
      type: 'catalog_cache_build',
      status: 'pending',
      progress: 0,
      created_at: '2026-01-01T00:00:00Z',
      started_at: null,
      completed_at: null,
      error: null,
      metadata: {},
      logs: [],
      logs_total: 0,
      warning_count: 0,
      error_count: 0,
    })

    render(
      <MemoryRouter initialEntries={[{ pathname: '/', state: { startCatalogImport: true } }]}>
        <Suspense fallback={null}>
          <DashboardPage />
        </Suspense>
      </MemoryRouter>,
    )

    // Setup returns only once the empty catalog's summary is fetched again, which a slow runner takes seconds to do.
    await screen.findByRole('heading', { name: FIRST_RUN_WELCOME_TITLE }, { timeout: 5000 })
    await waitFor(() => expect(createSpy).toHaveBeenCalledWith('catalog_cache_build', {}), { timeout: 5000 })
  })
})
