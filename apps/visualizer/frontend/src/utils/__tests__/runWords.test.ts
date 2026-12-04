import { describe, expect, it } from 'vitest'
import { makeRun } from '../../components/activity/__tests__/runFixtures'
import { activityIndicatorLabel, runModels, runOutcome, runProgress, runStatusSentence } from '../runWords'
import type { Run } from '../../types/run'

describe('runModels', () => {
  it('names the model chosen for the run without the provider’s internal id', () => {
    const run = { type: 'batch_describe', decides: false, provider_id: 'qa_stub_b', provider_model: 'qwen-vl' }
    expect(runModels(run)).toBe('qwen-vl')
    expect(runModels({ ...run, type: 'batch_analyze', decides: true })).toBe('Your culling models · qwen-vl')
  })
})

describe('how far a run is', () => {
  const twoOf28 = { photos: 28, checked: 28, kept: 1, set_aside: 1, to_do: 26, kept_to_do: 0 }

  it('the header’s percent is the share of its photos done, not the job’s own progress', () => {
    const run = makeRun({ name: 'The last week', progress: 52, summary: twoOf28 })
    expect(runProgress(run)).toEqual({ done: 2, toDo: 26, total: 28, percent: 7 })
    expect(activityIndicatorLabel([run])).toBe('1 running · The last week, 7%')
    expect(runStatusSentence({ ...run, current_step: '[cull] Deciding' })).toBe('Setting aside · 7%')
  })

  it('reaches 100% only when every photo is done', () => {
    const run = makeRun({ summary: { ...twoOf28, to_do: 1 } })
    expect(runProgress(run)?.percent).toBe(96)
  })

  it('falls back to the job’s progress while the run has no count of its photos', () => {
    expect(activityIndicatorLabel([makeRun({ progress: 8, summary: null })])).toBe('1 running · Street 4, 8%')
  })
})

describe('a run waiting for Fixer to finish reading the files', () => {
  const run = makeRun({
    name: 'The last week',
    status: 'waiting',
    summary: null,
    wait: { reason: 'reading', found: 1256, until: null, provider_id: null, provider_name: null, since: '2026-10-24T18:20:00' },
  })

  it('says so with the photos found so far, in its row and the header', () => {
    expect(runStatusSentence(run)).toBe('Waiting for Fixer to finish reading your files (1,256 found so far)')
    expect(activityIndicatorLabel([run])).toBe(
      '1 running · The last week, waiting for Fixer to finish reading your files (1,256 found so far)',
    )
  })
})

describe('a finished run’s row', () => {
  it('says what a re-decide left to do beside what it kept and set aside', () => {
    const run = makeRun({
      type: 'batch_redecide_cull_verdicts_from_stored_answers',
      status: 'finished',
      summary: { photos: 68, checked: 68, kept: 1, set_aside: 53, to_do: 14, kept_to_do: 0 },
    })
    expect(runOutcome(run)).toBe('1 kept, 53 set aside, 14 still to do')
    expect(runStatusSentence(run)).toBe('Finished · 1 kept, 53 set aside, 14 still to do')
  })

  it('says only what it kept and set aside when it left nothing to do', () => {
    const run = makeRun({ status: 'finished', summary: { ...makeRun().summary!, to_do: 0 } })
    expect(runOutcome(run)).toBe('40 kept, 187 set aside')
  })
})

describe('runStatusSentence', () => {
  const running = (decides: boolean, current_step: string) =>
    ({ status: 'running', type: 'batch_describe', decides, current_step, progress: 4, summary: null }) as unknown as Run

  it('a run that sets photos aside says so while it culls', () => {
    expect(runStatusSentence(running(true, 'Culling'))).toBe('Setting aside · 4%')
    expect(runStatusSentence(running(true, 'Frame substance'))).toBe('Setting aside · 4%')
  })

  it('a run with Set aside off never says it is setting photos aside', () => {
    expect(runStatusSentence(running(false, 'Culling'))).not.toMatch(/Setting aside/)
    expect(runStatusSentence(running(false, 'Frame substance'))).not.toMatch(/Setting aside/)
  })
})
