import { describe, expect, it } from 'vitest'
import { runModels } from '../runWords'

describe('runModels', () => {
  it('names the model chosen for the run without the provider’s internal id', () => {
    const run = { type: 'batch_describe', decides: false, provider_id: 'qa_stub_b', provider_model: 'qwen-vl' }
    expect(runModels(run)).toBe('qwen-vl')
    expect(runModels({ ...run, type: 'batch_analyze', decides: true })).toBe('Your culling models · qwen-vl')
  })
})
