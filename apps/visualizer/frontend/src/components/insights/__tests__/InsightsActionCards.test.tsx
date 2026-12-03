import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { InsightsActionCards } from '../InsightsActionCards'
import type { InsightsSummary } from '../../../services/api'

const SUMMARY = {
  first_catalog_import_completed: true,
  catalog_images: 68,
  scoring_9_plus: 0,
  burst_stacks: 3,
  pending_stack_suggestions: 0,
  unscored_on_active_perspectives: 68,
  no_current_score: 68,
  frame_substance_flagged: 0,
  frame_substance_unknown: {},
  frame_substance_run: null,
  perspective_coverage: [],
} as InsightsSummary

const card = (title: string) => screen.getByText(title).closest('a') as HTMLElement

function renderCards(summary: InsightsSummary) {
  render(
    <MemoryRouter>
      <InsightsActionCards summary={summary} />
    </MemoryRouter>,
  )
}

describe('Home next actions', () => {
  it('counts photos with no score as not scored, without claiming they are undescribed', () => {
    renderCards(SUMMARY)
    expect(card('Not scored yet')).toHaveTextContent('68')
    expect(screen.queryByText(/Undescribed/)).toBeNull()
  })
})
