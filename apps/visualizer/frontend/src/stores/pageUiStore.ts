import { create } from 'zustand'

export const PROCESSING_TAB_IDS = [
  'perspectives',
  'cache',
  'settings',
] as const
export type ProcessingTabId = (typeof PROCESSING_TAB_IDS)[number]

export const FILTER_PERSIST_KEYS = {
  imagesCatalog: 'images.catalog',
  cull: 'module.cull',
  decide: 'module.decide',
  describe: 'module.describe',
  deliver: 'module.deliver',
} as const

export type PersistedFilterState = {
  raw: Record<string, unknown>
  committed: Record<string, unknown>
}

type PageUiState = {
  /** The Photos grid's page, kept while the photographer opens a photo or leaves and comes back. */
  photosPage: number
  processingTab: ProcessingTabId
  filterStates: Record<string, PersistedFilterState>
  setPhotosPage: (page: number) => void
  setProcessingTab: (tab: ProcessingTabId) => void
  getFilterState: (key: string) => PersistedFilterState | undefined
  setFilterState: (key: string, state: PersistedFilterState) => void
  clearFilterState: (key: string) => void
}

export const usePageUiStore = create<PageUiState>((set, get) => ({
  photosPage: 1,
  processingTab: 'perspectives',
  filterStates: {},
  setPhotosPage: (page) => set({ photosPage: page }),
  setProcessingTab: (tab) => set({ processingTab: tab }),
  getFilterState: (key) => get().filterStates[key],
  setFilterState: (key, state) =>
    set((prev) => ({
      filterStates: { ...prev.filterStates, [key]: state },
    })),
  clearFilterState: (key) =>
    set((prev) => {
      if (!(key in prev.filterStates)) return prev
      const rest = { ...prev.filterStates }
      delete rest[key]
      return { filterStates: rest }
    }),
}))
