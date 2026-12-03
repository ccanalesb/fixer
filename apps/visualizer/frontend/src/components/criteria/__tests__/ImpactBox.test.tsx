import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ImpactBox } from '../ImpactBox'
import type { CriteriaEffect } from '../../../services/api'

const effect = (over: Partial<CriteriaEffect>): CriteriaEffect => ({
  scope: { job_id: 'job-1', name: 'Street 4', photos: 10 },
  instant: { to_kept: 0, to_set_aside: 0 },
  answers_needed: 0,
  scores_needed: 0,
  estimate: { seconds: 0, basis: 'typical' },
  forecast_questions: [],
  with_forecast_update: null,
  ...over,
})

describe('ImpactBox', () => {
  it('a change that needs new scores never says no AI is needed', () => {
    render(<ImpactBox effect={effect({ scores_needed: 8, estimate: { seconds: 60, basis: 'typical' } })} error={null} />)
    const box = screen.getByTestId('impact')
    expect(box).toHaveTextContent('No photo would change decision.')
    expect(box).toHaveTextContent('Needs new scores from the AI for 8 photos.')
    expect(box).not.toHaveTextContent('No AI needed')
  })

  it('a change of decisions that also needs new scores never says no AI is needed', () => {
    render(<ImpactBox effect={effect({ instant: { to_kept: 2, to_set_aside: 1 }, scores_needed: 8 })} error={null} />)
    const box = screen.getByTestId('impact')
    expect(box).toHaveTextContent('In Street 4: 2 set aside would be kept and 1 kept would be set aside.')
    expect(box).not.toHaveTextContent('No AI needed')
  })

  it('with the rubric text unchanged, says the scores stay as they are', () => {
    render(<ImpactBox effect={effect({})} error={null} rubricUnchanged />)
    expect(screen.getByTestId('impact')).toHaveTextContent(
      'No photo would change decision. No AI needed. The rubric text is unchanged, so scores stay as they are.',
    )
  })
})
