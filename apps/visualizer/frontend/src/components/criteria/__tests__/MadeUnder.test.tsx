import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MadeUnder } from '../MadeUnder'

const api = vi.hoisted(() => ({ draftForCriteria: vi.fn() }))

vi.mock('../../../services/api', () => ({
  ReviewAndStartAPI: { draftForCriteria: (b: unknown) => api.draftForCriteria(b) },
}))

const profile = (version: number) => ({ kind: 'culling_profile' as const, subject: 'default', name: 'Default culling profile', version })

function renderMark(
  outdated: boolean,
  over: { redecidable?: number; chosen_for_run?: boolean; made_under?: ReturnType<typeof profile>[] } = {},
) {
  render(
    <MemoryRouter initialEntries={['/activity/run-1']}>
      <Routes>
        <Route
          path="/activity/run-1"
          element={
            <MadeUnder
              madeUnder={{
                made_under: over.made_under ?? [profile(3)],
                current: [profile(outdated ? 4 : 3)],
                outdated,
                chosen_for_run: over.chosen_for_run ?? false,
                decided_at: null,
                redecidable: over.redecidable ?? 12,
              }}
              runId="run-1"
            />
          }
        />
        <Route path="/review-and-start" element={<p>Review and start page</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => api.draftForCriteria.mockReset().mockResolvedValue({}))

describe('MadeUnder', () => {
  it('a result made under an earlier version names it and the current one, and runs again with the current one', async () => {
    renderMark(true)
    expect(screen.getByTestId('made-under')).toHaveTextContent(
      'Made under Default culling profile v3; current is Default culling profile v4.',
    )
    expect(screen.getByRole('button', { name: 'Re-decide (no AI)' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Run again with Default culling profile v4' }))
    await screen.findByText('Review and start page')
    expect(api.draftForCriteria).toHaveBeenCalledWith({ run_id: 'run-1', redecide_only: false })
  })

  it('without stored answers for the current criteria, only running again is offered', () => {
    renderMark(true, { redecidable: 0 })
    expect(screen.queryByRole('button', { name: 'Re-decide (no AI)' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Run again with Default culling profile v4' })).toBeInTheDocument()
  })

  it('a result made under the current criteria offers nothing to apply', async () => {
    renderMark(false)
    expect(screen.getByTestId('made-under')).toHaveTextContent('Made under Default culling profile v3, the current criteria.')
    await waitFor(() => expect(screen.queryByRole('button')).toBeNull())
  })

  it('a run that chose its profiles, none of them changed since, does not call them the current criteria', () => {
    renderMark(false, { chosen_for_run: true })
    expect(screen.getByTestId('made-under')).toHaveTextContent('Made under Default culling profile v3, each at its latest version.')
    expect(screen.getByTestId('made-under')).not.toHaveTextContent('the current criteria')
  })

  it('photos decided with Set aside frames off say so, not that they were made under criteria', () => {
    renderMark(true, { made_under: [] })
    expect(screen.getByTestId('made-under')).toHaveTextContent(
      'Decided while Set aside frames was off; current is Default culling profile v4.',
    )
    expect(screen.getByTestId('made-under')).not.toHaveTextContent('Made under')
  })

  it('with Set aside frames still off, photos decided that way say nothing was set aside', () => {
    render(
      <MemoryRouter>
        <MadeUnder
          madeUnder={{ made_under: [], current: [], outdated: false, chosen_for_run: false, decided_at: null, redecidable: 0 }}
          runId={null}
        />
      </MemoryRouter>,
    )
    expect(screen.getByTestId('made-under')).toHaveTextContent('Decided while Set aside frames was off, so nothing was set aside.')
    expect(screen.getByTestId('made-under')).not.toHaveTextContent('Made under')
  })
})
