import { useCallback, useEffect, useMemo, useState } from 'react'
import { keys, useQuery } from '../data'
import { JobsAPI, SystemAPI } from '../services/api'
import { useCatalogPicker } from './useCatalogPicker'
import type { Job } from '../types/job'
import { useJobSocket } from './useJobSocket'
import {
  catalogCacheBuildSyncComplete,
  catalogCacheBuildProgressPercent,
} from '../utils/catalogCacheBuildProgress'
import { isClipDownloadJobFailure } from '../utils/clipModelDownload'

const EMPTY_PIPELINE = {
  catalog_sync: null,
  embed_catalog: null,
  stack_detect: null,
  catalog_similarity: null,
  catalog_cache_build: null,
}

async function fetchFirstRunSignals() {
  const [pipeline, insights] = await Promise.all([
    SystemAPI.cachePipelineStatus(),
    SystemAPI.insightsSummary(),
  ])
  return {
    pipeline,
    catalogPhotoCount: insights.catalog_images ?? 0,
    firstCatalogImportCompleted: insights.first_catalog_import_completed ?? false,
  }
}

function isActiveImportJob(job: Job | null | undefined): boolean {
  return job?.status === 'running' || job?.status === 'pending'
}

/** Job metadata key the backend sets when it re-queued a job after Fixer was quit. */
const RESUMED_AFTER_RESTART_META_KEY = 'resumed_after_restart_at'
/** Job metadata key naming the folder or catalog a stopped preparation could not find. */
const SOURCE_UNAVAILABLE_META_KEY = 'source_unavailable_path'

/** The folder or catalog the import stopped on because it was not there, or null. */
export function importSourceMissingPath(job: Job | null | undefined): string | null {
  if (job?.status !== 'failed') return null
  const path = job.metadata?.[SOURCE_UNAVAILABLE_META_KEY]
  return typeof path === 'string' && path ? path : null
}

/** Whether the import still going was picked up again after Fixer was quit. */
export function importResumedAfterRestart(job: Job | null | undefined): boolean {
  if (!isActiveImportJob(job)) return false
  return typeof job?.metadata?.[RESUMED_AFTER_RESTART_META_KEY] === 'string'
}

export function useFirstRunSetup() {
  const catalog = useCatalogPicker()
  const [importJob, setImportJob] = useState<Job | null>(null)
  const [importStarting, setImportStarting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [expectClipDownloadInRun, setExpectClipDownloadInRun] = useState(false)

  const signals = useQuery(keys.firstRun.signals(), fetchFirstRunSignals, {
    initialValue: {
      pipeline: EMPTY_PIPELINE,
      catalogPhotoCount: 0,
      firstCatalogImportCompleted: false,
    },
  })

  const buildRun = signals.pipeline?.catalog_cache_build ?? null
  const firstCatalogImportCompleted = signals.firstCatalogImportCompleted ?? false
  const catalogPhotoCount = signals.catalogPhotoCount ?? 0

  const syncImportJobFromApi = useCallback(async () => {
    const run = buildRun
    if (!run) {
      return
    }
    if (
      run.status !== 'running' &&
      run.status !== 'pending' &&
      run.status !== 'failed'
    ) {
      return
    }
    try {
      const job = await JobsAPI.get(run.job_id)
      setImportJob(job)
      if (job.status === 'failed' && isClipDownloadJobFailure(job)) {
        setExpectClipDownloadInRun(true)
      }
    } catch {
      setImportJob(null)
    }
  }, [buildRun])

  useEffect(() => {
    void syncImportJobFromApi()
  }, [syncImportJobFromApi])

  useJobSocket({
    onJobCreated: (job) => {
      if (job.type !== 'catalog_cache_build') return
      setImportJob(job)
    },
    onJobUpdated: (job) => {
      if (job.type !== 'catalog_cache_build') return
      setImportJob((prev) => (prev && prev.id !== job.id ? prev : job))
    },
  })

  const pipelineImportActive =
    buildRun?.status === 'running' || buildRun?.status === 'pending'
  const importRunning =
    isActiveImportJob(importJob) || importStarting || pipelineImportActive

  const importClipDownloadFailed =
    importJob?.status === 'failed' &&
    isClipDownloadJobFailure(importJob) &&
    !firstCatalogImportCompleted

  // Only while that is still the chosen location: choosing another one clears the stop.
  const chosenPath = catalog.status?.resolvedPath || catalog.status?.path || null
  const missingPath = importRunning ? null : importSourceMissingPath(importJob)
  const sourceMissingPath =
    missingPath && (!chosenPath || chosenPath === missingPath) ? missingPath : null
  const importResumed = importResumedAfterRestart(importJob)

  const catalogConfigured = Boolean(catalog.status?.path?.trim())
  const catalogSavedAndValid =
    catalogConfigured && Boolean(catalog.status?.exists) && !catalog.changesCatalog

  const showInsightsSetup = !firstCatalogImportCompleted

  const showIdentityEmpty = catalogPhotoCount === 0

  const showImagesEmpty =
    catalogPhotoCount === 0 && !importRunning && !importClipDownloadFailed && !sourceMissingPath
  const showImagesReadingCatalog =
    importRunning && catalogPhotoCount === 0 && !catalogCacheBuildSyncComplete(importJob)
  const showImagesImportBanner =
    importRunning && catalogPhotoCount > 0 && !firstCatalogImportCompleted

  const createImportJob = useCallback(async () => {
    setImportStarting(true)
    setImportError(null)
    try {
      const job = await JobsAPI.create('catalog_cache_build', {})
      setImportJob(job)
    } catch (e) {
      setImportError(e instanceof Error ? e.message : String(e))
    } finally {
      setImportStarting(false)
    }
  }, [])

  const runImportJob = useCallback(async () => {
    if (!catalogSavedAndValid || importRunning) return
    await createImportJob()
  }, [catalogSavedAndValid, importRunning, createImportJob])

  /**
   * Try again after the folder or catalog was not found. Not gated on it existing:
   * the drive may have just been connected, and preparation says so if it still is not.
   */
  const retryImport = useCallback(async () => {
    if (!catalogConfigured || importRunning) return
    await catalog.refresh()
    await createImportJob()
  }, [catalog, catalogConfigured, importRunning, createImportJob])

  const startImport = useCallback(
    async (options?: { expectClipDownload?: boolean }) => {
      if (options?.expectClipDownload) {
        setExpectClipDownloadInRun(true)
      }
      await runImportJob()
    },
    [runImportJob],
  )

  const loading = catalog.loading

  const importProgressPercent = useMemo(
    () => catalogCacheBuildProgressPercent(importJob),
    [importJob],
  )

  return {
    loading,
    catalog,
    catalogConfigured,
    catalogSavedAndValid,
    firstCatalogImportCompleted,
    importRunning,
    importJob,
    importStarting,
    importError,
    importProgressPercent,
    importClipDownloadFailed,
    sourceMissingPath,
    importResumed,
    expectClipDownloadInRun,
    catalogPhotoCount,
    showInsightsSetup,
    showIdentityEmpty,
    showImagesEmpty,
    showImagesReadingCatalog,
    showImagesImportBanner,
    startImport,
    retryImport,
  }
}
