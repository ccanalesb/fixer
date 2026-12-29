import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CullAPI, JobsAPI, CULL_LOCAL_SIGNALS_JOB_TYPE, type CullQualitySummary } from '../../../services/api'
import { deleteMatching } from '../../../data/cache'
import { QualityPanel } from '../QualityPanel'
import {
  CULL_BUCKET_BLURRED,
  CULL_BUCKET_DUPLICATES,
  CULL_BUCKET_SELECTED,
  CULL_CATEGORY_LABEL,
  CULL_MODE_ASSISTED,
  CULL_MODE_ASSISTED_HINT,
  CULL_MODE_AUTO,
  CULL_MODE_LABEL,
  CULL_MODE_MANUAL,
  CULL_MODE_MANUAL_HINT,
  CULL_QUALITY_CUTS,
  CULL_QUALITY_DUPLICATES,
  CULL_QUALITY_LAST_RUN,
  CULL_QUALITY_LAST_RUN_SELECTED,
  CULL_QUALITY_NO_RUN,
  CULL_QUALITY_RUN_ACTION,
  CULL_QUALITY_RUN_ASSISTED,
  CULL_QUALITY_RUN_MANUAL,
  CULL_QUALITY_RUN_QUEUED,
  CULL_QUALITY_RUN_SELECT_FIRST,
  CULL_TARGET_HINT,
  CULL_TARGET_LABEL,
  CULL_THRESHOLD_LABEL,
} from '../../../constants/strings'

const DEFAULT_PREFS = { cull_type: 'auto' as const, category: 'none' as const, ai_threshold: 'standard' as const, ai_threshold_c2t: 25 }

const summary: CullQualitySummary = {
  last_run: {
    run_id: 1,
    job_id: 'job-1',
    finished_at: '2026-01-01T00:00:00+00:00',
    total: 12,
    skipped: 0,
    median_lap: 300,
    blur_cut: 36,
    soft_cut: 62,
    duplicate_groups: 2,
    selected_count: 3,
    cull_type: 'auto',
    category: 'none',
  },
  prefs: DEFAULT_PREFS,
  counts: { selected: 3, highlights: 1, duplicates: 4, blurred: 2, closed_eyes: 0, maybe: 0, unrated: 2 },
}

describe('QualityPanel', () => {
  beforeEach(() => {
    deleteMatching(() => true)
    vi.restoreAllMocks()
  })

  it('shows the last run thresholds and the bucket counts', async () => {
    vi.spyOn(CullAPI, 'qualitySummary').mockResolvedValue(summary)
    render(<QualityPanel selection={[]} />)
    expect(await screen.findByText(CULL_QUALITY_LAST_RUN_SELECTED(3, 12))).toBeInTheDocument()
    expect(screen.getByText(CULL_QUALITY_CUTS(36, 62))).toBeInTheDocument()
    expect(screen.getByText(CULL_QUALITY_DUPLICATES(2))).toBeInTheDocument()
    expect(screen.getByText(CULL_BUCKET_SELECTED)).toBeInTheDocument()
    expect(screen.getByText(CULL_BUCKET_BLURRED)).toBeInTheDocument()
    expect(screen.getByText(CULL_BUCKET_DUPLICATES)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: CULL_QUALITY_RUN_SELECT_FIRST })).toBeDisabled()
  })

  it('says there is no run yet when the summary has none', async () => {
    vi.spyOn(CullAPI, 'qualitySummary').mockResolvedValue({
      last_run: null,
      prefs: DEFAULT_PREFS,
      counts: { selected: 0, highlights: 0, duplicates: 0, blurred: 0, closed_eyes: 0, maybe: 0, unrated: 0 },
    })
    render(<QualityPanel selection={[]} />)
    expect(await screen.findByText(CULL_QUALITY_NO_RUN)).toBeInTheDocument()
  })

  it('queues the Cull run over the selection and confirms it', async () => {
    vi.spyOn(CullAPI, 'qualitySummary').mockResolvedValue(summary)
    const create = vi.spyOn(JobsAPI, 'create').mockResolvedValue({} as never)
    render(<QualityPanel selection={['a', 'b']} />)
    const button = await screen.findByRole('button', { name: CULL_QUALITY_RUN_ACTION(2) })
    fireEvent.click(button)
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(CULL_LOCAL_SIGNALS_JOB_TYPE, { image_keys: ['a', 'b'] }),
    )
    expect(await screen.findByText(CULL_QUALITY_RUN_QUEUED)).toBeInTheDocument()
  })

  it('shows the mode, category, target and strictness controls in automated mode', async () => {
    vi.spyOn(CullAPI, 'qualitySummary').mockResolvedValue(summary)
    render(<QualityPanel selection={[]} />)
    expect(await screen.findByRole('group', { name: CULL_MODE_LABEL })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: CULL_MODE_AUTO })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText(CULL_CATEGORY_LABEL)).toHaveValue('none')
    expect(screen.getByLabelText(CULL_TARGET_LABEL)).toHaveValue('25')
    expect(screen.getByText(CULL_TARGET_HINT(25))).toBeInTheDocument()
    expect(screen.getByLabelText(CULL_THRESHOLD_LABEL)).toHaveValue('standard')
  })

  it('hides the target and strictness and explains assisted and manual modes', async () => {
    vi.spyOn(CullAPI, 'qualitySummary').mockResolvedValue(summary)
    const save = vi.spyOn(CullAPI, 'saveQualityPreferences').mockResolvedValue({ prefs: { ...DEFAULT_PREFS, cull_type: 'assisted' } })
    render(<QualityPanel selection={[]} />)
    fireEvent.click(await screen.findByRole('button', { name: CULL_MODE_ASSISTED }))
    await waitFor(() => expect(save).toHaveBeenCalledWith({ cull_type: 'assisted' }))
    expect(screen.getByText(CULL_MODE_ASSISTED_HINT)).toBeInTheDocument()
    expect(screen.queryByLabelText(CULL_TARGET_LABEL)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: CULL_MODE_MANUAL }))
    await waitFor(() => expect(save).toHaveBeenCalledWith({ cull_type: 'manual' }))
    expect(screen.getByText(CULL_MODE_MANUAL_HINT)).toBeInTheDocument()
    const run = screen.getByRole('button', { name: CULL_QUALITY_RUN_MANUAL })
    expect(run).toBeDisabled()
  })

  it('labels the run action for assisted mode and saves category, target and strictness changes', async () => {
    vi.spyOn(CullAPI, 'qualitySummary').mockResolvedValue({
      ...summary,
      prefs: { ...DEFAULT_PREFS, cull_type: 'assisted' },
    })
    const save = vi.spyOn(CullAPI, 'saveQualityPreferences').mockResolvedValue({ prefs: DEFAULT_PREFS })
    render(<QualityPanel selection={['a', 'b']} />)
    expect(await screen.findByRole('button', { name: CULL_QUALITY_RUN_ASSISTED(2) })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(CULL_CATEGORY_LABEL), { target: { value: 'weddings' } })
    await waitFor(() => expect(save).toHaveBeenCalledWith({ category: 'weddings' }))

    fireEvent.click(screen.getByRole('button', { name: CULL_MODE_AUTO }))
    fireEvent.change(screen.getByLabelText(CULL_TARGET_LABEL), { target: { value: '40' } })
    await waitFor(() => expect(save).toHaveBeenCalledWith({ ai_threshold_c2t: 40 }))
    expect(screen.getByText(CULL_TARGET_HINT(40))).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(CULL_THRESHOLD_LABEL), { target: { value: 'extreme' } })
    await waitFor(() => expect(save).toHaveBeenCalledWith({ ai_threshold: 'extreme' }))
  })

  it('keeps the chosen mode when saving it fails', async () => {
    vi.spyOn(CullAPI, 'qualitySummary').mockResolvedValue(summary)
    vi.spyOn(CullAPI, 'saveQualityPreferences').mockRejectedValue(new Error('offline'))
    render(<QualityPanel selection={[]} />)
    fireEvent.click(await screen.findByRole('button', { name: CULL_MODE_MANUAL }))
    expect(await screen.findByText('Could not save the Cull settings.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: CULL_MODE_AUTO })).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows the count checked for a non-automated run', async () => {
    vi.spyOn(CullAPI, 'qualitySummary').mockResolvedValue({
      ...summary,
      last_run: { ...summary.last_run!, selected_count: 0, cull_type: 'assisted' },
    })
    render(<QualityPanel selection={[]} />)
    expect(await screen.findByText(CULL_QUALITY_LAST_RUN(12))).toBeInTheDocument()
  })
})
