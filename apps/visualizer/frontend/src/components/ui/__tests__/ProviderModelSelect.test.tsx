import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Provider } from '../../../services/api'
import { ProviderModelSelect } from '../ProviderModelSelect'

const provider = (over: Partial<Provider>): Provider => ({
  id: 'ollama',
  name: 'Ollama',
  protocol: 'openai',
  available: true,
  enabled: true,
  tool_calling: false,
  base_url: { from: 'literal', value: 'http://localhost:11434/v1' },
  auth: { mode: 'none', has_key: false },
  address_probe: null,
  where: 'this_mac',
  photo_consent_at: null,
  ...over,
})

vi.mock('../../../hooks/useProviders', () => ({
  useProviders: () => ({
    providers: [provider({}), provider({ id: 'cull', name: 'Cull host', protocol: 'system_one' })],
    fallbackOrder: [],
  }),
  useProviderModels: () => ({ models: [], loading: false, error: null }),
}))

describe('ProviderModelSelect', () => {
  it('offers the providers that describe, not culling endpoints', () => {
    render(<ProviderModelSelect providerId={null} modelId={null} onChange={() => {}} />)
    const names = screen.getAllByRole('option').map(o => o.textContent?.trim())
    expect(names).toContain('Ollama')
    expect(names.filter(n => n?.startsWith('Cull host'))).toEqual([])
  })
})
