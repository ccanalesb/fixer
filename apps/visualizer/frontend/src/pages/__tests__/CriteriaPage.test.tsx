import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CriteriaPage } from '../CriteriaPage'
import { criteriaChanged } from '../../data'
import type { CriteriaEffect, CriteriaOverview, CriterionHistory } from '../../services/api'
import {
  CRITERIA_APPLY,
  CRITERIA_COMBINE_ALL,
  CRITERIA_COMBINE_ANY,
  CRITERIA_EDIT_RUBRIC,
  CRITERIA_FOLLOW_UPDATE,
  CRITERIA_FORECAST_THRESHOLD,
  CRITERIA_OTHER_CRITERIA,
  CRITERIA_PERSPECTIVE_DESCRIPTION,
  CRITERIA_REDECIDE,
  CRITERIA_SAVE,
  CULL_PROFILE_NAME,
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
  setup: { active_profiles: [], culling_profiles_enabled: true, culling_profiles_filter_enabled: true, profiles_combine: 'any' },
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
      chosen_for_run: false,
      decided_at: '2026-11-30T10:00:00Z',
      redecidable: 412,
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
  forecast_questions: [],
  with_forecast_update: null,
}

const saved = { version: 1, saved_at: '2026-11-01T10:00:00Z', by_fixer: true, has_fixer_version: true }

const profile = (slug: string, name: string) => ({
  slug,
  active: true,
  measured: true,
  ...saved,
  content: {
    name,
    definition: {
      dimensions: [{ slug: 'subject', name: 'Subject', question: 'Is there a subject?' }],
      level_sets: [{ id: '3', levels: { subject: ['none', 'weak', 'clear'] } }],
    },
    rule: {
      level_sets: { '3': { fails_at_most: 1, strong_at_least: 3 } },
      combine: 'any' as const,
      filter_rule: { type: 'all_fail' as const, dimensions: ['subject'] },
    },
  },
})

const streetQuestion = {
  ...question,
  id: 'street',
  perspective_slug: 'street',
  instructions: 'How would this score as a street photo?',
}

const street = {
  slug: 'street',
  active: true,
  ...saved,
  content: { display_name: 'Street', description: 'Candid moments in public', prompt_markdown: '# Street' },
}

const api = vi.hoisted(() => ({
  overview: vi.fn(),
  effect: vi.fn(),
  save: vi.fn(),
  draftForCriteria: vi.fn(),
}))

vi.mock('../../services/api', () => ({
  ApiRequestError: class extends Error {
    validationErrors = []
  },
  CriteriaAPI: {
    overview: () => api.overview(),
    history: async () => history,
    effect: (d: unknown) => api.effect(d),
    save: (d: unknown, note?: string, updateForecast?: boolean) =>
      updateForecast ? api.save(d, note, true) : api.save(d, note),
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
  api.overview.mockReset().mockResolvedValue(overview)
  api.effect.mockReset().mockResolvedValue(instant)
  api.save.mockReset().mockResolvedValue({ version: 3, forecast_version: null })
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
    expect(api.draftForCriteria).toHaveBeenCalledWith({ run_id: null, redecide_only: true, perspective_slug: null })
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
    expect(api.draftForCriteria).toHaveBeenCalledWith({ run_id: null, redecide_only: true })
  })

  it('photos a run decided with fewer profiles, none edited since, are not said to have newer criteria', async () => {
    const copy = { kind: 'culling_profile' as const, subject: 'copy', name: 'Default culling profile (copy)', version: 1 }
    const forecastRef = { kind: 'forecast' as const, subject: 'forecast', name: 'Forecast', version: 2 }
    api.overview.mockResolvedValue({
      ...overview,
      checked: {
        ...overview.checked,
        made_under: {
          ...overview.checked.made_under!,
          made_under: [copy, forecastRef],
          current: [{ ...copy, subject: 'default', name: 'Default culling profile', version: 2 }, copy, forecastRef],
          outdated: true,
          chosen_for_run: true,
        },
      },
    })
    renderPage()
    expect(await screen.findByText(CRITERIA_OTHER_CRITERIA)).toBeInTheDocument()
    expect(screen.queryByText('Newer criteria saved')).toBeNull()
  })

  it('with two active profiles, setting a photo aside only if all say so shows how many photos change', async () => {
    api.overview.mockResolvedValue({
      ...overview,
      profiles: [profile('street', 'Street'), profile('weddings', 'Weddings')],
      setup: { ...overview.setup, active_profiles: ['street', 'weddings'] },
    })
    api.effect.mockResolvedValue({ ...instant, instant: { to_kept: 12, to_set_aside: 0 } })
    renderPage()
    expect(await screen.findByRole('radio', { name: CRITERIA_COMBINE_ANY })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: CRITERIA_COMBINE_ALL }))
    expect(await screen.findByTestId('impact')).toHaveTextContent('In Street 4: 12 set aside would be kept')
    expect(api.effect).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'setup', profiles_combine: 'all' }))
  })

  it('saving a profile that is off says it applies once it is turned on', async () => {
    api.overview.mockResolvedValue({
      ...overview,
      profiles: [profile('street', 'Street'), profile('weddings', 'Weddings')],
      setup: { ...overview.setup, active_profiles: ['street'] },
    })
    api.save.mockResolvedValue({ version: 2, forecast_version: null })
    renderPage()
    const weddings = await screen.findByTestId('profile-weddings')
    fireEvent.click(within(weddings).getByRole('button', { name: 'Edit' }))
    fireEvent.change(within(weddings).getByLabelText(CULL_PROFILE_NAME), { target: { value: 'Weddings 2' } })
    await screen.findByTestId('impact')
    fireEvent.click(screen.getByRole('button', { name: CRITERIA_SAVE }))
    expect(await screen.findByText('Weddings 2 v2 saved. It is off: it applies from the first run after you turn it on.')).toBeInTheDocument()
  })

  it('with one active profile, there is no choice of how profiles combine', async () => {
    api.overview.mockResolvedValue({
      ...overview,
      profiles: [profile('street', 'Street'), profile('weddings', 'Weddings')],
      setup: { ...overview.setup, active_profiles: ['street'] },
    })
    renderPage()
    await screen.findByTestId('profile-weddings')
    expect(screen.queryByRole('radio', { name: CRITERIA_COMBINE_ANY })).toBeNull()
  })

  it('saving an edited rubric shows its forecast question before and after, and updates it when asked', async () => {
    api.overview.mockResolvedValue({ ...overview, perspectives: [street], forecast: { ...overview.forecast, content: { ...forecastContent, questions: [streetQuestion] } } })
    api.effect.mockResolvedValue({
      ...instant,
      instant: { to_kept: 0, to_set_aside: 0 },
      forecast_questions: [
        {
          id: 'street',
          name: 'Street',
          linked: true,
          before: streetQuestion,
          after: { ...streetQuestion, levels: streetQuestion.levels.map((l, i) => (i === 0 ? 'no subject, no moment' : l)) },
        },
      ],
    })
    api.save.mockResolvedValue({ version: 2, forecast_version: 3 })
    renderPage()
    expect(await screen.findByText('Follows the Street rubric')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: CRITERIA_EDIT_RUBRIC }))
    fireEvent.change(screen.getByLabelText(CRITERIA_PERSPECTIVE_DESCRIPTION), { target: { value: 'Candid moments' } })
    const follow = await screen.findByTestId('forecast-follow')
    expect(follow).toHaveTextContent('Update the Street forecast question to match the new rubric?')
    expect(follow).toHaveTextContent('BeforeLevel 1: level 1')
    expect(follow).toHaveTextContent('AfterLevel 1: no subject, no moment')
    expect(screen.getByRole('button', { name: CRITERIA_SAVE })).toBeDisabled()
    fireEvent.click(within(follow).getByRole('button', { name: CRITERIA_FOLLOW_UPDATE }))
    fireEvent.click(screen.getByRole('button', { name: CRITERIA_SAVE }))
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith(
        { kind: 'perspective', subject: 'street', content: { ...street.content, description: 'Candid moments' } },
        undefined,
        true,
      ),
    )
    expect(await screen.findByText(/Street v2 and Forecast v3 saved/)).toBeInTheDocument()
  })

  it('editing only a rubric’s description says its scores stay as they are', async () => {
    api.overview.mockResolvedValue({ ...overview, perspectives: [street] })
    api.effect.mockResolvedValue({ ...instant, instant: { to_kept: 0, to_set_aside: 0 } })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: CRITERIA_EDIT_RUBRIC }))
    fireEvent.change(screen.getByLabelText(CRITERIA_PERSPECTIVE_DESCRIPTION), { target: { value: 'Candid moments' } })
    expect(await screen.findByTestId('impact')).toHaveTextContent(
      'No AI needed. The rubric text is unchanged, so scores stay as they are.',
    )
  })

  it('updating the forecast question too says the photos need new answers, and applying runs them again', async () => {
    api.overview.mockResolvedValue({ ...overview, perspectives: [street], forecast: { ...overview.forecast, content: { ...forecastContent, questions: [streetQuestion] } } })
    api.effect.mockResolvedValue({
      ...instant,
      instant: { to_kept: 0, to_set_aside: 0 },
      forecast_questions: [
        { id: 'street', name: 'Street', linked: true, before: streetQuestion, after: { ...streetQuestion, instructions: 'Candid moments' } },
      ],
      with_forecast_update: { instant: null, answers_needed: 412, scores_needed: 0, estimate: { seconds: 300, basis: 'typical' } },
    })
    api.save.mockResolvedValue({ version: 2, forecast_version: 3 })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: CRITERIA_EDIT_RUBRIC }))
    fireEvent.change(screen.getByLabelText(CRITERIA_PERSPECTIVE_DESCRIPTION), { target: { value: 'Candid moments' } })
    const follow = await screen.findByTestId('forecast-follow')
    expect(screen.getByTestId('impact')).toHaveTextContent('No AI needed')
    fireEvent.click(within(follow).getByRole('button', { name: CRITERIA_FOLLOW_UPDATE }))
    expect(screen.getByTestId('impact')).toHaveTextContent('412 photos')
    expect(screen.getByTestId('impact')).not.toHaveTextContent('No AI needed')
    fireEvent.click(screen.getByRole('button', { name: CRITERIA_SAVE }))
    fireEvent.click(await screen.findByRole('button', { name: CRITERIA_APPLY }))
    await waitFor(() =>
      expect(api.draftForCriteria).toHaveBeenCalledWith({ run_id: null, redecide_only: false, perspective_slug: 'street' }),
    )
  })
})
