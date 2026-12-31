import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CullAPI, CullingProfilesAPI } from '../../../services/api'
import { deleteMatching } from '../../../data/cache'
import { DecidePanel } from '../DecidePanel'
import {
  DECIDE_PANEL_CULL,
  DECIDE_PANEL_CULL_PICK,
  DECIDE_PANEL_CULL_PICK_SUB,
} from '../../../constants/strings'

const PIPELINE = {
  version: 4,
  config: {
    culling_profiles_enabled: false,
    culling_profiles_filter_enabled: true,
    culling_profiles: [],
    score_forecast: { enabled: false, threshold: 0.45, high_from_level: 8, excused_at: 0.5 },
    local_signals: [
      { id: 'sharpness', enabled: false, threshold: 10 },
      { id: 'faces+pose', enabled: false, threshold: 30 },
      { id: 'eye state', enabled: false, threshold: 0.5 },
      { id: 'cull-not-selected', enabled: false },
    ],
  },
}

function renderPanel() {
  return render(<DecidePanel />)
}

describe('DecidePanel Cull pick switch', () => {
  beforeEach(() => {
    deleteMatching(() => true)
    vi.restoreAllMocks()
    vi.spyOn(CullingProfilesAPI, 'getPipeline').mockResolvedValue(PIPELINE)
    vi.spyOn(CullAPI, 'summary').mockResolvedValue({
      not_passed_count: 0,
      sent_manually_count: 0,
      tab_counts: { all: 0, culling_profile: 0, score_forecast: 0 },
      last_checked_at: null,
    })
  })

  it('shows one Cull row with Only what Cull picked off by default', async () => {
    renderPanel()
    const pick = await screen.findByRole('checkbox', { name: DECIDE_PANEL_CULL_PICK })
    expect(pick).not.toBeChecked()
    expect(screen.getByText(DECIDE_PANEL_CULL_PICK_SUB)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: DECIDE_PANEL_CULL })).toBeInTheDocument()
    // The other local signals are not shown here.
    expect(screen.queryByRole('checkbox', { name: 'Sharpness' })).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'Cull' })).toBeNull()
  })

  it('turns Only what Cull picked on through the local-signals route', async () => {
    const save = vi
      .spyOn(CullingProfilesAPI, 'saveLocalSignal')
      .mockResolvedValue({ version: 5, redecide_job_id: 'job-1' })
    renderPanel()
    fireEvent.click(await screen.findByRole('checkbox', { name: DECIDE_PANEL_CULL_PICK }))
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({ id: 'cull-not-selected', enabled: true }),
    )
  })
})
