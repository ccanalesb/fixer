import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor, cleanup } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { usePageTab } from '../usePageTab'
import { usePageUiStore } from '../../stores/pageUiStore'
import { deleteMatching } from '../../data/cache'

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>
}

function renderPageTab(initialPath: string, storedTab: 'perspectives') {
  usePageUiStore.setState({ processingTab: storedTab })

  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route
          path="/processing"
          element={
            <>
              {children}
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  )

  return renderHook(
    () =>
      usePageTab({
        pagePath: '/processing',
        tabIds: ['perspectives', 'cache'] as const,
        defaultTab: 'perspectives',
        storedTab: usePageUiStore((s) => s.processingTab),
        setStoredTab: usePageUiStore((s) => s.setProcessingTab),
      }),
    { wrapper },
  )
}

describe('usePageTab', () => {
  beforeEach(() => {
    usePageUiStore.setState({
      photosPage: 1,
      processingTab: 'perspectives',
      filterStates: {},
    })
  })

  afterEach(() => {
    cleanup()
    deleteMatching(() => true)
    usePageUiStore.setState({
      photosPage: 1,
      processingTab: 'perspectives',
      filterStates: {},
    })
  })

  it('uses the default tab', async () => {
    const { result } = renderPageTab('/processing', 'perspectives')
    await waitFor(() => {
      expect(result.current.activeTab).toBe('perspectives')
    })
  })

  it('redirects away from deleted tab query params', async () => {
    const { result } = renderPageTab('/processing?tab=cull', 'perspectives')
    await waitFor(() => {
      expect(result.current.activeTab).toBe('perspectives')
    })
    expect(usePageUiStore.getState().processingTab).toBe('perspectives')
  })
})
