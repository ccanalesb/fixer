import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import {
  ConfigAPI,
  CullAPI,
  DescriptionsAPI,
  FrameSubstanceAPI,
  ImagesAPI,
  LrWritebackAPI,
  PerspectivesAPI,
  ProvidersAPI,
  ScoresAPI,
  type CullReviewDetail,
  type ImageDetailResponse,
  type LrWritebackPhotoDetailResponse,
  type LrWritebackSettingsResponse,
} from '../../../services/api'
import { ImageDetailModal } from '../../image-view/ImageDetailModal'
import { modalPropsFor } from '../../image-view/modalView'
import {
  CULL_SCORE_FORECAST,
  DECISION_DESCRIPTION_WAITS,
  DECISION_KEEP,
  DECISION_KEPT_BY_YOU,
  DECISION_KEPT_BY_YOU_NOTE,
  DECISION_OVERRULE_HINT,
  DECISION_REASON_FORECAST,
  DECISION_SET_ASIDE_ACTION,
  DECISION_SET_ASIDE_BY_YOU_NOTE,
  KEEP_REMOVE_REJECT,
  SCORE_FORECAST_DOES_NOT_APPLY,
  WRITE_PREVIEW_CONFIRM,
  WRITE_PREVIEW_REJECT_REMOVED,
} from '../../../constants/strings'
import { deleteMatching } from '../../../data/cache'
import { cullingChanged } from '../../../data'

const KEY = 'photo-one'

const IMAGE = {
  image_type: 'catalog',
  key: KEY,
  filename: 'photo-one.jpg',
  rating: 3,
  identity_aggregate_score: null,
  identity_perspectives_covered: 0,
  identity_eligible: false,
  identity_per_perspective: [],
  ai_analyzed: false,
  description_summary: null,
} as ImageDetailResponse

function detail(overrides: Partial<CullReviewDetail>): CullReviewDetail {
  return {
    image_key: KEY,
    filename: 'photo-one.jpg',
    verdict: 'passed',
    sent_by_hand: false,
    completion: 'none',
    needs_send_work: false,
    score_forecast: [],
    profile: { slug: '', name: '', level_sets: [] },
    user_actions: [],
    filtered_by: null,
    filtered_by_signal: null,
    score_forecast_p8: null,
    decision: 'kept',
    decided_by: 'fixer',
    decided_by_profile: null,
    decided_by_signal: null,
    decided_by_signal_threshold: null,
    criterion: null,
    quality: null,
    ...overrides,
  }
}

const FORECAST_SET_ASIDE = detail({
  verdict: 'filtered',
  filtered_by: 'score_forecast',
  needs_send_work: true,
  decision: 'set_aside',
  decided_by: 'score_forecast',
  criterion: {
    kind: 'score_forecast',
    subject: 'forecast',
    name: null,
    version: 3,
    is_current: false,
    questions: [{ name: 'Street', text: 'How likely is this frame to reach 8 as street photography?' }],
  },
})

const WRITEBACK_SETTINGS: LrWritebackSettingsResponse = {
  write_stars: false,
  write_reject: true,
  stars_profile_slug: null,
  active_profile_slugs: ['default'],
  active_profiles: [{ slug: 'default', name: 'Default culling profile' }],
  catalog_kind: 'lightroom',
  catalog_path: '/cat.lrcat',
  catalog_write_available: true,
  catalog_write_unavailable_reason: null,
  counts: { stars: { pending: 0, written: 0, skipped: 0 }, reject: { pending: 0, written: 1, skipped: 0 } },
}

const FIXER_REJECT: LrWritebackPhotoDetailResponse = {
  image_key: KEY,
  rating: { live: null, app_wrote: false, before_label: null, undo_available: false, user_changed: false },
  flag: { live_pick: -1, app_wrote_reject: true, undo_available: true, user_changed: false },
  keywords: ['lrt-auto-reject'],
  strong_dimensions_line: null,
  written_at: '2026-10-24T18:51:00',
  written_file_label: null,
  user_changed_message: null,
  written_by: { stars: null, reject: { id: 'run-1', name: 'Street 4', type: 'batch_analyze' } },
}

function openPhoto() {
  return render(
    <MemoryRouter>
      <ImageDetailModal imageKey={KEY} {...modalPropsFor('catalog')} onClose={() => {}} />
    </MemoryRouter>,
  )
}

describe('A photo opened from Photos: its decision, Keep and Set aside', () => {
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
    vi.spyOn(ImagesAPI, 'getImageDetail').mockResolvedValue(IMAGE)
    vi.spyOn(CullAPI, 'photoDetail')
    vi.spyOn(ProvidersAPI, 'getDefaults').mockResolvedValue({
      description: { provider: null, model: null },
    } as unknown as Awaited<ReturnType<typeof ProvidersAPI.getDefaults>>)
    vi.spyOn(PerspectivesAPI, 'list').mockResolvedValue([])
    vi.spyOn(ScoresAPI, 'getCurrent').mockResolvedValue({
      current: [],
    } as unknown as Awaited<ReturnType<typeof ScoresAPI.getCurrent>>)
    vi.spyOn(ScoresAPI, 'getHistory').mockResolvedValue({
      history: [],
    } as unknown as Awaited<ReturnType<typeof ScoresAPI.getHistory>>)
    vi.spyOn(DescriptionsAPI, 'get').mockResolvedValue({ description: null } as Awaited<
      ReturnType<typeof DescriptionsAPI.get>
    >)
    vi.spyOn(LrWritebackAPI, 'getSettings').mockResolvedValue({ ...WRITEBACK_SETTINGS, write_reject: false })
    vi.spyOn(FrameSubstanceAPI, 'get').mockResolvedValue({
      image_key: KEY,
      has_detection_run: false,
      verdict: null,
      unknown_reason: null,
      detector_version: null,
      judged_at: null,
      is_stale: false,
      has_override: false,
      flagged: false,
      instrument: null,
      restore_tier: null,
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('reads why the Forecast set it aside, and one action opens the version that decided it', async () => {
    vi.mocked(CullAPI.photoDetail).mockResolvedValue(FORECAST_SET_ASIDE)
    openPhoto()

    expect(await screen.findByText(DECISION_REASON_FORECAST)).toBeInTheDocument()
    expect(DECISION_REASON_FORECAST).toContain('predicted not to reach 8 on any perspective')
    expect(screen.queryByText('How likely is this frame to reach 8 as street photography?')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Open Forecast v3' }))
    const version = screen.getByRole('region', { name: 'Forecast v3' })
    expect(version).toHaveTextContent('Street')
    expect(version).toHaveTextContent('How likely is this frame to reach 8 as street photography?')
    expect(version).toHaveTextContent('earlier version')
  })

  it('offers Keep and Set aside in any AI state, and no Agree or Send to scoring', async () => {
    vi.mocked(CullAPI.photoDetail).mockResolvedValue(FORECAST_SET_ASIDE)
    openPhoto()

    expect(await screen.findByRole('button', { name: DECISION_KEEP })).toBeEnabled()
    expect(screen.getByRole('button', { name: DECISION_SET_ASIDE_ACTION })).toBeEnabled()
    expect(screen.getByText(DECISION_OVERRULE_HINT)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /agree/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /send to/i })).not.toBeInTheDocument()
  })

  it('keeps a set-aside photo in one action and shows it kept by you', async () => {
    vi.mocked(CullAPI.photoDetail).mockResolvedValue(FORECAST_SET_ASIDE)
    const keep = vi.spyOn(CullAPI, 'keepPhotos').mockImplementation(async () => {
      vi.mocked(CullAPI.photoDetail).mockResolvedValue(
        detail({ ...FORECAST_SET_ASIDE, verdict: 'passed', decision: 'kept', decided_by: 'you', criterion: null }),
      )
      cullingChanged()
      return { kept: [KEY], job_id: null, waiting_for_ai_helper: 1 }
    })
    openPhoto()

    fireEvent.click(await screen.findByRole('button', { name: DECISION_KEEP }))
    await waitFor(() => expect(keep).toHaveBeenCalledWith([KEY]))
    expect(await screen.findByText(DECISION_KEPT_BY_YOU_NOTE, { exact: false })).toBeInTheDocument()
    expect(screen.getAllByText(DECISION_KEPT_BY_YOU).length).toBeGreaterThan(0)
    expect(screen.getByText(DECISION_DESCRIPTION_WAITS, { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: DECISION_KEEP })).toBeDisabled()
  })

  it('a photo you kept that still has the reject Fixer wrote offers to remove it, only through a preview', async () => {
    vi.mocked(CullAPI.photoDetail).mockResolvedValue(detail({ decision: 'kept', decided_by: 'you', verdict: 'passed' }))
    vi.mocked(LrWritebackAPI.getSettings).mockResolvedValue(WRITEBACK_SETTINGS)
    vi.spyOn(LrWritebackAPI, 'getPhoto').mockResolvedValue(FIXER_REJECT)
    const preview = vi.spyOn(LrWritebackAPI, 'preview').mockResolvedValue({
      catalog_kind: 'lightroom',
      kinds: ['reject'],
      photos: 1,
      changed: 1,
      stars: 0,
      stars_removed: 0,
      reject: 0,
      reject_set_aside_by_you: 0,
      reject_removed: 1,
      not_found: 0,
      protected_count: 0,
      protected: [],
      sample: [],
      live_read_error: null,
    })
    const write = vi.spyOn(LrWritebackAPI, 'write').mockResolvedValue({ job_id: 'w1' })
    openPhoto()

    fireEvent.click(await screen.findByRole('button', { name: KEEP_REMOVE_REJECT }))
    expect(await screen.findByText(WRITE_PREVIEW_REJECT_REMOVED(1))).toBeInTheDocument()
    expect(preview).toHaveBeenCalledWith({ image_keys: [KEY], kinds: ['reject'] })
    expect(write).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: WRITE_PREVIEW_CONFIRM(1) }))
    await waitFor(() => expect(write).toHaveBeenCalledWith({ image_keys: [KEY], kinds: ['reject'] }))
  })

  it('sets a kept photo aside, writing nothing to Lightroom', async () => {
    vi.mocked(CullAPI.photoDetail).mockResolvedValue(detail({ decision: 'set_aside', decided_by: 'you', verdict: 'filtered' }))
    openPhoto()

    expect(await screen.findByText(DECISION_SET_ASIDE_BY_YOU_NOTE)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: DECISION_SET_ASIDE_ACTION })).toBeDisabled()
    expect(screen.getByRole('button', { name: DECISION_KEEP })).toBeEnabled()
  })

  it('shows what a kept photo rests on: profile answers and score forecast', async () => {
    vi.mocked(CullAPI.photoDetail).mockResolvedValue(
      detail({
        score_forecast: [
          { name: 'Natural framing device', p8: 0.1704, excused: false },
          { name: 'Clean composition', p8: 0.0208, excused: false },
          { name: 'Framing', p8: null, excused: true },
        ],
        profile: {
          slug: 'default',
          name: 'Default culling profile',
          level_sets: [
            {
              id: '10',
              dimensions: [
                { slug: 'impact', name: 'Immediate impact', levels: [{ level: 10, fails: false, strong: true }] },
                { slug: 'structure', name: 'Visual structure', levels: [{ level: 1, fails: true, strong: false }] },
              ],
            },
          ],
        },
        score_forecast_p8: 0.1704,
      }),
    )
    openPhoto()

    expect(await screen.findByText('Default culling profile')).toBeInTheDocument()
    expect(screen.getByText('10 levels')).toBeInTheDocument()
    expect(screen.getByText(CULL_SCORE_FORECAST)).toBeInTheDocument()
    expect(screen.getByText('17.0%').parentElement).toHaveClass('font-semibold')
    expect(screen.getByText('Framing').parentElement).toHaveTextContent(SCORE_FORECAST_DOES_NOT_APPLY)
  })

  it('names the aspects a culling profile found low', async () => {
    vi.mocked(CullAPI.photoDetail).mockResolvedValue(
      detail({
        verdict: 'filtered',
        filtered_by: 'culling_profile',
        decision: 'set_aside',
        decided_by: 'culling_profile',
        decided_by_profile: 'Street',
        profile: {
          slug: 'street',
          name: 'Street',
          level_sets: [
            {
              id: '7',
              dimensions: [
                { slug: 'tension', name: 'Point of tension', levels: [{ level: 1, fails: true, strong: false }] },
                { slug: 'impact', name: 'Immediate impact', levels: [{ level: 6, fails: false, strong: false }] },
              ],
            },
          ],
        },
      }),
    )
    openPhoto()

    expect(await screen.findByText('Decide profile “Street”: low on Point of tension')).toBeInTheDocument()
  })
})
