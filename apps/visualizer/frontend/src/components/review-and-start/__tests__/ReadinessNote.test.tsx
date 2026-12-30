import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ReadinessNote } from '../ReadinessNote'
import { RS_READY } from '../../../constants/strings'

const noop = () => {}

describe('ReadinessNote', () => {
  it('says ready when nothing stands in the way', () => {
    render(
      <ReadinessNote readiness={{ ready: true, message: null, repair: null, provider_id: null }} checking={false} onOpen={noop} onRepaired={noop} />,
    )
    expect(screen.getByText(RS_READY)).toBeTruthy()
  })

  it('says what a ready capability waits for, such as its culling model being prepared', () => {
    const message = 'Set aside frames waits for sensenova-decision-4b, still being prepared on this Mac. Nothing else runs on a photo before it.'
    render(<ReadinessNote readiness={{ ready: true, message, repair: null, provider_id: null }} checking={false} onOpen={noop} onRepaired={noop} />)
    expect(screen.getByTestId('readiness-waits').textContent).toBe(message)
    expect(screen.queryByText(RS_READY)).toBeNull()
  })
})
