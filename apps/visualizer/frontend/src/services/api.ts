import {
  appModelsChanged,
  catalogCacheBuildSignalsChanged,
  catalogLibraryChanged,
  cullingChanged,
  cullingModelsChanged,
  cullingProfilesChanged,
  imageDetailChanged,
  invalidate,
  invalidateAll,
  keys,
  lightroomWritten,
  patchMatching,
  perspectivesChanged,
  prefixOf,
  providersChanged,
  stacksChanged,
} from '../data'
import type {
  CatalogImage,
  CatalogImageInput,
  CatalogSimilarityGroup,
  CatalogSimilarityGroupsResponse,
  IdentityPerPerspectiveScore,
  ImageDetailResponse,
  ImageView,
  InstagramPostedResponse,
} from '../types/catalog'
import type {
  CatalogChangeMode,
  ConfigCatalogChangePreviewResponse,
  ConfigCatalogGetResponse,
  ConfigCatalogPickFolderResponse,
  ConfigCatalogPickResponse,
  ConfigCatalogPutResponse,
  ConfigStackDetectionGetResponse,
  ConfigStackDetectionPutResponse,
} from '../types/config'
import type {
  DescriptionGenerateResponse,
  DescriptionGetResponse,
  DescriptionItem,
  DescriptionsListResponse,
  ImageDescription,
  ImageDescriptionComposition,
  ImageDescriptionPerspectives,
  ImageDescriptionTechnical,
} from '../types/descriptions'
import type {
  FrameSubstanceOverrideResponse,
  FrameSubstanceResponse,
} from '../types/frameSubstance'
export type {
  FrameSubstanceInstrument,
  FrameSubstanceOverrideResponse,
  FrameSubstanceResponse,
} from '../types/frameSubstance'
import type { Job, JobsGetOptions, JobsHealth, JobsListResponse } from '../types/job'
import type { Run, RunDecision, RunsListResponse } from '../types/run'
import type { AiHelperTestResult, AiHelpersStatus } from '../types/aiHelpers'
import type {
  PerspectiveDetail,
  PerspectiveScore,
  PerspectiveSummary,
} from '../types/perspectives'
import type {
  DescriptionModel,
  DescriptionModelsResponse,
  Provider,
  ProviderDefaults,
  ProviderModel,
} from '../types/providers'
import type {
  ImageScoreRow,
  ScoresCurrentResponse,
  ScoresHistoryResponse,
} from '../types/scores'
import type {
  StackMergeResponse,
  StackRepresentativeResponse,
  StackSplitMemberResponse,
  StackSuggestion,
  StackSuggestionAcceptResponse,
  StackSuggestionsResponse,
} from '../types/stacks'
import type { components, paths } from '../types/api.gen'
import type {
  IdentityBestPhotoItem,
  IdentityBestPhotosMeta,
  IdentityBestPhotosResponse,
  MirrorExemplar,
  MirrorLensExemplarsResponse,
  MirrorMeta,
  MirrorOtherLens,
  MirrorResponse,
  MirrorTechniqueSection,
  PostNextCandidate,
  PostNextSuggestionsMeta,
  PostNextSuggestionsResponse,
} from '../types/identity'
import type {
  CachePipelineRun,
  CachePipelineStatus,
  CacheStatus,
  InsightsSummary,
  PerspectiveCoverageRow,
  Stats,
  SystemStatusResponse,
  VisionModelsResponse,
} from '../types/system'
import { API_DEFAULT_URL } from '../constants/strings'
import { fetchWithTimeout } from './fetchWithTimeout'

export type {
  IdentityBestPhotoItem,
  IdentityBestPhotosMeta,
  IdentityBestPhotosResponse,
  MirrorExemplar,
  MirrorLensExemplarsResponse,
  MirrorMeta,
  MirrorOtherLens,
  MirrorResponse,
  MirrorTechniqueSection,
  PostNextCandidate,
  PostNextSuggestionsMeta,
  PostNextSuggestionsResponse,
}
export type {
  CachePipelineRun,
  CachePipelineStatus,
  CacheStatus,
  InsightsSummary,
  PerspectiveCoverageRow,
  Stats,
  SystemStatusResponse,
  VisionModelsResponse,
}
export type {
  DescriptionGenerateResponse,
  DescriptionGetResponse,
  DescriptionItem,
  DescriptionsListResponse,
  ImageDescription,
  ImageDescriptionComposition,
  ImageDescriptionPerspectives,
  ImageDescriptionTechnical,
  ImageScoreRow,
  ScoresCurrentResponse,
  ScoresHistoryResponse,
}
export type {
  CatalogImage,
  CatalogImageInput,
  CatalogSimilarityGroup,
  CatalogSimilarityGroupsResponse,
  IdentityPerPerspectiveScore,
  ImageDetailResponse,
  ImageView,
  Job,
  JobsGetOptions,
  JobsHealth,
  JobsListResponse,
  StackMergeResponse,
  StackRepresentativeResponse,
  StackSplitMemberResponse,
  StackSuggestion,
  StackSuggestionAcceptResponse,
  StackSuggestionsResponse,
}
export type { AiHelperTestResult, AiHelpersStatus }
export type {
  DescriptionModel,
  DescriptionModelsResponse,
  PerspectiveDetail,
  PerspectiveScore,
  PerspectiveSummary,
  Provider,
  ProviderDefaults,
  ProviderModel,
}

const API_URL = import.meta.env.VITE_API_URL || API_DEFAULT_URL

/** Outlasts the backend's own dialog timeout, so the server's error is what surfaces. */
const CATALOG_PICK_TIMEOUT_MS = 6 * 60 * 1000

export class ApiRequestError extends Error {
  readonly validationErrors: readonly { field: string; message: string }[]

  constructor(message: string, validationErrors: readonly { field: string; message: string }[] = []) {
    super(message)
    this.name = 'ApiRequestError'
    this.validationErrors = validationErrors
  }
}

async function readJsonBody(response: Response): Promise<unknown> {
  if (typeof response.json === 'function') {
    try {
      return await response.json()
    } catch {
      /* fall through — some environments expose json() but need text() */
    }
  }
  if (typeof response.text === 'function') {
    const text = await response.text()
    if (!text.trim()) {
      throw new Error('Unexpected end of JSON input')
    }
    try {
      return JSON.parse(text) as unknown
    } catch {
      throw new Error('Unexpected end of JSON input')
    }
  }
  throw new Error('Unexpected end of JSON input')
}

async function request<T>(path: string, options?: RequestInit, timeoutMs?: number): Promise<T> {
  const response = await fetchWithTimeout(
    `${API_URL}${path}`,
    {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
    },
    timeoutMs,
  )

  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`
    let parsed: unknown
    if (typeof response.text === 'function') {
      const text = await response.text()
      if (text.trim()) {
        try {
          parsed = JSON.parse(text) as unknown
        } catch {
          parsed = undefined
        }
      }
    } else if (typeof response.json === 'function') {
      try {
        parsed = await response.json()
      } catch {
        parsed = undefined
      }
    }
    if (parsed && typeof parsed === 'object') {
      const body = parsed as { error?: unknown; validation_errors?: { field: string; message: string }[] }
      if (typeof body.error === 'string') detail = body.error
      const validationErrors = Array.isArray(body.validation_errors) ? body.validation_errors : []
      if (typeof body.error === 'string' || validationErrors.length > 0) {
        throw new ApiRequestError(detail, validationErrors)
      }
    }
    throw new Error(detail)
  }

  return (await readJsonBody(response)) as T
}

async function requestVoid(path: string, options?: RequestInit): Promise<void> {
  const response = await fetchWithTimeout(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  })

  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`
    try {
      const body = await response.json()
      if (body && typeof (body as { error?: unknown }).error === 'string') {
        detail = (body as { error: string }).error
      }
    } catch {
      /* ignore non-JSON error bodies */
    }
    throw new Error(detail)
  }
}

export const PerspectivesAPI = {
  list: (params?: { active_only?: boolean }) => {
    const sp = new URLSearchParams()
    if (params?.active_only) sp.set('active_only', 'true')
    const qs = sp.toString()
    return request<PerspectiveSummary[]>(`/perspectives/${qs ? `?${qs}` : ''}`)
  },

  get: (slug: string) =>
    request<PerspectiveDetail>(`/perspectives/${encodeURIComponent(slug)}`),

  create: async (body: {
    slug: string
    display_name: string
    prompt_markdown: string
    description?: string
    active?: boolean
  }) => {
    const result = await request<PerspectiveDetail>('/perspectives/', {
      method: 'POST',
      body: JSON.stringify(body),
    })
    perspectivesChanged()
    return result
  },

  update: async (slug: string, body: Record<string, unknown>) => {
    const result = await request<PerspectiveDetail>(`/perspectives/${encodeURIComponent(slug)}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    })
    perspectivesChanged()
    return result
  },

  remove: async (slug: string) => {
    await requestVoid(`/perspectives/${encodeURIComponent(slug)}`, { method: 'DELETE' })
    perspectivesChanged()
  },

  resetDefault: async (slug: string) => {
    const result = await request<PerspectiveDetail>(
      `/perspectives/${encodeURIComponent(slug)}/reset-default`,
      { method: 'POST' },
    )
    perspectivesChanged()
    return result
  },
}

export const CULLING_JOB_TYPE = 'batch_cull_photos_before_scoring' as const

/** The Cull module's run: measures the enabled local signals over a selection and decides it, no model. */
export const CULL_LOCAL_SIGNALS_JOB_TYPE = 'batch_cull_local_signals' as const
/** The buckets the Cull quality pass assigns. */
/** A pick bucket; a photo with no pick (manual mode, unflagged in assisted mode) has `null`. */
export type QualityBucket = NonNullable<NonNullable<components['schemas']['QualityOutcomeResponse']>['bucket']>
export type QualityOutcome = components['schemas']['QualityOutcomeResponse']
export type CullQualityPreferences = components['schemas']['CullQualityPreferences']
export type CullQualityPreferencesPatch = components['schemas']['CullQualityPreferencesPatch']
export type CullQualitySummary = components['schemas']['CullQualitySummaryResponse']

/** Runs: what Fixer is doing and has done. Stop and Resume are `JobsAPI.cancel` and `JobsAPI.retry`. */
export const RunsAPI = {
  list: (params: { state: 'active' | 'past'; limit?: number; offset?: number }) => {
    const sp = new URLSearchParams({ state: params.state })
    if (params.limit !== undefined) sp.set('limit', String(params.limit))
    if (params.offset !== undefined) sp.set('offset', String(params.offset))
    return request<RunsListResponse>(`/runs/?${sp.toString()}`)
  },

  get: (id: string) => request<Run>(`/runs/${encodeURIComponent(id)}`),

  /** Retry when the limit resets: the paused run waits and goes on by itself. */
  waitForLimit: (id: string) =>
    request<Run>(`/runs/${encodeURIComponent(id)}/wait-for-limit`, { method: 'POST' }),

  /** Switch model for this run, and continue it. */
  switchModel: (id: string, body: { provider_id: string; model: string }) =>
    request<Run>(`/runs/${encodeURIComponent(id)}/switch-model`, { method: 'POST', body: JSON.stringify(body) }),
}

export const AiHelpersAPI = {
  status: () => request<AiHelpersStatus>('/ai-helpers/'),

  /** Send one photo to the describe model, or to a model being chosen (`save` keeps it only if it answers). */
  testDescribe: async (body: { provider_id?: string | null; model?: string | null; save?: boolean } = {}) => {
    const result = await request<AiHelperTestResult>('/ai-helpers/describe/test', {
      method: 'POST',
      body: JSON.stringify(body),
    }, 180_000)
    providersChanged()
    return result
  },

  /** Agree to send photos to an online provider, or withdraw it. */
  setConsent: async (providerId: string, given: boolean) => {
    const result = await request<Provider>(`/providers/${encodeURIComponent(providerId)}/consent`, {
      method: 'PUT',
      body: JSON.stringify({ given }),
    })
    providersChanged()
    return result
  },
}

export const JobsAPI = {
  list: (params?: { status?: string; limit?: number; offset?: number }) => {
    const sp = new URLSearchParams()
    if (params?.status) sp.set('status', params.status)
    if (params?.limit !== undefined) sp.set('limit', String(params.limit))
    if (params?.offset !== undefined) sp.set('offset', String(params.offset))
    const qs = sp.toString()
    return request<JobsListResponse>(`/jobs/${qs ? `?${qs}` : ''}`)
  },

  get: (id: string, options?: JobsGetOptions) => {
    const sp = new URLSearchParams()
    if (options?.logs_limit !== undefined) {
      sp.set('logs_limit', String(options.logs_limit))
    }
    const qs = sp.toString()
    return request<Job>(`/jobs/${id}${qs ? `?${qs}` : ''}`)
  },

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  create: async (type: string, metadata?: Record<string, any>) => {
    const job = await request<Job>('/jobs/', {
      method: 'POST',
      body: JSON.stringify({ type, metadata }),
    })
    invalidateAll(keys.jobs.listAll())
    invalidateAll(prefixOf(keys.jobs.health(), 1))
    if (type === 'catalog_cache_build') {
      catalogCacheBuildSignalsChanged()
    }
    if (type === 'batch_catalog_similarity') {
      invalidateAll(keys.catalog.similarity.groupsAll())
    }
    const pipelineJobTypes = new Set([
      'catalog_cache_build',
      'catalog_sync',
      'batch_embed_image',
      'batch_stack_detect',
      'batch_catalog_similarity',
    ])
    if (pipelineJobTypes.has(type)) {
      invalidateAll(prefixOf(keys.catalog.cache.pipelineStatus(), 1))
    }
    return job
  },

  getActive: () =>
    request<Job[]>('/jobs/active'),

  cancel: async (id: string) => {
    await requestVoid(`/jobs/${id}`, { method: 'DELETE' })
    // jobs.list is patched in-place via the job_updated socket event so we
    // don't invalidate here (that would wipe the cache and trigger Suspense).
    invalidateAll(prefixOf(keys.jobs.health(), 1))
  },

  retry: async (id: string) => {
    const job = await request<Job>(`/jobs/${id}/retry`, { method: 'POST' })
    // jobs.list patched via socket; detail is updated via setLocalJob in the
    // modal — invalidating the detail cache would cause a Suspense flash there.
    invalidateAll(prefixOf(keys.jobs.health(), 1))
    return job
  },

  health: () =>
    request<JobsHealth>('/jobs/health'),
}

export const ConfigAPI = {
  getCatalog: () =>
    request<ConfigCatalogGetResponse>('/config/catalog'),

  /**
   * Opens a file dialog on the machine running the backend and resolves once the
   * user answers it, so the deadline is a human's, not a server's.
   */
  pickCatalog: () =>
    request<ConfigCatalogPickResponse>(
      '/config/catalog/pick',
      { method: 'POST' },
      CATALOG_PICK_TIMEOUT_MS,
    ),

  pickFolderCatalog: () =>
    request<ConfigCatalogPickFolderResponse>(
      '/config/catalog/pick-folder',
      { method: 'POST' },
      CATALOG_PICK_TIMEOUT_MS,
    ),

  previewCatalogChange: (catalogPath: string) =>
    request<ConfigCatalogChangePreviewResponse>('/config/catalog/change-preview', {
      method: 'POST',
      body: JSON.stringify({ catalog_path: catalogPath }),
    }),

  putCatalog: async (catalogPath: string, change: CatalogChangeMode) => {
    const result = await request<ConfigCatalogPutResponse>('/config/catalog', {
      method: 'PUT',
      body: JSON.stringify({ catalog_path: catalogPath, change }),
    })
    catalogLibraryChanged()
    return result
  },

  getStackDetection: () =>
    request<ConfigStackDetectionGetResponse>('/config/stack-detection'),

  putStackDetection: async (stackBurstDeltaMs: number) => {
    const result = await request<ConfigStackDetectionPutResponse>(
      '/config/stack-detection',
      {
        method: 'PUT',
        body: JSON.stringify({ stack_burst_delta_ms: stackBurstDeltaMs }),
      },
    )
    invalidateAll(prefixOf(keys.jobs.health(), 1))
    return result
  },
}

/** Query params shared by catalog list and CLIP similar (backend mirrors filters). */
type CatalogListQueryFromOpenApi = NonNullable<
  paths['/api/images/catalog']['get']['parameters']['query']
>

export type CatalogListQueryParams = {
  posted?: boolean
  analyzed?: boolean | null
  month?: string
  keyword?: string
  min_rating?: number
  date_from?: string
  date_to?: string
  color_label?: string
  description_search?: string
  score_perspective?: string
  min_score?: number
  min_score_on_active?: number
  burst_stack?: boolean
  flagged?: boolean
  sort_by_score?: 'asc' | 'desc'
  sort_by_date?: 'newest' | 'oldest'
  limit?: number
  offset?: number
  cull_catalog?: boolean
  kept_by_you?: boolean
  /** A run's id: only the photos it works on. */
  run?: string
  run_decision?: RunDecision
  /** Only the Worth showing list. */
  worth_showing?: boolean
  /** Only photos under this folder, at any depth. */
  folder?: string
  /** Only the photos this perspective carries in Your style. */
  strongest_for?: string
  /** Attach the local-signal readouts to each row (the Cull gallery). */
  include_signals?: boolean
  /** Order photos by the Cull entry order (never-culled first, then set aside, then kept). */
  sort_by_signal?: 'cull'
  /** Attach the Cull quality pass outcome to each row (the Cull gallery). */
  include_quality?: boolean
  /** Only photos the quality pass put in this bucket. */
  cull_bucket?: QualityBucket
  /** Order photos by their quality score, highest first. */
  sort_by_quality?: boolean
} & Pick<CatalogListQueryFromOpenApi, 'catalog_presence' | 'decision' | 'why'>

function appendCatalogListSearchParams(
  searchParams: URLSearchParams,
  params: CatalogListQueryParams | undefined,
) {
  if (!params) return
  if (params.posted !== undefined) {
    searchParams.set('posted', params.posted ? 'true' : 'false')
  }
  if (params.analyzed === true) {
    searchParams.set('analyzed', 'true')
  } else if (params.analyzed === false) {
    searchParams.set('analyzed', 'false')
  }
  if (params.month) searchParams.set('month', params.month)
  if (params.keyword) searchParams.set('keyword', params.keyword)
  if (params.min_rating !== undefined) {
    searchParams.set('min_rating', String(params.min_rating))
  }
  if (params.date_from) searchParams.set('date_from', params.date_from)
  if (params.date_to) searchParams.set('date_to', params.date_to)
  if (params.color_label) searchParams.set('color_label', params.color_label)
  if (params.description_search) {
    searchParams.set('description_search', params.description_search)
  }
  if (params.score_perspective) searchParams.set('score_perspective', params.score_perspective)
  if (params.min_score !== undefined) searchParams.set('min_score', String(params.min_score))
  if (params.min_score_on_active !== undefined) {
    searchParams.set('min_score_on_active', String(params.min_score_on_active))
  }
  if (params.burst_stack === true) searchParams.set('burst_stack', 'true')
  else if (params.burst_stack === false) searchParams.set('burst_stack', 'false')
  if (params.flagged === true) searchParams.set('flagged', 'true')
  else if (params.flagged === false) searchParams.set('flagged', 'false')
  if (params.sort_by_score) searchParams.set('sort_by_score', params.sort_by_score)
  if (params.sort_by_date) searchParams.set('sort_by_date', params.sort_by_date)
  if (params.limit !== undefined) searchParams.set('limit', String(params.limit))
  if (params.offset !== undefined) searchParams.set('offset', String(params.offset))
  if (params.cull_catalog === true) searchParams.set('cull_catalog', 'true')
  if (params.catalog_presence) searchParams.set('catalog_presence', params.catalog_presence)
  if (params.decision) searchParams.set('decision', params.decision)
  if (params.why) searchParams.set('why', params.why)
  if (params.kept_by_you === true) searchParams.set('kept_by_you', 'true')
  else if (params.kept_by_you === false) searchParams.set('kept_by_you', 'false')
  if (params.run) searchParams.set('run', params.run)
  if (params.run_decision) searchParams.set('run_decision', params.run_decision)
  if (params.worth_showing === true) searchParams.set('worth_showing', 'true')
  if (params.strongest_for) searchParams.set('strongest_for', params.strongest_for)
  if (params.folder) searchParams.set('folder', params.folder)
  if (params.include_signals === true) searchParams.set('include_signals', 'true')
  if (params.sort_by_signal === 'cull') searchParams.set('sort_by_signal', 'cull')
  if (params.include_quality === true) searchParams.set('include_quality', 'true')
  if (params.cull_bucket) searchParams.set('cull_bucket', params.cull_bucket)
  if (params.sort_by_quality === true) searchParams.set('sort_by_quality', 'true')
}

export const SystemAPI = {
  status: () =>
    request<SystemStatusResponse>('/status'),

  stats: () =>
    request<Stats>('/stats'),

  insightsSummary: () =>
    request<InsightsSummary>('/insights-summary'),

  visionModels: () =>
    request<VisionModelsResponse>('/vision-models'),

  cacheStatus: () =>
    request<CacheStatus>('/cache/status'),

  cachePipelineStatus: () =>
    request<CachePipelineStatus>('/cache/pipeline-status'),

  clipModel: () =>
    request<components['schemas']['ClipModelStatus']>('/clip-model'),

  thirdPartyNoticesUrl: () => `${API_URL}/system/third-party-notices`,

  thirdPartyNoticesAvailable: async () => {
    const res = await fetch(`${API_URL}/system/third-party-notices`, { method: 'HEAD' })
    return res.ok
  },

  thirdPartyNotices: async () => {
    const res = await fetch(`${API_URL}/system/third-party-notices`)
    if (!res.ok) {
      const message =
        res.status === 404
          ? 'Open source license notices are not available in this build.'
          : `Could not load open source license notices (${res.status}).`
      throw new ApiRequestError(message)
    }
    return res.text()
  },
}

export const ImagesAPI = {
  getCatalogMonths: () =>
    request<{ months: string[] }>('/images/catalog/months'),

  /** Catalog browse; use listCatalog(params) with optional filters. */
  listCatalog: (params?: CatalogListQueryParams) => {
    const searchParams = new URLSearchParams()
    appendCatalogListSearchParams(searchParams, params)
    const qs = searchParams.toString()
    return request<{ total: number; images: CatalogImage[] }>(
      `/images/catalog${qs ? `?${qs}` : ''}`
    )
  },

  /**
   * Single-image detail for the consolidated image-view modal. Always fetched
   * on modal open so tiles can pass just `image_type` + `key` without worrying
   * about partial list-row data (see consolidate-image-metadata plan).
   */
  getImageDetail: (
    image_type: 'catalog',
    image_key: string,
    params?: { score_perspective?: string },
  ) => {
    const qs = params?.score_perspective
      ? `?score_perspective=${encodeURIComponent(params.score_perspective)}`
      : ''
    return request<ImageDetailResponse>(
      `/images/${image_type}/${encodeURIComponent(image_key)}${qs}`,
    )
  },

  getFolderXmpDetail: (image_key: string) =>
    request<FolderXmpDetailResponse>(
      `/images/catalog/${encodeURIComponent(image_key)}/xmp`,
    ),

  listCatalogSimilarityGroups: (params?: { limit?: number; offset?: number }) => {
    const sp = new URLSearchParams()
    if (params?.limit !== undefined) sp.set('limit', String(params.limit))
    if (params?.offset !== undefined) sp.set('offset', String(params.offset))
    const qs = sp.toString()
    return request<CatalogSimilarityGroupsResponse>(
      `/images/catalog-similarity-groups${qs ? `?${qs}` : ''}`,
    )
  },

  listStackSuggestions: (params?: { limit?: number; offset?: number }) => {
    const sp = new URLSearchParams()
    if (params?.limit !== undefined) sp.set('limit', String(params.limit))
    if (params?.offset !== undefined) sp.set('offset', String(params.offset))
    const qs = sp.toString()
    return request<StackSuggestionsResponse>(
      `/images/stacks/suggestions${qs ? `?${qs}` : ''}`,
    )
  },

  acceptStackSuggestion: async (imageKeyA: string, imageKeyB: string) => {
    const result = await request<StackSuggestionAcceptResponse>(
      '/images/stacks/suggestions/accept',
      {
        method: 'POST',
        body: JSON.stringify({ image_key_a: imageKeyA, image_key_b: imageKeyB }),
      },
    )
    stacksChanged()
    return result
  },

  rejectStackSuggestion: async (imageKeyA: string, imageKeyB: string) => {
    const result = await request<{ image_key_a: string; image_key_b: string; rejected: boolean }>(
      '/images/stacks/suggestions/reject',
      {
        method: 'POST',
        body: JSON.stringify({ image_key_a: imageKeyA, image_key_b: imageKeyB }),
      },
    )
    stacksChanged()
    return result
  },

  getStackMembers: (stackId: number) =>
    request<{ items: CatalogImage[] }>(`/images/stacks/${stackId}/members`),

  splitStackMember: async (stackId: number, imageKey: string) => {
    const result = await request<StackSplitMemberResponse>(
      `/images/stacks/${stackId}/split-member`,
      {
        method: 'POST',
        body: JSON.stringify({ image_key: imageKey }),
      },
    )
    stacksChanged()
    return result
  },

  mergeStacks: async (targetStackId: number, sourceStackId: number) => {
    const result = await request<StackMergeResponse>(`/images/stacks/${targetStackId}/merge`, {
      method: 'POST',
      body: JSON.stringify({ source_stack_id: sourceStackId }),
    })
    stacksChanged()
    return result
  },

  setStackRepresentative: async (stackId: number, imageKey: string) => {
    const result = await request<StackRepresentativeResponse>(
      `/images/stacks/${stackId}/representative`,
      {
        method: 'POST',
        body: JSON.stringify({ image_key: imageKey }),
      },
    )
    stacksChanged()
    return result
  },

  setInstagramPosted: async (imageKey: string, posted: boolean) => {
    const result = await request<InstagramPostedResponse>(
      `/images/catalog/${encodeURIComponent(imageKey)}/instagram-posted`,
      {
        method: 'PATCH',
        body: JSON.stringify({ posted }),
      },
    )
    const detailPrefix = JSON.stringify(['images.detail']).slice(0, -1)
    patchMatching(
      (k) => k.startsWith(detailPrefix) && k.includes(imageKey),
      (raw) => ({ ...(raw as ImageView), instagram_posted: posted }),
    )
    const catalogPrefix = JSON.stringify(['images.catalog']).slice(0, -1)
    patchMatching(
      (k) => k.startsWith(catalogPrefix),
      (raw) => {
        const resp = raw as { images?: CatalogImage[]; items?: CatalogImage[] }
        const patchList = (rows: CatalogImage[] | undefined) =>
          rows?.map((row) =>
            row.key === imageKey ? { ...row, instagram_posted: posted } : row,
          )
        if (resp.images) {
          return { ...resp, images: patchList(resp.images) }
        }
        if (resp.items) {
          return { ...resp, items: patchList(resp.items) }
        }
        return raw
      },
    )
    stacksChanged()
    return result
  },
}

export const FrameSubstanceAPI = {
  get: (imageKey: string) =>
    request<FrameSubstanceResponse>(
      `/images/catalog/${encodeURIComponent(imageKey)}/frame-substance`,
    ),

  createOverride: async (imageKey: string) => {
    const result = await request<FrameSubstanceOverrideResponse>(
      `/images/catalog/${encodeURIComponent(imageKey)}/frame-substance/override`,
      { method: 'POST' },
    )
    cullingChanged()
    return result
  },

  deleteOverride: async (imageKey: string) => {
    const result = await request<FrameSubstanceOverrideResponse>(
      `/images/catalog/${encodeURIComponent(imageKey)}/frame-substance/override`,
      { method: 'DELETE' },
    )
    cullingChanged()
    return result
  },
}

export const DescriptionsAPI = {
  get: (imageKey: string) =>
    request<DescriptionGetResponse>(
      `/descriptions/${encodeURIComponent(imageKey)}`
    ),
  list: (params?: { image_type?: string; described_only?: boolean; limit?: number; offset?: number }) => {
    const sp = new URLSearchParams()
    if (params?.image_type) sp.set('image_type', params.image_type)
    if (params?.described_only) sp.set('described_only', 'true')
    if (params?.limit) sp.set('limit', String(params.limit))
    if (params?.offset) sp.set('offset', String(params.offset))
    return request<DescriptionsListResponse>(
      `/descriptions/?${sp.toString()}`
    )
  },
  generate: async (
    imageKey: string,
    imageType: string,
    force = false,
    model?: string,
    providerId?: string,
    providerModel?: string,
  ) => {
    const result = await request<DescriptionGenerateResponse>(
      `/descriptions/${encodeURIComponent(imageKey)}/generate`,
      {
        method: 'POST',
        body: JSON.stringify({
          image_type: imageType,
          force,
          ...(model && { model }),
          ...(providerId && { provider_id: providerId }),
          ...(providerModel && { provider_model: providerModel }),
        }),
      },
    )
    invalidate(keys.descriptions(imageKey))
    imageDetailChanged(imageKey)
    return result
  },
}

export type DescriptionListResult = Awaited<ReturnType<typeof DescriptionsAPI.list>>

export const ScoresAPI = {
  getCurrent: (imageKey: string, params?: { image_type?: 'catalog' | 'instagram' }) => {
    const sp = new URLSearchParams()
    if (params?.image_type) sp.set('image_type', params.image_type)
    const qs = sp.toString()
    return request<ScoresCurrentResponse>(
      `/scores/${encodeURIComponent(imageKey)}${qs ? `?${qs}` : ''}`,
    )
  },

  getHistory: (
    imageKey: string,
    params: { perspective_slug: string; image_type?: 'catalog' | 'instagram' },
  ) => {
    const sp = new URLSearchParams()
    sp.set('perspective_slug', params.perspective_slug)
    if (params.image_type) sp.set('image_type', params.image_type)
    return request<ScoresHistoryResponse>(
      `/scores/${encodeURIComponent(imageKey)}/history?${sp.toString()}`,
    )
  },
}

// --- Identity (Phase 8) — GET /api/identity/best-photos, /api/identity/mirror, /api/identity/suggestions

export const IdentityAPI = {
  getBestPhotos: (params?: {
    limit?: number
    offset?: number
    min_perspectives?: number
    sort_by_date?: 'newest' | 'oldest'
    posted?: boolean
  }) => {
    const sp = new URLSearchParams()
    if (params?.limit !== undefined) sp.set('limit', String(params.limit))
    if (params?.offset !== undefined) sp.set('offset', String(params.offset))
    if (params?.min_perspectives !== undefined) {
      sp.set('min_perspectives', String(params.min_perspectives))
    }
    if (params?.sort_by_date) sp.set('sort_by_date', params.sort_by_date)
    if (params?.posted !== undefined) sp.set('posted', params.posted ? 'true' : 'false')
    const qs = sp.toString()
    return request<IdentityBestPhotosResponse>(`/identity/best-photos${qs ? `?${qs}` : ''}`)
  },

  getMirror: () => request<MirrorResponse>('/identity/mirror'),

  getMirrorLensExemplars: (
    slug: string,
    params?: { limit?: number; offset?: number },
  ) => {
    const sp = new URLSearchParams()
    if (params?.limit !== undefined) sp.set('limit', String(params.limit))
    if (params?.offset !== undefined) sp.set('offset', String(params.offset))
    const qs = sp.toString()
    return request<MirrorLensExemplarsResponse>(
      `/identity/mirror/lens/${encodeURIComponent(slug)}/exemplars${qs ? `?${qs}` : ''}`,
    )
  },

  getSuggestions: (params?: {
    limit?: number
    offset?: number
    sort_by_date?: 'newest' | 'oldest'
  }) => {
    const sp = new URLSearchParams()
    if (params?.limit !== undefined) sp.set('limit', String(params.limit))
    if (params?.offset !== undefined) sp.set('offset', String(params.offset))
    if (params?.sort_by_date) sp.set('sort_by_date', params.sort_by_date)
    const qs = sp.toString()
    return request<PostNextSuggestionsResponse>(`/identity/suggestions${qs ? `?${qs}` : ''}`)
  },
}

export const ProvidersAPI = {
  list: () => request<Provider[]>('/providers/'),
  create: async (payload: {
    name: string;
    base_url: string;
    protocol?: 'openai' | 'system_one';
    models?: string[];
    auth: { mode: 'none' | 'bearer' | 'header'; header_name?: string; key?: string };
    extra_headers?: Record<string, string>;
  }) => {
    const result = await request<Provider>('/providers/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    providersChanged()
    return result;
  },
  update: async (
    providerId: string,
    payload: {
      name?: string;
      base_url?: string;
      enabled?: boolean;
      extra_headers?: Record<string, string>;
      auth?: {
        mode?: 'none' | 'bearer' | 'header';
        header_name?: string;
        key?: string;
        clear_key?: boolean;
      };
    },
  ) => {
    const result = await request<{ provider: Provider; defaults_notice?: string | null }>(
      `/providers/${encodeURIComponent(providerId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
    providersChanged()
    if (payload.enabled !== undefined) cullingModelsChanged()
    return result;
  },
  remove: async (providerId: string) => {
    const result = await request<{ deleted: boolean; defaults_notice?: string | null }>(
      `/providers/${encodeURIComponent(providerId)}`,
      { method: 'DELETE' },
    );
    providersChanged()
    cullingModelsChanged()
    return result;
  },
  probe: async (providerId: string) => {
    const result = await request<Provider>(
      `/providers/${encodeURIComponent(providerId)}/probe`,
      { method: 'POST' },
    );
    providersChanged()
    return result;
  },
  addressChangeImpact: (providerId: string) =>
    request<{ stages: { kind: string; name: string }[]; photos: number }>(
      `/providers/${encodeURIComponent(providerId)}/address-change-impact`,
    ),
  listDescriptionModels: () =>
    request<DescriptionModelsResponse>('/providers/models/description'),
  health: (providerId: string) =>
    request<{ reachable: boolean; error?: string }>(
      `/providers/${encodeURIComponent(providerId)}/health`,
    ),
  listModels: (providerId: string) =>
    request<ProviderModel[]>(`/providers/${providerId}/models`),
  /** The models the provider's server lists, asked now. */
  offeredModels: (providerId: string) =>
    request<components['schemas']['ProviderOfferedModelsResponse']>(
      `/providers/${encodeURIComponent(providerId)}/models/offered`,
    ),
  getFallbackOrder: () =>
    request<{ order: string[] }>('/providers/fallback-order'),
  getDefaults: () =>
    request<ProviderDefaults>('/providers/defaults'),
  updateFallbackOrder: async (order: string[]) => {
    const result = await request<{ order: string[] }>('/providers/fallback-order', {
      method: 'PUT',
      body: JSON.stringify({ order }),
    })
    providersChanged()
    return result
  },
  updateDefaults: async (defaults: Partial<ProviderDefaults>) => {
    const result = await request<ProviderDefaults>('/providers/defaults', {
      method: 'PUT',
      body: JSON.stringify(defaults),
    })
    providersChanged()
    return result
  },
  addModel: async (
    providerId: string,
    model: { id: string; name: string; vision: boolean },
  ) => {
    const result = await request<ProviderModel>(`/providers/${providerId}/models`, {
      method: 'POST',
      body: JSON.stringify(model),
    })
    providersChanged()
    return result
  },
  removeModel: async (providerId: string, modelId: string) => {
    const result = await request<{ deleted: boolean }>(
      `/providers/${providerId}/models/${encodeURIComponent(modelId)}`,
      { method: 'DELETE' },
    )
    providersChanged()
    return result
  },
  reorderModels: async (providerId: string, order: string[]) => {
    const result = await request<{ success: boolean }>(`/providers/${providerId}/models/order`, {
      method: 'PUT',
      body: JSON.stringify({ order }),
    })
    providersChanged()
    return result
  },
  retryModelImages: async (providerId: string, modelId: string) => {
    const result = await request<ProviderModel>(
      `/providers/${encodeURIComponent(providerId)}/models/${encodeURIComponent(modelId)}/retry-images`,
      { method: 'POST' },
    )
    providersChanged()
    return result
  },
  updateModelName: async (providerId: string, modelId: string, name: string) => {
    const result = await request<ProviderModel>(
      `/providers/${encodeURIComponent(providerId)}/models/${encodeURIComponent(modelId)}`,
      { method: 'PATCH', body: JSON.stringify({ name }) },
    )
    providersChanged()
    return result
  },
}

export type CullReviewSummary = components['schemas']['CullReviewSummaryResponse']
export type CullReviewListResponse = components['schemas']['CullReviewListResponse']
export type CullReviewRow = components['schemas']['CullReviewRow']
export type CullReviewDetail = components['schemas']['CullReviewDetail']
export type CullProfileDetail = components['schemas']['CullProfileDetail']
export type CullProfileSummary = components['schemas']['CullProfileSummary']
export type PipelineSettingResponse = components['schemas']['PipelineSettingResponse']
export type SignalStatus = components['schemas']['SignalStatusResponse'][number]
/** A new pipeline-setting version. Saving only configures; nothing runs until the photographer starts it. */
export type PipelineChangeResponse = { version: number }

export const CullAPI = {
  summary: () => request<CullReviewSummary>('/cull/summary'),
  qualitySummary: () => request<CullQualitySummary>('/cull/quality'),
  qualityPreferences: () =>
    request<components['schemas']['CullQualityPreferencesResponse']>('/cull/quality/preferences'),
  saveQualityPreferences: async (patch: CullQualityPreferencesPatch) => {
    const result = await request<components['schemas']['CullQualityPreferencesResponse']>(
      '/cull/quality/preferences',
      { method: 'PUT', body: JSON.stringify(patch) },
    )
    const summaryKey = JSON.stringify(keys.cull.qualitySummary())
    patchMatching(
      (k) => k === summaryKey,
      (raw) => ({ ...(raw as CullQualitySummary), prefs: result.prefs }),
    )
    const prefsKey = JSON.stringify(keys.cull.qualityPreferences())
    patchMatching((k) => k === prefsKey, () => result)
    return result
  },
  listPhotos: (params?: { tab?: string; limit?: number; offset?: number }) => {
    const sp = new URLSearchParams()
    if (params?.tab) sp.set('tab', params.tab)
    if (params?.limit !== undefined) sp.set('limit', String(params.limit))
    if (params?.offset !== undefined) sp.set('offset', String(params.offset))
    const qs = sp.toString()
    return request<CullReviewListResponse>(`/cull/photos/${qs ? `?${qs}` : ''}`)
  },
  photoDetail: (imageKey: string) =>
    request<CullReviewDetail>(`/cull/photos/${encodeURIComponent(imageKey)}`),
  /** Kept by you, in any AI state; a missing description or score is asked for when an AI helper can read photos. */
  keepPhotos: async (imageKeys: string[]) => {
    const result = await request<KeepPhotosResponse>('/cull/photos/keep', {
      method: 'POST',
      body: JSON.stringify({ image_keys: imageKeys }),
    })
    cullingChanged()
    return result
  },
  /** Set aside by you. Nothing is written to Lightroom. */
  setAsidePhotos: async (imageKeys: string[]) => {
    const result = await request<{ set_aside: string[] }>('/cull/photos/set-aside', {
      method: 'POST',
      body: JSON.stringify({ image_keys: imageKeys }),
    })
    cullingChanged()
    return result
  },
}

export type KeepPhotosResponse = { kept: string[]; job_id: string | null; waiting_for_ai_helper: number }
export type DecidingCriterion = components['schemas']['DecidingCriterion']

export type ScoreForecastQuestion = components['schemas']['ScoreForecastQuestion']
export type ScoreForecastQuestionsResponse = components['schemas']['ScoreForecastQuestionsResponse']
export type SaveScoreForecastQuestionsResponse = components['schemas']['SaveScoreForecastQuestionsResponse']
export type ScoreForecastQuestionsFromPerspectivesResponse =
  components['schemas']['ScoreForecastQuestionsFromPerspectivesResponse']

export const ScoreForecastQuestionsAPI = {
  get: () => request<ScoreForecastQuestionsResponse>('/score-forecast-questions'),
  save: async (questions: ScoreForecastQuestion[], mode: 'save_only' | 'save_and_queue_cull') => {
    const result = await request<SaveScoreForecastQuestionsResponse>('/score-forecast-questions', {
      method: 'PUT',
      body: JSON.stringify({ questions, mode }),
    })
    cullingProfilesChanged()
    return result
  },
  fromPerspectives: async () => {
    const result = await request<ScoreForecastQuestionsFromPerspectivesResponse>(
      '/score-forecast-questions/from-perspectives',
      { method: 'POST' },
    )
    cullingProfilesChanged()
    return result
  },
}

export const CullingProfilesAPI = {
  list: () => request<{ profiles: CullProfileSummary[] }>('/culling-profiles/'),
  get: (slug: string) => request<CullProfileDetail>(`/culling-profiles/${encodeURIComponent(slug)}`),
  create: async (body: unknown) => {
    const result = await request<CullProfileDetail>('/culling-profiles/', {
      method: 'POST',
      body: JSON.stringify(body),
    })
    cullingProfilesChanged()
    return result
  },
  duplicate: async (slug: string, body: { new_slug: string; new_name?: string }) => {
    const result = await request<CullProfileDetail>(
      `/culling-profiles/${encodeURIComponent(slug)}/duplicate`,
      { method: 'POST', body: JSON.stringify(body) },
    )
    cullingProfilesChanged()
    return result
  },
  saveDefinition: async (
    slug: string,
    body: { definition: unknown; rule?: unknown; mode: 'save_only' | 'save_and_queue_cull' },
  ) => {
    const result = await request<{
      profile: CullProfileDetail
      version: number
      created: boolean
      impact: { photos: number; hours_estimate: number }
      cull_job_id: string | null
    }>(`/culling-profiles/${encodeURIComponent(slug)}/definition`, {
      method: 'PUT',
      body: JSON.stringify(body),
    })
    cullingProfilesChanged()
    return result
  },
  saveRule: async (slug: string, rule: unknown) => {
    const result = await request<{
      profile: CullProfileDetail
      pipeline_setting_version: number | null
    }>(`/culling-profiles/${encodeURIComponent(slug)}/rule`, {
      method: 'PUT',
      body: JSON.stringify({ rule }),
    })
    cullingProfilesChanged()
    return result
  },
  patch: async (slug: string, body: { name?: string; model?: string; active?: boolean }) => {
    const result = await request<{
      profile: CullProfileDetail
      pipeline_setting_version: number | null
    }>(`/culling-profiles/${encodeURIComponent(slug)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    })
    cullingProfilesChanged()
    return result
  },
  getPipeline: () => request<PipelineSettingResponse>('/culling-profiles/pipeline'),
  getSignalStatus: () => request<SignalStatus[]>('/culling-profiles/signal-status'),
  saveCullingProfileSwitches: async (body: { enabled?: boolean; filter_enabled?: boolean }) => {
    const result = await request<PipelineChangeResponse>('/culling-profiles/pipeline/culling-profiles', {
      method: 'PUT',
      body: JSON.stringify(body),
    })
    cullingProfilesChanged()
    cullingChanged()
    return result
  },
  saveScoreForecast: async (body: { enabled?: boolean; threshold?: number; high_from_level?: number }) => {
    const result = await request<PipelineChangeResponse>('/culling-profiles/pipeline/score-forecast', {
      method: 'PUT',
      body: JSON.stringify(body),
    })
    cullingProfilesChanged()
    cullingChanged()
    return result
  },
  saveLocalSignal: async (body: { id: string; enabled?: boolean; threshold?: number }) => {
    const result = await request<PipelineChangeResponse>('/culling-profiles/pipeline/local-signals', {
      method: 'PUT',
      body: JSON.stringify(body),
    })
    cullingProfilesChanged()
    cullingChanged()
    return result
  },
}

export type AppModel = components['schemas']['AppModel']
export type AppModelsListResponse = components['schemas']['AppModelsListResponse']
export type AppModelAddResponse = components['schemas']['AppModelAddResponse']
export type AppModelPickResponse = components['schemas']['AppModelPickResponse']
export type AppModelRemoveResponse = components['schemas']['AppModelRemoveResponse']

/** Models in this app: installed on its System One endpoint, or converting in a job. */
export const AppModelsAPI = {
  list: () => request<AppModelsListResponse>('/app-models'),
  /** Queues the conversion job. */
  add: async (source: string) => {
    const result = await request<AppModelAddResponse>('/app-models', {
      method: 'POST',
      body: JSON.stringify({ source }),
    })
    providersChanged()
    appModelsChanged()
    return result
  },
  /** Removes an installed model and clears it from any Decide stage that used it. */
  remove: async (name: string) => {
    const result = await request<AppModelRemoveResponse>(`/app-models/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    })
    appModelsChanged()
    providersChanged()
    return result
  },
  /** Opens a folder dialog on the machine running the backend, like `ConfigAPI.pickCatalog`. */
  pick: () => request<AppModelPickResponse>('/app-models/pick', { method: 'POST' }, CATALOG_PICK_TIMEOUT_MS),
}

export type CullingModelsResponse = components['schemas']['CullingModelsResponse']
export type CullingSystemOneProvider = components['schemas']['CullingSystemOneProvider']
export type CullingStageModel = components['schemas']['CullingStageModel']
export type CullingStageModelPutRequest = components['schemas']['CullingStageModelPutRequest']
export type CullingStageModelsList = components['schemas']['CullingStageModelsList']
export type CullingStageKind = 'culling_profile' | 'score_forecast'
export type CullingModelsUsable = components['schemas']['CullingModelsUsableResponse']
export type CullingStageUsability = components['schemas']['CullingStageUsability']
export type CullingStageProblem = NonNullable<CullingStageUsability['problem']>

/** Each culling stage's System One endpoint and model, in `config.yaml`. */
export const CullingModelsAPI = {
  get: () => request<CullingModelsResponse>('/culling-models'),
  save: async (stage: CullingStageKind, body: CullingStageModelPutRequest) => {
    const result = await request<CullingStageModel>(`/culling-models/${stage}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    })
    cullingModelsChanged()
    providersChanged()
    return result
  },
  /** What the stage's saved endpoint lists: Check. */
  models: (stage: CullingStageKind) => request<CullingStageModelsList>(`/culling-models/${stage}/models`),
  /** Whether each stage that is on can run; asks every endpoint, so it can take up to Check's timeout. */
  usable: () => request<CullingModelsUsable>('/culling-models/usable'),
}

export type WorkRequest = components['schemas']['WorkRequest']
export type WorkScope = components['schemas']['WorkScope']
export type WorkPlan = components['schemas']['WorkPlan']
export type PlanReadiness = components['schemas']['PlanReadiness']
export type WorkRequestResponse = components['schemas']['WorkRequestResponse']
export type PhotoFolder = components['schemas']['PhotoFoldersResponse']['folders'][number]
export type NewShoot = components['schemas']['NewShoot']
export type ArchiveRest = components['schemas']['ArchiveRestResponse']
export type RunStage = 'all' | 'cull' | 'describe' | 'score'

/** Review and start: the one way to start work on many photos. */
export const ReviewAndStartAPI = {
  /** The draft, else the last run's choices, else Fixer's defaults. */
  current: () => request<WorkRequestResponse>('/review-and-start'),
  saveDraft: (body: WorkRequest) =>
    request<WorkRequestResponse>('/review-and-start/draft', { method: 'PUT', body: JSON.stringify(body) }),
  discardDraft: () => request<WorkRequestResponse>('/review-and-start/draft', { method: 'DELETE' }),
  /** Counts, models, readiness and estimate; probes the describe model, so it can take a few seconds. */
  plan: (body: WorkRequest) =>
    request<WorkPlan>('/review-and-start/plan', { method: 'POST', body: JSON.stringify(body) }, 30_000),
  start: (body: WorkRequest, stage: RunStage = 'all') =>
    request<{ job: Job }>('/review-and-start/start', {
      method: 'POST',
      body: JSON.stringify({ request: body, stage }),
    }, 30_000),
  folders: () => request<{ folders: PhotoFolder[] }>('/review-and-start/folders'),
  /** Photos found on sync since the last run, or null. */
  newShoot: () => request<{ shoot: NewShoot | null }>('/review-and-start/new-shoot'),
  /** Keep as the draft the last run's choices with the new shoot as the scope. */
  draftNewShoot: () => request<WorkRequestResponse>('/review-and-start/new-shoot', { method: 'POST' }),
  /** The last run's choices on the whole archive, and what they would do there. */
  archiveRest: () =>
    request<ArchiveRest>('/review-and-start/archive-rest/plan', { method: 'POST' }, 30_000),
  /** Keep as the draft the last run's choices on the whole archive. */
  draftArchiveRest: () => request<WorkRequestResponse>('/review-and-start/archive-rest', { method: 'POST' }),
  /** Keep as the draft photos already checked: decide them again from stored answers, or run again. */
  draftForCriteria: (body: CriteriaDraftRequest) =>
    request<WorkRequestResponse>('/review-and-start/draft/criteria', { method: 'POST', body: JSON.stringify(body) }),
}

export type OnboardingView = components['schemas']['OnboardingResponse']
export type OnboardingState = components['schemas']['OnboardingState']
export type OnboardingStep = components['schemas']['OnboardingStep']
export type OnboardingCapabilities = components['schemas']['OnboardingCapabilities']
export type OnboardingUpdate = components['schemas']['OnboardingUpdate']
export type DecideModelOffer = components['schemas']['DecideModelOffer']
export type StartingScope = components['schemas']['StartingScope']

/** Setup on Home: its step and choices, the Decide model on offer, and the scopes to start with. */
export const OnboardingAPI = {
  get: () => request<OnboardingView>('/onboarding'),
  update: (body: OnboardingUpdate) =>
    request<OnboardingView>('/onboarding', { method: 'PUT', body: JSON.stringify(body) }),
  /** Add the Decide model and set aside frames with it; it downloads in the background. */
  acceptDecideModel: () => request<OnboardingView>('/onboarding/decide-model', { method: 'POST' }),
  scopes: () => request<{ scopes: StartingScope[] }>('/onboarding/scopes'),
  reopen: (at: 'capabilities' | 'ai' = 'capabilities') =>
    request<OnboardingView>('/onboarding/reopen', { method: 'POST', body: JSON.stringify({ at }) }),
  close: () => request<OnboardingView>('/onboarding/close', { method: 'POST' }),
  start: () => request<{ job: Job }>('/onboarding/start', { method: 'POST' }, 30_000),
}

export type CriteriaOverview = components['schemas']['CriteriaOverview']
export type CriteriaProfile = CriteriaOverview['profiles'][number]
export type CriteriaForecast = CriteriaOverview['forecast']
export type CriteriaPerspective = CriteriaOverview['perspectives'][number]
export type CriteriaDraft = components['schemas']['SaveCriteriaRequest']['draft']
export type CriteriaEffect = components['schemas']['CriteriaEffect']
export type CriterionHistory = components['schemas']['CriterionHistory']
export type CriterionVersion = CriterionHistory['versions'][number]
export type CriteriaMadeUnder = NonNullable<components['schemas']['CriteriaMadeUnder']>
export type CriterionRef = components['schemas']['CriterionRef']
export type CriterionKind = components['schemas']['CriterionKind']
export type CriteriaDraftRequest = components['schemas']['CriteriaDraftRequest']

/** Criteria: culling profiles, the Forecast and perspectives, each saved as a version for the next run. */
export const CriteriaAPI = {
  overview: () => request<CriteriaOverview>('/criteria'),
  history: (kind: CriterionKind, subject: string) =>
    request<CriterionHistory>(`/criteria/history/${kind}/${encodeURIComponent(subject)}`),
  /** What the draft would do to the photos checked last; saves nothing. */
  effect: (draft: CriteriaDraft) =>
    request<CriteriaEffect>('/criteria/effect', { method: 'POST', body: JSON.stringify({ draft }) }),
  /** `updateForecast`: a rubric's save also updates the Forecast questions that follow it. */
  save: (draft: CriteriaDraft, note?: string, updateForecast?: boolean) =>
    request<components['schemas']['SaveCriteriaResponse']>('/criteria/save', {
      method: 'POST',
      body: JSON.stringify({ draft, note, ...(updateForecast ? { update_forecast: true } : {}) }),
    }),
}

export type LrWritebackSettingsResponse = components['schemas']['LrWritebackSettingsResponse']
export type LrWritebackPhotoDetailResponse = components['schemas']['LrWritebackPhotoDetailResponse']
export type FolderXmpDetailResponse = components['schemas']['FolderXmpDetailResponse']
export type LrWritebackScope = components['schemas']['LrWritebackScope']
export type LrWritebackPreview = components['schemas']['LrWritebackPreview']
export type LrWritebackRunWrites = components['schemas']['LrWritebackRunWrites']
export type LrWritebackRunUndo = components['schemas']['LrWritebackRunUndo']
export type LrWritebackTurnOnPreviewResponse =
  paths['/api/cull/lightroom-writeback/turn-on-preview']['get']['responses'][200]['content']['application/json']

export const LrWritebackAPI = {
  getSettings: () => request<LrWritebackSettingsResponse>('/cull/lightroom-writeback/settings'),
  patchSettings: async (body: {
    write_stars?: boolean
    write_reject?: boolean
    stars_profile_slug?: string | null
  }) => {
    const result = await request<LrWritebackSettingsResponse>('/cull/lightroom-writeback/settings', {
      method: 'PATCH',
      body: JSON.stringify(body),
    })
    lightroomWritten()
    return result
  },
  /** What a write would change; nothing is written. */
  preview: (scope: LrWritebackScope = {}) =>
    request<LrWritebackPreview>(
      '/cull/lightroom-writeback/preview',
      { method: 'POST', body: JSON.stringify(scope) },
      60_000,
    ),
  /** Queue the write the photographer confirmed from its preview. */
  write: async (scope: LrWritebackScope = {}) => {
    const result = await request<{ job_id: string }>('/cull/lightroom-writeback/write', {
      method: 'POST',
      body: JSON.stringify(scope),
    })
    lightroomWritten()
    return result
  },
  runWrites: (runId: string) =>
    request<LrWritebackRunWrites>(`/cull/lightroom-writeback/runs/${encodeURIComponent(runId)}`),
  runUndoPreview: (runId: string) =>
    request<LrWritebackRunUndo>(
      `/cull/lightroom-writeback/runs/${encodeURIComponent(runId)}/undo-preview`,
      undefined,
      60_000,
    ),
  undoRun: async (runId: string) => {
    const result = await request<LrWritebackRunUndo>(
      `/cull/lightroom-writeback/runs/${encodeURIComponent(runId)}/undo`,
      { method: 'POST', body: JSON.stringify({}) },
      120_000,
    )
    lightroomWritten()
    return result
  },
  turnOnPreview: (kind: 'stars' | 'reject') =>
    request<LrWritebackTurnOnPreviewResponse>(
      `/cull/lightroom-writeback/turn-on-preview?kind=${kind}`,
    ),
  getPhoto: (imageKey: string) =>
    request<LrWritebackPhotoDetailResponse>(
      `/cull/lightroom-writeback/photos/${encodeURIComponent(imageKey)}`,
    ),
  undo: async (imageKey: string, kind: 'stars' | 'reject') => {
    const result = await request<{ ok: boolean; reason?: string }>(
      `/cull/lightroom-writeback/photos/${encodeURIComponent(imageKey)}/undo`,
      { method: 'POST', body: JSON.stringify({ kind }) },
    )
    lightroomWritten()
    return result
  },
}
