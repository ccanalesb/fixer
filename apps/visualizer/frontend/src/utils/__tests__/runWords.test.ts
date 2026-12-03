import { describe, expect, it } from 'vitest'
import { runModels, runStatusSentence } from '../runWords'
import type { Run } from '../../types/run'

describe('runModels', () => {
  it('names the model chosen for the run without the provider’s internal id', () => {
    const run = { type: 'batch_describe', decides: false, provider_id: 'qa_stub_b', provider_model: 'qwen-vl' }
    expect(runModels(run)).toBe('qwen-vl')
    expect(runModels({ ...run, type: 'batch_analyze', decides: true })).toBe('Your culling models · qwen-vl')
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
