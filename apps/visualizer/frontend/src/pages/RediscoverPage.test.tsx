import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { RediscoverPage } from './RediscoverPage'
import { ConfigAPI, IdentityAPI, SystemAPI } from '../services/api'
import { deleteMatching } from '../data/cache'
import {
  EMPTY_MIRROR_RESPONSE,
  EMPTY_POST_NEXT_META,
} from '../__test-utils__/identityFixtures'
import {
  FIRST_RUN_GO_TO_SETUP,
  FIRST_RUN_REDISCOVER_EMPTY_HINT,
  REDISCOVER_PAGE_TITLE,
  WORTH_SHOWING_EMPTY,
  WORTH_SHOWING_TITLE,
  YOUR_STYLE_EMPTY,
  YOUR_STYLE_TITLE,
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

describe('RediscoverPage', () => {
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
    vi.spyOn(SystemAPI, 'insightsSummary').mockResolvedValue({
      first_catalog_import_completed: true,
      catalog_images: 10,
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
    vi.spyOn(IdentityAPI, 'getMirror').mockResolvedValue(EMPTY_MIRROR_RESPONSE)
    vi.spyOn(IdentityAPI, 'getSuggestions').mockResolvedValue({
      candidates: [],
      total: 0,
      meta: EMPTY_POST_NEXT_META,
      empty_state: null,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows Worth showing first, then Your style', async () => {
    render(
      <MemoryRouter>
        <RediscoverPage />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { level: 1, name: REDISCOVER_PAGE_TITLE })).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { level: 2, name: WORTH_SHOWING_TITLE }),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { level: 2, name: YOUR_STYLE_TITLE }),
    ).toBeInTheDocument()

    const body = document.body.innerHTML
    expect(body.indexOf(WORTH_SHOWING_TITLE) < body.indexOf(YOUR_STYLE_TITLE)).toBe(true)
  })

  it('points to setup when the library has no photos', async () => {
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
    vi.spyOn(SystemAPI, 'cachePipelineStatus').mockResolvedValue({
      catalog_sync: null,
      embed_catalog: null,
      stack_detect: null,
      catalog_similarity: null,
      catalog_cache_build: null,
    })

    render(
      <MemoryRouter>
        <RediscoverPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText(FIRST_RUN_REDISCOVER_EMPTY_HINT)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: FIRST_RUN_GO_TO_SETUP })).toBeInTheDocument()
    expect(screen.queryByText(YOUR_STYLE_EMPTY)).not.toBeInTheDocument()
  })

  it('shows empty-state copy when APIs return no data', async () => {
    render(
      <MemoryRouter>
        <RediscoverPage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText(YOUR_STYLE_EMPTY)).toBeInTheDocument()
    })
    await waitFor(() => {
      expect(screen.getByText(WORTH_SHOWING_EMPTY)).toBeInTheDocument()
    })
  })
})
