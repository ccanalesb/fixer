import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Suspense } from 'react'
import { DecidePage } from './DecidePage'
import { deleteMatching } from '../data/cache'
import { ConfigAPI, CullAPI, CullingProfilesAPI, SystemAPI } from '../services/api'
import {
  FIRST_RUN_GO_TO_SETUP,
  FIRST_RUN_PHOTOS_EMPTY_HINT,
  FIRST_RUN_READING_CATALOG,
  FIRST_RUN_SEE_PROGRESS,
  PHOTOS_FILTER_DECISION,
} from '../constants/strings'

const EMPTY_PIPELINE = {
  catalog_sync: null,
  embed_catalog: null,
  stack_detect: null,
  catalog_similarity: null,
  catalog_cache_build: null,
}

function renderPhotos() {
  return render(
    <MemoryRouter>
      <Suspense fallback={null}>
        <DecidePage />
      </Suspense>
    </MemoryRouter>,
  )
}

describe('DecidePage first-run states', () => {
  beforeEach(() => {
    deleteMatching(() => true)
    vi.spyOn(ConfigAPI, 'getCatalog').mockResolvedValue({
      catalog_path: '',
      resolved_path: '',
      exists: false,
      catalog_kind: 'lightroom',
      photo_count: null,
      folder_count: null,
      unreadable_directories: [],
      picker_available: false,
    })
    vi.spyOn(SystemAPI, 'cachePipelineStatus').mockResolvedValue(EMPTY_PIPELINE)
    vi.spyOn(CullingProfilesAPI, 'getPipeline').mockResolvedValue({
      version: 1,
      config: {
        culling_profiles_enabled: true,
        culling_profiles_filter_enabled: true,
        culling_profiles: [],
        score_forecast: { enabled: true, threshold: 0.111, high_from_level: 8, excused_at: 0.5 },
        local_signals: [],
      },
    })
    vi.spyOn(CullAPI, 'summary').mockResolvedValue({
      not_passed_count: 3,
      sent_manually_count: 0,
      tab_counts: { all: 3, culling_profile: 2, score_forecast: 1 },
      last_checked_at: null,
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

  it('shows the empty library prompt before import', async () => {
    renderPhotos()
    expect(await screen.findByText(FIRST_RUN_PHOTOS_EMPTY_HINT)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: FIRST_RUN_GO_TO_SETUP })).toHaveAttribute('href', '/')
    expect(screen.queryByText(PHOTOS_FILTER_DECISION)).not.toBeInTheDocument()
  })

  it('shows reading copy while sync runs on an empty library', async () => {
    vi.spyOn(SystemAPI, 'cachePipelineStatus').mockResolvedValue({
      ...EMPTY_PIPELINE,
      catalog_cache_build: {
        job_id: 'job-1',
        type: 'catalog_cache_build',
        status: 'running',
        created_at: '2026-01-01T00:00:00Z',
        started_at: '2026-01-01T00:00:01Z',
        completed_at: null,
        error: null,
      },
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
    const { JobsAPI } = await import('../services/api')
    vi.spyOn(JobsAPI, 'get').mockResolvedValue({
      id: 'job-1',
      type: 'catalog_cache_build',
      status: 'running',
      progress: 10,
      current_step: 'Catalog sync',
      logs: [],
      logs_total: 0,
      warning_count: 0,
      error_count: 0,
      created_at: '2026-01-01T00:00:00Z',
      metadata: {},
    })

    renderPhotos()
    expect(await screen.findByText(FIRST_RUN_READING_CATALOG)).toBeInTheDocument()
  })

  it('shows the grid with a setup link after sync while import continues', async () => {
    vi.spyOn(SystemAPI, 'insightsSummary').mockResolvedValue({
      first_catalog_import_completed: false,
      catalog_images: 42,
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
    vi.spyOn(SystemAPI, 'cachePipelineStatus').mockResolvedValue({
      ...EMPTY_PIPELINE,
      catalog_cache_build: {
        job_id: 'job-2',
        type: 'catalog_cache_build',
        status: 'running',
        created_at: '2026-01-01T00:00:00Z',
        started_at: '2026-01-01T00:00:01Z',
        completed_at: null,
        error: null,
      },
    })
    const { JobsAPI, ImagesAPI, PerspectivesAPI } = await import('../services/api')
    vi.spyOn(JobsAPI, 'get').mockResolvedValue({
      id: 'job-2',
      type: 'catalog_cache_build',
      status: 'running',
      progress: 40,
      current_step: '[embed] Embedded 1/42',
      logs: [],
      logs_total: 0,
      warning_count: 0,
      error_count: 0,
      created_at: '2026-01-01T00:00:00Z',
      metadata: {},
    })
    vi.spyOn(ImagesAPI, 'listCatalog').mockResolvedValue({ images: [], total: 0 })
    vi.spyOn(ImagesAPI, 'getCatalogMonths').mockResolvedValue({ months: [] })
    vi.spyOn(PerspectivesAPI, 'list').mockResolvedValue([])

    renderPhotos()
    await waitFor(() => {
      expect(screen.getAllByText(PHOTOS_FILTER_DECISION).length).toBeGreaterThan(0)
    })
    await waitFor(() => {
      expect(screen.getByRole('link', { name: FIRST_RUN_SEE_PROGRESS })).toHaveAttribute('href', '/')
    })
  })
})
