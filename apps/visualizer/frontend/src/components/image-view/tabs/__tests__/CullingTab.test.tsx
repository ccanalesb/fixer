import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { Suspense } from 'react'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { deleteMatching } from '../../../../data/cache'
import { useQuery } from '../../../../data'
import { cullingChanged, keys } from '../../../../data/keys'
import { MemoryRouter } from 'react-router-dom'
import { CullAPI, CullingModelsAPI, type CullReviewDetail, type FrameSubstanceResponse } from '../../../../services/api'
import { CullingTab } from '../CullingTab'

const mockGet = vi.fn()
const mockCreateOverride = vi.fn()
const mockDeleteOverride = vi.fn()

vi.mock('../../../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../services/api')>()
  const { cullingChanged } = await import('../../../../data/keys')
  return {
    ...actual,
    FrameSubstanceAPI: {
      get: (...args: unknown[]) => mockGet(...args),
      createOverride: async (...args: unknown[]) => {
        const result = await mockCreateOverride(...args)
        cullingChanged()
        return result
      },
      deleteOverride: async (...args: unknown[]) => {
        const result = await mockDeleteOverride(...args)
        cullingChanged()
        return result
      },
    },
  }
})

const KEY = '2024-01-01_photo.jpg'

function frame(overrides: Partial<FrameSubstanceResponse> = {}): FrameSubstanceResponse {
  return {
    image_key: KEY,
    has_detection_run: true,
    verdict: 'void',
    unknown_reason: null,
    detector_version: 'v1',
    judged_at: '2024-01-01T00:00:00+00:00',
    is_stale: false,
    has_override: false,
    flagged: true,
    instrument: { kind: 'pixel_detector', verdict: 'void', tier: 'A', advisory: false },
    restore_tier: 'A',
    ...overrides,
  }
}

function renderTab() {
  return render(
    <Suspense fallback={null}>
      <CullingTab imageKey={KEY} showVerdict={false} />
    </Suspense>,
  )
}

describe('CullingTab — frame substance', () => {
  beforeEach(() => {
    deleteMatching(() => true)
    mockGet.mockReset()
    mockCreateOverride.mockReset()
    mockDeleteOverride.mockReset()
  })

  afterEach(() => {
    cleanup()
    deleteMatching(() => true)
  })

  it('says when no detection run has judged the frame', async () => {
    mockGet.mockResolvedValue(
      frame({ has_detection_run: false, verdict: null, flagged: false, instrument: null, restore_tier: null }),
    )
    renderTab()
    expect(await screen.findByText(/Not judged yet/i)).toBeInTheDocument()
  })

  it('tells an unmounted share and a broken file apart', async () => {
    mockGet.mockResolvedValue(
      frame({ verdict: 'unknown', unknown_reason: 'cache_file_missing', flagged: false, instrument: null, restore_tier: null }),
    )
    const { unmount } = renderTab()
    expect(await screen.findByText(/mount the share/i)).toBeInTheDocument()
    unmount()
    deleteMatching(() => true)

    mockGet.mockResolvedValue(
      frame({ verdict: 'unknown', unknown_reason: 'decode_failed', flagged: false, instrument: null, restore_tier: null }),
    )
    renderTab()
    expect(await screen.findByText(/could not be decoded/i)).toBeInTheDocument()
  })

  it('never renders an unknown verdict as OK, even with no reason recorded', async () => {
    mockGet.mockResolvedValue(
      frame({ verdict: 'unknown', unknown_reason: null, flagged: false, instrument: null, restore_tier: null }),
    )
    renderTab()
    expect(await screen.findByText(/Not judged/i)).toBeInTheDocument()
    expect(screen.queryByText(/Judged OK/i)).not.toBeInTheDocument()
  })

  it('warns a Tier A restore needs a rescore, and a Tier B one does not', async () => {
    mockGet.mockResolvedValue(frame())
    const { unmount } = renderTab()
    expect(await screen.findByText(/next scoring run/i)).toBeInTheDocument()
    unmount()
    deleteMatching(() => true)

    mockGet.mockResolvedValue(
      frame({
        verdict: 'illegible',
        instrument: { kind: 'pixel_detector', verdict: 'illegible', tier: 'B', advisory: false },
        restore_tier: 'B',
      }),
    )
    renderTab()
    await screen.findByText(/illegible frame/i)
    expect(screen.queryByText(/next scoring run/i)).not.toBeInTheDocument()
  })

  it('labels the excusal channel as advisory', async () => {
    mockGet.mockResolvedValue(
      frame({
        verdict: 'ok',
        flagged: false,
        instrument: { kind: 'excusal_channel', verdict: null, tier: null, advisory: true },
        restore_tier: null,
      }),
    )
    renderTab()
    expect(await screen.findByText(/Advisory excusal hint/i)).toBeInTheDocument()
  })

  it('shows nothing when the detector judged the frame OK', async () => {
    mockGet.mockResolvedValue(frame({ verdict: 'ok', flagged: false, instrument: null, restore_tier: null }))
    const { container } = renderTab()
    await waitFor(() => expect(mockGet).toHaveBeenCalled())
    await waitFor(() => expect(container.textContent).toBe(''))
  })

  it('still shows an OK verdict judged against an older preview', async () => {
    mockGet.mockResolvedValue(
      frame({ verdict: 'ok', flagged: false, instrument: null, restore_tier: null, is_stale: true }),
    )
    renderTab()
    expect(await screen.findByText(/Judged OK/i)).toBeInTheDocument()
    expect(screen.getByText(/older preview/i)).toBeInTheDocument()
  })

  it('offers only the restore, and no way to mark the photo in Lightroom', async () => {
    mockGet.mockResolvedValue(frame())
    renderTab()
    await screen.findByRole('button', { name: /Restore to ranking/i })
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })

  it('calls the override API on restore', async () => {
    mockGet.mockResolvedValue(frame())
    mockCreateOverride.mockResolvedValue({ image_key: KEY, has_override: true })
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: /Restore to ranking/i }))
    await waitFor(() => expect(mockCreateOverride).toHaveBeenCalledWith(KEY))
  })

  it('refetches dashboard and identity queries after a frame-substance override', async () => {
    const mockDashboard = vi.fn().mockResolvedValue({ stats: null })
    const mockIdentity = vi.fn().mockResolvedValue({ mirror: null })
    mockGet.mockResolvedValue(frame())

    function Harness() {
      useQuery(keys.dashboard(), () => mockDashboard())
      useQuery(keys.identity.mirror(), () => mockIdentity())
      return <CullingTab imageKey={KEY} showVerdict={false} />
    }

    render(
      <Suspense fallback={null}>
        <Harness />
      </Suspense>,
    )
    await waitFor(() => expect(mockDashboard).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(mockIdentity).toHaveBeenCalledTimes(1))
    mockCreateOverride.mockResolvedValue({ image_key: KEY, has_override: true })
    fireEvent.click(await screen.findByRole('button', { name: /Restore to ranking/i }))
    await waitFor(() => expect(mockCreateOverride).toHaveBeenCalledWith(KEY))
    await waitFor(() => expect(mockDashboard).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(mockIdentity).toHaveBeenCalledTimes(2))
  })
})

describe('CullingTab — Keep in any AI state', () => {
  beforeEach(() => {
    deleteMatching(() => true)
    mockGet.mockReset()
    mockGet.mockResolvedValue(frame({ verdict: 'ok', flagged: false, restore_tier: null, instrument: null }))
    vi.spyOn(CullAPI, 'photoDetail').mockResolvedValue({
      image_key: KEY,
      filename: 'filtered-one.jpg',
      verdict: 'filtered',
      sent_by_hand: false,
      completion: 'none',
      needs_send_work: true,
      score_forecast: [],
      profile: { slug: '', name: '', level_sets: [] },
      user_actions: [],
      filtered_by: 'culling_profile',
      filtered_by_signal: null,
      score_forecast_p8: null,
      decision: 'set_aside',
      decided_by: 'culling_profile',
      decided_by_profile: 'Default culling profile',
      decided_by_signal: null,
      decided_by_signal_threshold: null,
      criterion: null,
      quality: null,
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    deleteMatching(() => true)
  })

  it('keeps the photo at once, without checking whether culling models can run', async () => {
    const usable = vi.spyOn(CullingModelsAPI, 'usable')
    const keep = vi.spyOn(CullAPI, 'keepPhotos').mockResolvedValue({ kept: [KEY], job_id: null, waiting_for_ai_helper: 1 })
    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <CullingTab imageKey={KEY} showVerdict />
        </Suspense>
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Keep' }))
    await waitFor(() => expect(keep).toHaveBeenCalledWith([KEY]))
    expect(usable).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('says the description waits when the run for it is waiting for an AI helper', async () => {
    const setAside = await CullAPI.photoDetail(KEY)
    vi.spyOn(CullAPI, 'keepPhotos').mockImplementation(async () => {
      vi.spyOn(CullAPI, 'photoDetail').mockResolvedValue({ ...setAside, decision: 'kept', decided_by: 'you' })
      cullingChanged()
      return { kept: [KEY], job_id: 'job-1', waiting_for_ai_helper: 1 }
    })
    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <CullingTab imageKey={KEY} showVerdict />
        </Suspense>
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Keep' }))

    const note = await screen.findByText(/Kept by you: Fixer will not mark it as rejected/)
    expect(note).toHaveTextContent('wait for an AI helper')
    expect(note).not.toHaveTextContent('Fixer is describing and scoring it')
  })
})

describe('CullingTab — set aside by a local signal', () => {
  beforeEach(() => {
    deleteMatching(() => true)
    mockGet.mockReset()
    mockGet.mockResolvedValue(frame({ verdict: 'ok', flagged: false, restore_tier: null, instrument: null }))
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    deleteMatching(() => true)
  })

  function renderWithSignal(signal: string, threshold: number) {
    vi.spyOn(CullAPI, 'photoDetail').mockResolvedValue({
      image_key: KEY,
      filename: 'soft-one.jpg',
      verdict: 'filtered',
      sent_by_hand: false,
      completion: 'none',
      needs_send_work: false,
      score_forecast: [],
      profile: { slug: '', name: '', level_sets: [] },
      user_actions: [],
      filtered_by: null,
      filtered_by_signal: `${signal}@v1`,
      score_forecast_p8: null,
      decision: 'set_aside',
      decided_by: 'signal',
      decided_by_profile: null,
      decided_by_signal: signal,
      decided_by_signal_threshold: threshold,
      criterion: null,
      quality: null,
    })
    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <CullingTab imageKey={KEY} showVerdict />
        </Suspense>
      </MemoryRouter>,
    )
  }

  it('names the signal and its cut instead of a culling profile', async () => {
    renderWithSignal('sharpness', 10)
    expect(await screen.findByText(/Sharpness: too blurred \(cut 10\)/)).toBeInTheDocument()
    expect(screen.queryByText(/Culling profile/)).not.toBeInTheDocument()
  })

  it('names the eye-state cut', async () => {
    renderWithSignal('eye state', 0.6)
    expect(await screen.findByText(/Eye state: eyes closed \(cut 0\.6\)/)).toBeInTheDocument()
  })

  it('names the Cull pick signal', async () => {
    renderWithSignal('cull-not-selected', 0)
    expect(await screen.findByText('Cull: not among the photos Cull picked')).toBeInTheDocument()
  })
})

describe('CullingTab — profile readings', () => {
  const dims = (levels: { level: number; fails: boolean; strong: boolean }[]) => [
    { slug: 'impact', name: 'Immediate impact', levels },
    { slug: 'structure', name: 'Visual structure', levels },
  ]

  function withProfile(level_sets: { id: string; dimensions: ReturnType<typeof dims> }[]) {
    vi.spyOn(CullAPI, 'photoDetail').mockResolvedValue({
      image_key: KEY,
      filename: 'photo.jpg',
      verdict: 'passed',
      sent_by_hand: false,
      completion: 'none',
      needs_send_work: false,
      score_forecast: [],
      profile: { slug: 'default', name: 'Default culling profile', level_sets },
      user_actions: [],
      filtered_by: null,
      filtered_by_signal: null,
      score_forecast_p8: null,
      decision: 'kept',
      decided_by: 'culling_profile',
      decided_by_profile: 'Default culling profile',
      decided_by_signal: null,
      decided_by_signal_threshold: null,
      criterion: null,
      quality: null,
    })
  }

  beforeEach(() => {
    deleteMatching(() => true)
    mockGet.mockReset()
    mockGet.mockResolvedValue(frame({ verdict: 'ok', flagged: false, restore_tier: null, instrument: null }))
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    deleteMatching(() => true)
  })

  function renderWithVerdict() {
    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <CullingTab imageKey={KEY} showVerdict />
        </Suspense>
      </MemoryRouter>,
    )
  }

  it('shows the level each question was answered at', async () => {
    withProfile([{ id: '7', dimensions: dims([{ level: 2, fails: true, strong: false }]) }])
    renderWithVerdict()
    expect(await screen.findByText('Profile readings')).toBeInTheDocument()
    expect(screen.getAllByText('2')).toHaveLength(2)
  })

  it('shows no table when no question has an answer', async () => {
    withProfile([{ id: '7', dimensions: dims([]) }])
    renderWithVerdict()
    expect(await screen.findByRole('button', { name: 'Set aside' })).toBeInTheDocument()
    expect(screen.queryByText('Profile readings')).not.toBeInTheDocument()
  })
})

describe('CullingTab — the Cull result record', () => {
  const quality = {
    image_key: KEY,
    bucket: 'selected' as const,
    score: 95.6,
    rating: 5,
    label: 'Green',
    keywords: ['selected'],
    flags: { blurred: false, soft: false, highlights: false, closedEyes: false },
    sharpness: 'sharp' as const,
    duplicate_group_id: null,
    duplicate_rank: null,
    duplicate_best: false,
    duplicate_group_size: null,
    reasons: [
      'score 95.6: sharpness 100, exposure 100, color 41.0',
      'selected: rank 8/38, top 25.0% target (10 of 38 eligible)',
    ],
    computed_at: '2026-01-01T00:00:00+00:00',
  }

  function renderWithQuality(q: CullReviewDetail['quality']) {
    vi.spyOn(CullAPI, 'photoDetail').mockResolvedValue({
      image_key: KEY,
      filename: 'kept-one.jpg',
      verdict: 'none',
      sent_by_hand: false,
      completion: 'none',
      needs_send_work: false,
      score_forecast: [],
      profile: { slug: '', name: '', level_sets: [] },
      user_actions: [],
      filtered_by: null,
      filtered_by_signal: null,
      score_forecast_p8: null,
      decision: 'not_checked',
      decided_by: null,
      decided_by_profile: null,
      decided_by_signal: null,
      decided_by_signal_threshold: null,
      criterion: null,
      quality: q,
    })
    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <CullingTab imageKey={KEY} showVerdict />
        </Suspense>
      </MemoryRouter>,
    )
  }

  beforeEach(() => {
    deleteMatching(() => true)
    mockGet.mockReset()
    mockGet.mockResolvedValue(frame({ verdict: 'ok', flagged: false, restore_tier: null, instrument: null }))
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    deleteMatching(() => true)
  })

  it('shows the pick, why the Cull pass made it, and the stars, label and keywords it maps to', async () => {
    renderWithQuality(quality)
    expect(await screen.findByText('Selected')).toBeInTheDocument()
    expect(screen.getByText('Why this result')).toBeInTheDocument()
    expect(screen.getByText('score 95.6: sharpness 100, exposure 100, color 41.0')).toBeInTheDocument()
    expect(screen.getByText('selected: rank 8/38, top 25.0% target (10 of 38 eligible)')).toBeInTheDocument()
    expect(screen.getByText('5★')).toBeInTheDocument()
    expect(screen.getByText('Green')).toBeInTheDocument()
    expect(screen.getByText('selected')).toBeInTheDocument()
    expect(screen.getByText(/Cull checked this photo/)).toBeInTheDocument()
  })

  it('says a checked photo got no pick when the run made none', async () => {
    renderWithQuality({ ...quality, bucket: null, reasons: ['score 81.2: sharpness 80, exposure 90, color 20.0'], rating: 0, label: null, keywords: [] })
    expect(await screen.findByText('Checked — no pick made')).toBeInTheDocument()
    expect(screen.queryByText('Why this result')).toBeInTheDocument()
  })

  it('shows no Cull result block for a photo the Cull pass never checked', async () => {
    renderWithQuality(null)
    expect(await screen.findByText('Not checked yet')).toBeInTheDocument()
    expect(screen.queryByText('Why this result')).not.toBeInTheDocument()
    expect(screen.queryByText('Checked — no pick made')).not.toBeInTheDocument()
  })
})
