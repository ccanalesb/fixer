import { Suspense, act } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { CatalogTab, type CatalogSelection } from '../CatalogTab'
import {
  CATALOG_FILTER_LABEL_KEYWORD,
  CATALOG_FILTER_LABEL_CATALOG,
  CATALOG_FILTER_LABEL_MIN_RATING,
  CATALOG_MIN_RATING_CLEAR,
  CATALOG_MIN_RATING_EMPTY_INTRO,
  CATALOG_MIN_RATING_EMPTY_SOURCE_FOLDER,
  FILTER_DESCRIPTION_SEARCH_ARIA,
  formatStackCountBadge,
} from '../../../constants/strings'
import type { CatalogImageInput } from '../../../services/api'
import { deleteMatching, setEntry } from '../../../data/cache'
import { keys, cullingChanged } from '../../../data/keys'
import {
  CATALOG_SELECT_ALL,
  CATALOG_SELECT_ALL_ACTIVE,
  CATALOG_SELECT_ALL_CLEAR,
  CATALOG_SELECT_PAGE,
  CULL_MODAL_NEXT,
  DECISION_CLEAR_SELECTION,
  CULL_MODAL_PREV,
  DECISION_KEEP_N,
  DECISION_KEPT_BY_YOU,
  DECISION_OVERRULE_HINT,
  DECISION_REASON_FORECAST,
  DECISION_SET_ASIDE,
  DECISION_SET_ASIDE_N,
  DECISION_SELECT_PHOTO,
} from '../../../constants/strings'
import { usePageUiStore } from '../../../stores/pageUiStore'
import {
  clickModalNav,
  clickTileByKey,
  expectModalFilename,
  mockImageDetailFilenames,
  mockImageDetailModalDeps,
  stepModalPrevNext,
} from '../../image-view/__tests__/modalNavTestUtils'

const apiMocks = vi.hoisted(() => ({
  listCatalogMock: vi.fn(),
  getCatalogMonthsMock: vi.fn(),
  getCatalogMock: vi.fn(),
  getStackMembersMock: vi.fn(),
  splitStackMemberMock: vi.fn(),
  setStackRepresentativeMock: vi.fn(),
  mergeStacksMock: vi.fn(),
  perspectivesListMock: vi.fn(),
  keepPhotosMock: vi.fn(),
  setAsidePhotosMock: vi.fn(),
}))

vi.mock('../../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/api')>()
  return {
    ...actual,
    ImagesAPI: {
      ...actual.ImagesAPI,
      listCatalog: (...args: unknown[]) => apiMocks.listCatalogMock(...args),
      getCatalogMonths: (...args: unknown[]) => apiMocks.getCatalogMonthsMock(...args),
      getStackMembers: (...args: unknown[]) => apiMocks.getStackMembersMock(...args),
      splitStackMember: (...args: unknown[]) => apiMocks.splitStackMemberMock(...args),
      setStackRepresentative: (...args: unknown[]) => apiMocks.setStackRepresentativeMock(...args),
      mergeStacks: (...args: unknown[]) => apiMocks.mergeStacksMock(...args),
    },
    PerspectivesAPI: {
      ...actual.PerspectivesAPI,
      list: (...args: unknown[]) => apiMocks.perspectivesListMock(...args),
    },
    ConfigAPI: {
      ...actual.ConfigAPI,
      getCatalog: (...args: unknown[]) => apiMocks.getCatalogMock(...args),
    },
    CullAPI: {
      ...actual.CullAPI,
      keepPhotos: (...args: unknown[]) => apiMocks.keepPhotosMock(...args),
      setAsidePhotos: (...args: unknown[]) => apiMocks.setAsidePhotosMock(...args),
    },
  }
})

function stackRepAndMember(): { rep: CatalogImageInput; member: CatalogImageInput } {
  const rep: CatalogImageInput = {
    id: 1,
    key: 'a/b/seed.jpg',
    filename: 'seed.jpg',
    filepath: '/a/b/seed.jpg',
    date_taken: '2024-01-01',
    rating: 3,
    pick: 0,
    color_label: 'none',
    keywords: [],
    title: '',
    caption: '',
    copyright: '',
    width: 1000,
    height: 1000,
    instagram_posted: false,
    stack_id: 42,
    stack_member_count: 3,
    is_stack_representative: true,
  }
  const member: CatalogImageInput = {
    ...rep,
    id: 2,
    key: 'a/b/member.jpg',
    filename: 'member.jpg',
    is_stack_representative: false,
  }
  return { rep, member }
}

function catalogRow(key: string, id: number): CatalogImageInput {
  return {
    id,
    key,
    filename: `${key}.jpg`,
    filepath: `/${key}.jpg`,
    date_taken: '2024-01-01',
    rating: 3,
    pick: 0,
    color_label: 'none',
    keywords: [],
    title: '',
    caption: '',
    copyright: '',
    width: 1000,
    height: 1000,
    instagram_posted: false,
    stack_id: null,
    stack_member_count: null,
    is_stack_representative: null,
  }
}

function seedFulfilledQuery(key: readonly unknown[], value: unknown): void {
  setEntry(JSON.stringify(key), {
    status: 'fulfilled',
    promise: Promise.resolve(value),
    value,
  })
}

describe('CatalogTab', () => {
  beforeEach(() => {
    usePageUiStore.setState({ photosPage: 1, filterStates: {} })
    localStorage.clear()
    deleteMatching(() => true)
    vi.clearAllMocks()
    apiMocks.listCatalogMock.mockResolvedValue({ images: [], total: 0 })
    apiMocks.getCatalogMonthsMock.mockResolvedValue({ months: [] })
    apiMocks.getCatalogMock.mockResolvedValue({
      catalog_path: '/test.lrcat',
      resolved_path: '/test.lrcat',
      exists: true,
      catalog_kind: 'lightroom',
      photo_count: 0,
      folder_count: null,
      unreadable_directories: [],
      picker_available: false,
    })
    apiMocks.getStackMembersMock.mockResolvedValue({ items: [] })
    apiMocks.perspectivesListMock.mockResolvedValue([])
    apiMocks.splitStackMemberMock.mockResolvedValue({
      split_out_key: 'a/b/member.jpg',
      remaining_stack: {
        stack_id: 42,
        representative_key: 'a/b/seed.jpg',
        stack_member_count: 2,
        member_keys: ['a/b/seed.jpg', 'a/b/other.jpg'],
      },
      dissolved: false,
    })
    apiMocks.setStackRepresentativeMock.mockResolvedValue({
      stack: {
        stack_id: 42,
        representative_key: 'a/b/member.jpg',
        stack_member_count: 2,
        member_keys: [],
      },
    })
    apiMocks.mergeStacksMock.mockResolvedValue({
      stack: {
        stack_id: 42,
        representative_key: 'a/b/seed.jpg',
        stack_member_count: 4,
        member_keys: [],
      },
      merged_stack_id: 7,
    })
  })

  it('shows folder Min rating empty copy in the grid when nothing is rated', async () => {
    const folderCatalog = {
      catalog_path: '/photos',
      resolved_path: '/photos',
      exists: true,
      catalog_kind: 'folder' as const,
      photo_count: 2,
      folder_count: 1,
      unreadable_directories: [],
      picker_available: false,
    }
    apiMocks.getCatalogMock.mockResolvedValue(folderCatalog)
    seedFulfilledQuery(keys.config.catalog(), folderCatalog)
    seedFulfilledQuery(keys.images.catalogList({ min_rating: 1, limit: 0, offset: 0 }), {
      images: [],
      total: 0,
    })
    seedFulfilledQuery(keys.images.catalogList({ catalog_presence: 'missing', limit: 0, offset: 0 }), {
      images: [],
      total: 0,
    })
    apiMocks.listCatalogMock.mockImplementation(async (params: Record<string, unknown> = {}) => {
      const limit = params.limit
      const minRating = params.min_rating
      if (limit === 0) {
        return { images: [], total: 0 }
      }
      if (minRating != null && Number(minRating) >= 1) {
        return { images: [], total: 0 }
      }
      return {
        images: [
          { ...catalogRow('unrated-a', 1), rating: 0 },
          { ...catalogRow('unrated-b', 2), rating: 0 },
        ],
        total: 2,
      }
    })

    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <CatalogTab />
        </Suspense>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getAllByTestId('image-tile')).toHaveLength(2)
    })

    const minRatingSelect = screen.getByLabelText(CATALOG_FILTER_LABEL_MIN_RATING)
    await act(async () => {
      fireEvent.change(minRatingSelect, { target: { value: '3' } })
    })

    await waitFor(() => {
      expect(screen.getByRole('button', { name: CATALOG_MIN_RATING_CLEAR })).toBeInTheDocument()
    })
    expect(screen.getByText(CATALOG_MIN_RATING_EMPTY_INTRO(3), { exact: false })).toBeInTheDocument()
    expect(screen.getByText(CATALOG_MIN_RATING_EMPTY_SOURCE_FOLDER, { exact: false })).toBeInTheDocument()
  })

  it('renders catalog filter labels and calls listCatalog with pagination defaults', async () => {
    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <CatalogTab />
        </Suspense>
      </MemoryRouter>,
    )

    // Keyword filter label is rendered once schema mounts.
    await waitFor(() => {
      expect(screen.getAllByText(CATALOG_FILTER_LABEL_KEYWORD).length).toBeGreaterThan(0)
      expect(screen.getAllByText(CATALOG_FILTER_LABEL_CATALOG).length).toBeGreaterThan(0)
    })

    await waitFor(() => {
      expect(apiMocks.listCatalogMock).toHaveBeenCalled()
    })
    const pageCall = apiMocks.listCatalogMock.mock.calls.find(
      (call) =>
        (call[0] as { limit?: number; offset?: number; catalog_presence?: string }).limit === 50 &&
        (call[0] as { offset?: number }).offset === 0 &&
        !(call[0] as { catalog_presence?: string }).catalog_presence,
    )
    expect(pageCall).toBeTruthy()
    const params = pageCall![0] as Record<string, unknown>
    expect(params).not.toHaveProperty('posted')
    expect(params).not.toHaveProperty('analyzed')
    expect(params).not.toHaveProperty('keyword')
  })

  it('requests quality outcomes sorted by score and filters by cull pick when asked', async () => {
    apiMocks.listCatalogMock.mockImplementation(async (params: Record<string, unknown> = {}) => {
      if (params.limit === 0) return { images: [], total: 0 }
      return {
        images: [
          {
            ...catalogRow('picked', 1),
            quality: {
              image_key: 'picked',
              bucket: 'selected',
              score: 91.5,
              rating: 5,
              label: 'Green',
              keywords: ['selected'],
              flags: { blurred: false, soft: false, highlights: false, closedEyes: false },
              sharpness: 'sharp',
              duplicate_group_id: null,
              duplicate_rank: null,
              duplicate_best: false,
              duplicate_group_size: null,
              reasons: [],
              computed_at: '2026-01-01T00:00:00+00:00',
            },
          },
        ],
        total: 1,
      }
    })

    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <CatalogTab
            includeQuality
            sortByQuality
            filterKeys={['cullBucket']}
            overlayRenderer={(image) =>
              image.quality ? <span data-testid="quality-badge">{image.quality.bucket}</span> : null
            }
          />
        </Suspense>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('quality-badge')).toHaveTextContent('selected')
    })
    const pageCall = apiMocks.listCatalogMock.mock.calls.find(
      (call) => (call[0] as { limit?: number }).limit === 50,
    )
    expect(pageCall?.[0]).toMatchObject({ include_quality: true, sort_by_quality: true })
    // Only the Cull pick filter shows in the Cull module's bar.
    expect(screen.getByLabelText('Cull pick')).toBeInTheDocument()
    expect(screen.queryByText(CATALOG_FILTER_LABEL_KEYWORD)).toBeNull()
  })

  it('sends description_search in listCatalog after debounce when description search is committed', async () => {
    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <CatalogTab />
        </Suspense>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getAllByText(CATALOG_FILTER_LABEL_KEYWORD).length).toBeGreaterThan(0)
    })
    apiMocks.listCatalogMock.mockClear()

    vi.useFakeTimers()
    const input = screen.getByLabelText(FILTER_DESCRIPTION_SEARCH_ARIA)
    act(() => {
      fireEvent.change(input, { target: { value: 'sunset' } })
    })
    act(() => {
      vi.advanceTimersByTime(350)
    })

    const withDesc = apiMocks.listCatalogMock.mock.calls.find(
      (call) => (call[0] as Record<string, unknown>)?.description_search === 'sunset',
    )
    expect(withDesc).toBeDefined()
    vi.useRealTimers()
  })

  it('shows stack badge in grid without stack action controls', async () => {
    const { rep } = stackRepAndMember()
    apiMocks.listCatalogMock.mockResolvedValue({ images: [rep], total: 1 })

    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <CatalogTab />
        </Suspense>
      </MemoryRouter>,
    )

    expect(await screen.findByText(formatStackCountBadge(3))).toBeTruthy()
    expect(apiMocks.getStackMembersMock).not.toHaveBeenCalled()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('steps through loaded catalog photos with Prev / Next in grid order', async () => {
    const keys = ['cat-a', 'cat-b', 'cat-c']
    apiMocks.listCatalogMock.mockResolvedValue({
      images: keys.map((key, i) => catalogRow(key, i + 1)),
      total: 3,
    })
    mockImageDetailModalDeps()
    mockImageDetailFilenames(keys)

    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <CatalogTab />
        </Suspense>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getAllByTestId('image-tile')).toHaveLength(3)
    })

    clickTileByKey('cat-b')
    await stepModalPrevNext('cat-a.jpg', 'cat-b.jpg', 'cat-c.jpg')
  })

  it('stays on the photo stepped to when the catalog list reloads', async () => {
    const keys = ['cat-a', 'cat-b', 'cat-c']
    apiMocks.listCatalogMock.mockImplementation(async () => ({
      images: keys.map((key, i) => catalogRow(key, i + 1)),
      total: 3,
    }))
    mockImageDetailModalDeps()
    mockImageDetailFilenames(keys)

    render(
      <MemoryRouter>
        <Suspense fallback={null}>
          <CatalogTab />
        </Suspense>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getAllByTestId('image-tile')).toHaveLength(3)
    })
    clickTileByKey('cat-b')
    await expectModalFilename('cat-b.jpg')
    clickModalNav('next')
    await expectModalFilename('cat-c.jpg')

    const calls = apiMocks.listCatalogMock.mock.calls.length
    act(() => cullingChanged())
    await waitFor(() => expect(apiMocks.listCatalogMock.mock.calls.length).toBeGreaterThan(calls))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    await expectModalFilename('cat-c.jpg')
  })

  it('a photo opened from a link that is not on the page has no Prev / Next', async () => {
    const keys = ['cat-a', 'cat-b', 'cat-c']
    apiMocks.listCatalogMock.mockResolvedValue({
      images: keys.map((key, i) => catalogRow(key, i + 1)),
      total: 3,
    })
    mockImageDetailModalDeps()
    mockImageDetailFilenames([...keys, 'elsewhere'])

    render(
      <MemoryRouter initialEntries={['/?image_key=elsewhere']}>
        <Suspense fallback={null}>
          <CatalogTab />
        </Suspense>
      </MemoryRouter>,
    )

    await expectModalFilename('elsewhere.jpg')
    expect(screen.queryByRole('button', { name: new RegExp(CULL_MODAL_PREV) })).toBeNull()
    expect(screen.queryByRole('button', { name: new RegExp(CULL_MODAL_NEXT) })).toBeNull()
  })

  function pageCalls() {
    return apiMocks.listCatalogMock.mock.calls
      .map((c) => c[0] as Record<string, unknown>)
      .filter((p) => p.limit === 50)
  }

  function renderPhotos(path = '/photos') {
    return render(
      <MemoryRouter initialEntries={[path]}>
        <Suspense fallback={null}>
          <CatalogTab />
        </Suspense>
      </MemoryRouter>,
    )
  }

  it('shows each photo its decision and why, in words', async () => {
    apiMocks.listCatalogMock.mockResolvedValue({
      images: [
        { ...catalogRow('aside', 1), decision: 'set_aside', decided_by: 'score_forecast', decided_by_profile: null },
        { ...catalogRow('mine', 2), decision: 'kept', decided_by: 'you', decided_by_profile: null },
      ],
      total: 2,
    })
    renderPhotos()
    expect(await screen.findByText(DECISION_REASON_FORECAST)).toBeInTheDocument()
    const aside = document.querySelector('[data-image-key="aside"]')!
    expect(aside).toHaveTextContent(DECISION_SET_ASIDE)
    expect(document.querySelector('[data-image-key="mine"]')).toHaveTextContent(DECISION_KEPT_BY_YOU)
  })

  it('says which signal set a photo aside, and filters by it', async () => {
    apiMocks.listCatalogMock.mockResolvedValue({
      images: [
        {
          ...catalogRow('soft', 1),
          decision: 'set_aside',
          decided_by: 'signal',
          decided_by_profile: null,
          decided_by_signal: 'sharpness',
          decided_by_signal_threshold: 10,
        },
      ],
      total: 1,
    })
    renderPhotos('/photos?why=signal')
    expect(await screen.findByText('Sharpness: too blurred (cut 10)')).toBeInTheDocument()
    await waitFor(() => expect(pageCalls().some((p) => p.why === 'signal')).toBe(true))
  })

  it('opens filtered by the decision a link names', async () => {
    renderPhotos('/photos?decision=set_aside&why=score_forecast')
    await waitFor(() =>
      expect(pageCalls().some((p) => p.decision === 'set_aside' && p.why === 'score_forecast')).toBe(true),
    )
  })

  it('shows only the Worth showing photos a Rediscover link names, with a way back', async () => {
    apiMocks.listCatalogMock.mockResolvedValue({
      images: [catalogRow('strong', 1), catalogRow('other', 2)],
      total: 2,
    })
    renderPhotos('/photos?worth_showing=true')
    expect(await screen.findByRole('heading', { name: 'Worth showing' })).toBeInTheDocument()
    expect(screen.getByText('2 photos')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Rediscover/ })).toHaveAttribute('href', '/rediscover')
    await waitFor(() => expect(pageCalls().every((p) => p.worth_showing === true)).toBe(true))
  })

  it('opens a Rediscover list in its own ranking, with the date sorts still offered', async () => {
    renderPhotos('/photos?worth_showing=true')
    expect(await screen.findByRole('heading', { name: 'Worth showing' })).toBeInTheDocument()
    await waitFor(() => {
      const last = pageCalls().at(-1)!
      expect(last.worth_showing).toBe(true)
      expect(last.sort_by_date).toBeUndefined()
    })
    expect(screen.getByRole('option', { name: 'Ranked, as in Rediscover' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Newest first' })).toBeInTheDocument()
  })

  it('shows the photos a perspective carries in Your style, by its name', async () => {
    apiMocks.perspectivesListMock.mockResolvedValue([{ slug: 'street', display_name: 'Street' }])
    renderPhotos('/photos?strongest_for=street')
    expect(await screen.findByRole('heading', { name: 'Your style: Street' })).toBeInTheDocument()
    await waitFor(() => expect(pageCalls().some((p) => p.strongest_for === 'street')).toBe(true))
  })

  it('keeps the filters and the page when a photo is opened and closed, and when Photos is left and reopened', async () => {
    const keys = ['cat-a', 'cat-b', 'cat-c']
    apiMocks.listCatalogMock.mockImplementation(async (params: Record<string, unknown> = {}) =>
      params.limit === 0 ? { images: [], total: 0 } : { images: keys.map((key, i) => catalogRow(key, i + 1)), total: 120 },
    )
    mockImageDetailModalDeps()
    mockImageDetailFilenames(keys)

    const first = renderPhotos('/photos?decision=set_aside')
    await waitFor(() => expect(screen.getAllByTestId('image-tile')).toHaveLength(3))
    await waitFor(() => expect(pageCalls().at(-1)).toMatchObject({ decision: 'set_aside', offset: 0 }))
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(() => expect(pageCalls().at(-1)).toMatchObject({ decision: 'set_aside', offset: 50 }))

    clickTileByKey('cat-b')
    await expectModalFilename('cat-b.jpg')
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(pageCalls().at(-1)).toMatchObject({ decision: 'set_aside', offset: 50 })
    expect(screen.getAllByTestId('image-tile')).toHaveLength(3)

    expect(screen.getByDisplayValue(DECISION_SET_ASIDE)).toBeInTheDocument()

    first.unmount()
    renderPhotos('/photos')
    await waitFor(() => expect(screen.getAllByTestId('image-tile')).toHaveLength(3))
    expect(screen.getByDisplayValue(DECISION_SET_ASIDE)).toBeInTheDocument()
    expect(usePageUiStore.getState().photosPage).toBe(2)
    expect(pageCalls().every((p) => p.offset === 0 || p.offset === 50)).toBe(true)
    expect(pageCalls().at(-1)).toMatchObject({ decision: 'set_aside', offset: 50 })
  })

  it('Back with a photo open closes the photo and stays on Photos', async () => {
    const keys = ['cat-a', 'cat-b']
    apiMocks.listCatalogMock.mockResolvedValue({ images: keys.map((key, i) => catalogRow(key, i + 1)), total: 2 })
    mockImageDetailModalDeps()
    mockImageDetailFilenames(keys)
    let goBack = () => {}
    function BackButton() {
      const navigate = useNavigate()
      goBack = () => navigate(-1)
      return null
    }
    render(
      <MemoryRouter initialEntries={['/', '/photos']} initialIndex={1}>
        <BackButton />
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<p>home page</p>} />
            <Route path="/photos" element={<CatalogTab />} />
          </Routes>
        </Suspense>
      </MemoryRouter>,
    )
    await waitFor(() => expect(screen.getAllByTestId('image-tile')).toHaveLength(2))

    clickTileByKey('cat-a')
    await expectModalFilename('cat-a.jpg')
    clickModalNav('next')
    await expectModalFilename('cat-b.jpg')

    act(() => goBack())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText('home page')).toBeNull()
    expect(screen.getAllByTestId('image-tile')).toHaveLength(2)

    act(() => goBack())
    expect(await screen.findByText('home page')).toBeInTheDocument()
  })

  it('keeps or sets aside a selection in one action, saying Fixer does not learn from it yet', async () => {
    const keys = ['cat-a', 'cat-b', 'cat-c']
    apiMocks.listCatalogMock.mockResolvedValue({
      images: keys.map((key, i) => catalogRow(key, i + 1)),
      total: 3,
    })
    apiMocks.keepPhotosMock.mockResolvedValue({ kept: ['cat-a', 'cat-c'], job_id: null, waiting_for_ai_helper: 2 })
    apiMocks.setAsidePhotosMock.mockResolvedValue({ set_aside: ['cat-b'] })
    renderPhotos()

    fireEvent.click(await screen.findByRole('checkbox', { name: DECISION_SELECT_PHOTO('cat-a.jpg') }))
    fireEvent.click(screen.getByRole('checkbox', { name: DECISION_SELECT_PHOTO('cat-c.jpg') }))
    expect(screen.getByText(DECISION_OVERRULE_HINT)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: DECISION_KEEP_N(2) }))
    await waitFor(() => expect(apiMocks.keepPhotosMock).toHaveBeenCalledWith(['cat-a', 'cat-c']))
    expect(await screen.findByText('Kept 2 photos. 2 descriptions wait for an AI helper.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: DECISION_SELECT_PHOTO('cat-b.jpg') }))
    fireEvent.click(screen.getByRole('button', { name: DECISION_SET_ASIDE_N(1) }))
    await waitFor(() => expect(apiMocks.setAsidePhotosMock).toHaveBeenCalledWith(['cat-b']))
    expect(await screen.findByText('Set aside 1 photo. Nothing was written to Lightroom.')).toBeInTheDocument()
  })
  it('selects every photo on the page at once and clears the selection', async () => {
    const photos = ['cat-a', 'cat-b', 'cat-c']
    apiMocks.listCatalogMock.mockResolvedValue({
      images: photos.map((key, i) => catalogRow(key, i + 1)),
      total: 3,
    })
    renderPhotos()
    await waitFor(() => expect(screen.getAllByTestId('image-tile')).toHaveLength(3))
    const pageBox = screen.getByRole('checkbox', { name: CATALOG_SELECT_PAGE })
    fireEvent.click(pageBox)
    for (const key of photos) {
      expect(screen.getByRole('checkbox', { name: DECISION_SELECT_PHOTO(`${key}.jpg`) })).toBeChecked()
    }
    expect(pageBox).toBeChecked()
    expect(screen.getByRole('button', { name: DECISION_KEEP_N(3) })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: DECISION_CLEAR_SELECTION }))
    for (const key of photos) {
      expect(screen.getByRole('checkbox', { name: DECISION_SELECT_PHOTO(`${key}.jpg`) })).not.toBeChecked()
    }
  })

  it('offers the whole view to a module that listens, and hands it the view query', async () => {
    apiMocks.listCatalogMock.mockResolvedValue({
      images: [catalogRow('cat-a', 1), catalogRow('cat-b', 2)],
      total: 42040,
    })
    const onSelectionChange = vi.fn()
    render(
      <MemoryRouter initialEntries={['/cull?folder=%2Fshoots%2Fwedding']}>
        <Suspense fallback={null}>
          <CatalogTab onSelectionChange={onSelectionChange} hideDecisionBar />
        </Suspense>
      </MemoryRouter>,
    )
    const selectAll = await screen.findByRole('button', { name: CATALOG_SELECT_ALL(42040) })
    fireEvent.click(selectAll)
    expect(await screen.findByText(CATALOG_SELECT_ALL_ACTIVE(42040))).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: DECISION_SELECT_PHOTO('cat-a.jpg') })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: CATALOG_SELECT_PAGE })).toBeChecked()
    const last = onSelectionChange.mock.calls.at(-1)?.[0] as CatalogSelection
    expect(last.allMatching).toBe(true)
    expect(last.total).toBe(42040)
    expect(last.keys).toEqual([])
    expect(last.catalogQuery).toMatchObject({ folder: '/shoots/wedding' })
    expect(last.catalogQuery).not.toHaveProperty('limit')
    expect(last.catalogQuery).not.toHaveProperty('offset')

    fireEvent.click(screen.getByRole('button', { name: CATALOG_SELECT_ALL_CLEAR }))
    await waitFor(() => expect(onSelectionChange.mock.calls.at(-1)?.[0]).toMatchObject({ allMatching: false, keys: [] }))
  })

  it('drops a selection made in another folder when the folder changes', async () => {
    apiMocks.listCatalogMock.mockResolvedValue({
      images: [catalogRow('cat-a', 1)],
      total: 42040,
    })
    const onSelectionChange = vi.fn()
    function FolderLink() {
      const navigate = useNavigate()
      return (
        <button type="button" onClick={() => navigate('/cull?folder=%2Fshoots%2Fother')}>
          other folder
        </button>
      )
    }
    render(
      <MemoryRouter initialEntries={['/cull?folder=%2Fshoots%2Fwedding']}>
        <FolderLink />
        <Suspense fallback={null}>
          <CatalogTab onSelectionChange={onSelectionChange} hideDecisionBar />
        </Suspense>
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: CATALOG_SELECT_ALL(42040) }))
    expect(await screen.findByText(CATALOG_SELECT_ALL_ACTIVE(42040))).toBeInTheDocument()
    expect((onSelectionChange.mock.calls.at(-1)?.[0] as CatalogSelection).allMatching).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'other folder' }))
    await waitFor(() => {
      const last = onSelectionChange.mock.calls.at(-1)?.[0] as CatalogSelection
      expect(last.allMatching).toBe(false)
    })
    expect(screen.queryByText(CATALOG_SELECT_ALL_ACTIVE(42040))).not.toBeInTheDocument()
  })
})
