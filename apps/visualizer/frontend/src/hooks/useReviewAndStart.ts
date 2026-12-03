import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ReviewAndStartAPI,
  type RunStage,
  type WorkPlan,
  type WorkRequest,
  type WorkRequestResponse,
} from '../services/api'
import type { Job } from '../types/job'

/** How long edits settle before the draft is kept and the plan asked again. */
export const REVIEW_AND_START_SETTLE_MS = 350

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * The request on Review and start: loaded from the library (draft, else last choices, else defaults),
 * kept as a draft on every change so leaving or quitting loses nothing, and planned as it changes.
 */
export function useReviewAndStart() {
  const [request, setRequest] = useState<WorkRequest | null>(null)
  const [source, setSource] = useState<WorkRequestResponse['source'] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [plan, setPlan] = useState<WorkPlan | null>(null)
  const [planning, setPlanning] = useState(false)
  const [planError, setPlanError] = useState<string | null>(null)
  const [starting, setStarting] = useState<RunStage | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  const [started, setStarted] = useState<Job | null>(null)

  const latest = useRef<WorkRequest | null>(null)
  const unsaved = useRef(false)
  const planSeq = useRef(0)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const planTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const askPlan = useCallback(async (r: WorkRequest) => {
    const seq = ++planSeq.current
    setPlanning(true)
    setPlanError(null)
    try {
      const next = await ReviewAndStartAPI.plan(r)
      if (seq === planSeq.current) setPlan(next)
    } catch (e) {
      if (seq === planSeq.current) setPlanError(errorText(e))
    } finally {
      if (seq === planSeq.current) setPlanning(false)
    }
  }, [])

  const adopt = useCallback(
    (res: WorkRequestResponse) => {
      latest.current = res.request
      setRequest(res.request)
      setSource(res.source)
      void askPlan(res.request)
    },
    [askPlan],
  )

  useEffect(() => {
    let cancelled = false
    ReviewAndStartAPI.current()
      .then((res) => {
        if (!cancelled) adopt(res)
      })
      .catch((e) => {
        if (!cancelled) setLoadError(errorText(e))
      })
    return () => {
      cancelled = true
    }
  }, [adopt])

  /** Keep the draft now, rather than when edits settle: before leaving for AI helpers or Criteria. */
  const flushDraft = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = null
    if (!unsaved.current || !latest.current) return
    unsaved.current = false
    try {
      await ReviewAndStartAPI.saveDraft(latest.current)
      setSource('draft')
    } catch {
      unsaved.current = true
    }
  }, [])

  useEffect(
    () => () => {
      if (planTimer.current) clearTimeout(planTimer.current)
      void flushDraft()
    },
    [flushDraft],
  )

  const update = useCallback(
    (fn: (r: WorkRequest) => WorkRequest) => {
      if (!latest.current) return
      const next = fn(latest.current)
      latest.current = next
      unsaved.current = true
      setRequest(next)
      setStarted(null)
      setStartError(null)
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => void flushDraft(), REVIEW_AND_START_SETTLE_MS)
      if (planTimer.current) clearTimeout(planTimer.current)
      planTimer.current = setTimeout(() => void askPlan(next), REVIEW_AND_START_SETTLE_MS)
    },
    [askPlan, flushDraft],
  )

  const refreshPlan = useCallback(() => {
    if (latest.current) void askPlan(latest.current)
  }, [askPlan])

  const discard = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    unsaved.current = false
    try {
      adopt(await ReviewAndStartAPI.discardDraft())
    } catch (e) {
      setStartError(errorText(e))
    }
  }, [adopt])

  const start = useCallback(
    async (stage: RunStage = 'all') => {
      if (!latest.current || starting) return null
      if (saveTimer.current) clearTimeout(saveTimer.current)
      unsaved.current = false
      setStarting(stage)
      setStartError(null)
      try {
        const { job } = await ReviewAndStartAPI.start(latest.current, stage)
        setStarted(job)
        setSource('last')
        void askPlan(latest.current)
        return job
      } catch (e) {
        setStartError(errorText(e))
        refreshPlan()
        return null
      } finally {
        setStarting(null)
      }
    },
    [askPlan, refreshPlan, starting],
  )

  return {
    request,
    source,
    loadError,
    plan,
    planning,
    planError,
    starting,
    startError,
    started,
    update,
    flushDraft,
    refreshPlan,
    discard,
    start,
  }
}
