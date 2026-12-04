import { describe, it, expect, beforeEach } from 'vitest'
import { usePageUiStore } from '../pageUiStore'

describe('pageUiStore', () => {
  beforeEach(() => {
    usePageUiStore.setState({
      photosPage: 1,
      processingTab: 'perspectives',
      filterStates: {},
    })
  })

  it('stores and restores the Processing tab and the Photos page', () => {
    usePageUiStore.getState().setProcessingTab('cache')
    usePageUiStore.getState().setPhotosPage(3)
    expect(usePageUiStore.getState().photosPage).toBe(3)
    expect(usePageUiStore.getState().processingTab).toBe('cache')
  })

  it('stores and clears filter state by key', () => {
    const state = {
      raw: { posted: true },
      committed: { posted: true },
    }
    usePageUiStore.getState().setFilterState('images.catalog', state)
    expect(usePageUiStore.getState().getFilterState('images.catalog')).toEqual(state)
    usePageUiStore.getState().clearFilterState('images.catalog')
    expect(usePageUiStore.getState().getFilterState('images.catalog')).toBeUndefined()
  })
})
