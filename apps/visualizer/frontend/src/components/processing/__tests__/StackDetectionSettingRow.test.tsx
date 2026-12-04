import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { StackDetectionSettingRow } from '../StackDetectionSettingRow'

vi.mock('../../../services/api', () => ({
  ConfigAPI: {
    getStackDetection: vi.fn(async () => ({ stack_burst_delta_ms: 2000 })),
    putStackDetection: vi.fn(),
  },
}))

describe('StackDetectionSettingRow', () => {
  it('says what the setting does in words, naming no job type', async () => {
    render(<StackDetectionSettingRow />)
    expect(await screen.findByText(/Shots within 2000 ms are treated as one burst by stack detection\./)).toBeInTheDocument()
    expect(screen.queryByText(/batch_stack_detect/)).not.toBeInTheDocument()
  })
})
