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
  ReviewAndStartAPI,
  SystemAPI,
} from '../services/api'
import {
  EMPTY_BEST_PHOTOS_META,
} from '../__test-utils__/identityFixtures'
import {
  FIRST_RUN_CHOOSE_FOLDER,
  FIRST_RUN_CHOOSE_LRCAT,
  FIRST_RUN_WELCOME_TITLE,
  INSIGHTS_KPI_SCORING_9_PLUS,
  INSIGHTS_PAGE_TITLE,
  INSIGHTS_SECTION_EXPLORE,
  INSIGHTS_SECTION_HIGHLIGHTS,
  INSIGHTS_SECTION_NEXT_ACTIONS,
  INSIGHTS_SECTION_PERSPECTIVE_COVERAGE,
  INSIGHTS_FOOTER_TIMEZONE_FOLDER,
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
    vi.spyOn(ReviewAndStartAPI, 'newShoot').mockResolvedValue({ shoot: null })
    vi.spyOn(IdentityAPI, 'getBestPhotos').mockImplementation(() =>
      Promise.resolve({
        items: [],
        total: 0,
        meta: EMPTY_BEST_PHOTOS_META,
      }),
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders insights title and section headings', async () => {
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
      expect(screen.getByRole('tab', { name: 'Unposted' })).toBeInTheDocument()
    })
    expect(screen.getByRole('tab', { name: 'Posted' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'All' })).toBeInTheDocument()
    expect(IdentityAPI.getBestPhotos).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 8, posted: false }),
    )
    expect(IdentityAPI.getBestPhotos).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 8, posted: true }),
    )
    expect(IdentityAPI.getBestPhotos).toHaveBeenCalledWith({ limit: 8 })
    expect(SystemAPI.insightsSummary).toHaveBeenCalled()
    expect(screen.getByRole('link', { name: new RegExp(INSIGHTS_KPI_SCORING_9_PLUS) })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: INSIGHTS_SECTION_HIGHLIGHTS }),
    ).toBeInTheDocument()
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

    await screen.findByRole('heading', { name: FIRST_RUN_WELCOME_TITLE })
    await waitFor(() => expect(createSpy).toHaveBeenCalledWith('catalog_cache_build', {}))
  })
})
