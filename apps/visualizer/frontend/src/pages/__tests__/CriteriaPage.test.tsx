import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CriteriaPage } from '../CriteriaPage'
import { criteriaChanged } from '../../data'
import type { CriteriaEffect, CriteriaOverview, CriterionHistory } from '../../services/api'
import {
  CRITERIA_APPLY,
  CRITERIA_FORECAST_THRESHOLD,
  CRITERIA_REDECIDE,
  CRITERIA_SAVE,
} from '../../constants/strings'

const question = {
  id: 'street',
  name: 'Street',
  perspective_slug: null,
  instructions: 'Would this reach 8 as a street photo?',
  levels: Array.from({ length: 10 }, (_, i) => `level ${i + 1}`),
  optional: false,
  applies: null,
}

const forecastContent = { questions: [question], enabled: true, threshold: 0.111, high_from_level: 8 }

const overview: CriteriaOverview = {
  profiles: [],
  setup: { active_profiles: [], culling_profiles_enabled: true, culling_profiles_filter_enabled: true },
  forecast: { version: 2, saved_at: '2026-12-01T10:00:00Z', by_fixer: false, has_fixer_version: true, content: forecastContent },
  perspectives: [],
  checked: {
    job_id: 'job-1',
    name: 'Street 4',
    photos: 412,
    made_under: {
      made_under: [{ kind: 'forecast', subject: 'forecast', name: 'Forecast', version: 1 }],
      current: [{ kind: 'forecast', subject: 'forecast', name: 'Forecast', version: 2 }],
      outdated: true,
      decided_at: '2026-11-30T10:00:00Z',
    },
  },
}

const history: CriterionHistory = {
  versions: [
    { version: 2, change: 'Keeps photos with at least a 20% chance, instead of 11.1%', by_fixer: false, created_at: '2026-12-01T10:00:00Z', current: true, content: forecastContent },
    { version: 1, change: 'Fixer’s version', by_fixer: true, created_at: '2026-11-01T10:00:00Z', current: false, content: { ...forecastContent, threshold: 0.05 } },
  ],
  fixer: { ...forecastContent, threshold: 0.05 },
}

const instant: CriteriaEffect = {
  scope: { job_id: 'job-1', name: 'Street 4', photos: 412 },
  instant: { to_kept: 38, to_set_aside: 5 },
  answers_needed: 0,
  scores_needed: 0,
  estimate: { seconds: 0, basis: 'typical' },
}

const api = vi.hoisted(() => ({
  effect: vi.fn(),
  save: vi.fn(),
  draftForCriteria: vi.fn(),
}))

vi.mock('../../services/api', () => ({
  ApiRequestError: class extends Error {
    validationErrors = []
  },
  CriteriaAPI: {
    overview: async () => overview,
    history: async () => history,
    effect: (d: unknown) => api.effect(d),
    save: (d: unknown, note?: string) => api.save(d, note),
  },
  ReviewAndStartAPI: { draftForCriteria: (b: unknown) => api.draftForCriteria(b) },
  CullingProfilesAPI: { duplicate: vi.fn() },
  PerspectivesAPI: { update: vi.fn() },
}))

function Where() {
  const l = useLocation()
  return <span data-testid="where">{l.pathname}</span>
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/criteria']}>
      <Where />
      <Link to="/photos">Photos</Link>
      <Routes>
        <Route path="/criteria" element={<CriteriaPage />} />
        <Route path="/photos" element={<p>Photos page</p>} />
        <Route path="/review-and-start" element={<p>Review and start page</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

async function lowerTheChance() {
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
  fireEvent.change(screen.getByLabelText(CRITERIA_FORECAST_THRESHOLD), { target: { value: '5' } })
}

beforeEach(() => {
  criteriaChanged()
  api.effect.mockReset().mockResolvedValue(instant)
  api.save.mockReset().mockResolvedValue({ version: 3 })
  api.draftForCriteria.mockReset().mockResolvedValue({})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Criteria', () => {
  it('lowering the Forecast’s chance says what it would change in the photos checked last, before saving, with no AI', async () => {
    renderPage()
    await lowerTheChance()
    const impact = await screen.findByTestId('impact')
    expect(impact).toHaveTextContent('In Street 4: 38 set aside would be kept and 5 kept would be set aside. No AI needed.')
    expect(api.effect).toHaveBeenLastCalledWith({ kind: 'forecast', content: { ...forecastContent, threshold: 0.05 } })
    expect(api.save).not.toHaveBeenCalled()
  })

  it('saving applies from the next run, and applying it to photos already checked opens Review and start to re-decide', async () => {
    renderPage()
    await lowerTheChance()
    await screen.findByTestId('impact')
    fireEvent.click(screen.getByRole('button', { name: CRITERIA_SAVE }))
    expect(await screen.findByText(/Forecast v3 saved\. It applies from the next run/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: CRITERIA_APPLY }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/review-and-start'))
    expect(api.draftForCriteria).toHaveBeenCalledWith({ run_id: 'job-1', redecide_only: true, perspective_slug: null })
  })

  it('going back to an earlier version loads it into the editor and saves it as a new version', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'History' }))
    const v1 = await screen.findByTestId('version-1')
    expect(within(v1).getByText('Fixer’s version', { selector: 'span' })).toBeInTheDocument()
    expect(within(screen.getByTestId('version-2')).getByText('Current')).toBeInTheDocument()
    fireEvent.click(within(v1).getByRole('button', { name: 'Go back to v1…' }))
    expect(await screen.findByText(/Went back to v1: loaded into the editor/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: CRITERIA_SAVE }))
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith({ kind: 'forecast', content: { ...forecastContent, threshold: 0.05 } }, 'Went back to v1'),
    )
  })

  it('asks before leaving with unsaved changes', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderPage()
    await lowerTheChance()
    fireEvent.click(screen.getByRole('link', { name: 'Photos' }))
    expect(confirm).toHaveBeenCalled()
    expect(screen.getByTestId('where')).toHaveTextContent('/criteria')
  })

  it('photos checked under an earlier version say so, and Re-decide opens Review and start without AI', async () => {
    renderPage()
    const mark = await screen.findByTestId('made-under')
    expect(mark).toHaveTextContent('Made under Forecast v1; current is Forecast v2.')
    fireEvent.click(within(mark).getByRole('button', { name: CRITERIA_REDECIDE }))
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/review-and-start'))
    expect(api.draftForCriteria).toHaveBeenCalledWith({ run_id: 'job-1', redecide_only: true })
  })
})
