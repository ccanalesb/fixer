import { useCallback, useEffect, useRef, useState } from 'react'
import { RunsAPI } from '../services/api'
import { useJobSocket } from './useJobSocket'
import type { Job } from '../types/job'
import type { Run, RunStatus } from '../types/run'

const STATUS_OF_JOB: Record<Job['status'], RunStatus> = {
  pending: 'queued',
  running: 'running',
  paused: 'paused',
  waiting: 'waiting',
  cancelled: 'stopped',
  failed: 'failed',
  completed: 'finished',
}

/** How often a page showing running work re-reads its counts. */
export const RUN_REFRESH_MS = 5000

/** A run with the live progress of its job applied. */
export function patchRunFromJob(run: Run, job: Job): Run {
  return {
    ...run,
    status: STATUS_OF_JOB[job.status] ?? run.status,
    progress: Math.max(0, Math.min(100, Math.trunc(job.progress ?? run.progress))),
    current_step: job.current_step ?? run.current_step,
  }
}

/** Moving on its own: re-read while it runs, queues or waits. A paused run waits for the photographer. */
const isActive = (r: Run) => r.status === 'running' || r.status === 'queued' || r.status === 'waiting'

/**
 * Follow job events through `useJobSocket`. `onChange` runs when a job is
 * created, recovered or changes status; `onProgress` on every update.
 */
export function useJobEvents(handlers: {
  onProgress?: (job: Job) => void
  onChange?: (job: Job | null) => void
}) {
  const ref = useRef(handlers)
  ref.current = handlers
  const lastStatus = useRef(new Map<string, Job['status']>())

  const onJobCreated = useCallback((job: Job) => {
    lastStatus.current.set(job.id, job.status)
    ref.current.onChange?.(job)
  }, [])
  const onJobUpdated = useCallback((job: Job) => {
    const before = lastStatus.current.get(job.id)
    lastStatus.current.set(job.id, job.status)
    ref.current.onProgress?.(job)
    if (before !== job.status) ref.current.onChange?.(job)
  }, [])
  const onJobsRecovered = useCallback(() => ref.current.onChange?.(null), [])

  useJobSocket({ onJobCreated, onJobUpdated, onJobsRecovered })
}

/** Runs in one list (running now, or past), kept current from job events. */
export function useLiveRuns(state: 'active' | 'past', opts: { limit?: number; poll?: boolean } = {}) {
  const { limit = 50, poll = false } = opts
  const [runs, setRuns] = useState<Run[] | null>(null)
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<Error | null>(null)
  const seq = useRef(0)

  const refresh = useCallback(async () => {
    const n = ++seq.current
    try {
      const res = await RunsAPI.list({ state, limit })
      if (n !== seq.current) return
      setRuns(res.data)
      setTotal(res.total)
      setError(null)
    } catch (e) {
      if (n === seq.current) setError(e instanceof Error ? e : new Error(String(e)))
    }
  }, [state, limit])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useJobEvents({
    onProgress: (job) => setRuns((rs) => rs?.map((r) => (r.id === job.id ? patchRunFromJob(r, job) : r)) ?? rs),
    onChange: () => void refresh(),
  })

  const anyActive = (runs ?? []).some(isActive)
  useEffect(() => {
    if (!poll || !anyActive) return
    const t = setInterval(() => void refresh(), RUN_REFRESH_MS)
    return () => clearInterval(t)
  }, [poll, anyActive, refresh])

  return { runs, total, error, refresh }
}

/** One run, kept current from job events while it runs. */
export function useLiveRun(runId: string) {
  const [run, setRun] = useState<Run | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [revision, setRevision] = useState(0)

  const refresh = useCallback(async () => {
    try {
      const next = await RunsAPI.get(runId)
      setRun(next)
      setError(null)
      setRevision((n) => n + 1)
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)))
    }
  }, [runId])

  useEffect(() => {
    setRun(null)
    void refresh()
  }, [refresh])

  useJobEvents({
    onProgress: (job) => {
      if (job.id === runId) setRun((r) => (r ? patchRunFromJob(r, job) : r))
    },
    onChange: (job) => {
      if (!job || job.id === runId) void refresh()
    },
  })

  const active = run ? isActive(run) : false
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => void refresh(), RUN_REFRESH_MS)
    return () => clearInterval(t)
  }, [active, refresh])

  /** Bumped on every fresh read, so the photos below can follow the counts. */
  return { run, error, refresh, revision }
}
