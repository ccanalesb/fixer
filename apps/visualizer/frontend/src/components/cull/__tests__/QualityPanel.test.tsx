import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CullAPI, JobsAPI, CULL_LOCAL_SIGNALS_JOB_TYPE } from '../../../services/api'
import { deleteMatching } from '../../../data/cache'
import { QualityPanel } from '../QualityPanel'
import {
  CULL_BUCKET_BLURRED,
  CULL_BUCKET_DUPLICATES,
  CULL_BUCKET_SELECTED,
  CULL_QUALITY_CUTS,
  CULL_QUALITY_DUPLICATES,
  CULL_QUALITY_LAST_RUN,
  CULL_QUALITY_NO_RUN,
  CULL_QUALITY_RUN_ACTION,
  CULL_QUALITY_RUN_QUEUED,
  CULL_QUALITY_RUN_SELECT_FIRST,
} from '../../../constants/strings'

const summary = {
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
  },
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
    expect(await screen.findByText(CULL_QUALITY_LAST_RUN(12))).toBeInTheDocument()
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
})
