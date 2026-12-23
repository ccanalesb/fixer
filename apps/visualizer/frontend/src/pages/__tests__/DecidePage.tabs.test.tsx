import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { DecidePage } from '../DecidePage'
import { DECIDE_TAB_CRITERIA, DECIDE_TAB_PHOTOS } from '../../constants/strings'

vi.mock('../CriteriaPage', () => ({ CriteriaPage: ({ embedded }: { embedded?: boolean }) => <div>criteria embedded={String(embedded)}</div> }))
vi.mock('../ModulePhotoPage', () => ({ ModulePhotoGrid: () => <div>photo grid</div> }))

function Where() {
  const l = useLocation()
  return <span data-testid="where">{l.pathname + l.search}</span>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Where />
      <Routes>
        <Route path="/decide" element={<DecidePage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('Decide tabs', () => {
  it('opens on the photo grid by default, with Criteria as a second view', () => {
    renderAt('/decide')
    expect(screen.getByRole('tab', { name: DECIDE_TAB_PHOTOS }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { name: DECIDE_TAB_CRITERIA }).getAttribute('aria-selected')).toBe('false')
    expect(screen.getByText('photo grid')).toBeInTheDocument()
    expect(screen.queryByText(/criteria embedded/)).toBeNull()
  })

  it('opens Criteria from the tab and reflects it in the URL', () => {
    renderAt('/decide')
    fireEvent.click(screen.getByRole('tab', { name: DECIDE_TAB_CRITERIA }))
    expect(screen.getByTestId('where')).toHaveTextContent('/decide?tab=criteria')
    expect(screen.getByText('criteria embedded=true')).toBeInTheDocument()
  })

  it('opens Criteria directly from the URL', () => {
    renderAt('/decide?tab=criteria')
    expect(screen.getByRole('tab', { name: DECIDE_TAB_CRITERIA }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('criteria embedded=true')).toBeInTheDocument()
  })
})
