import { useState } from 'react'
import { JobsAPI } from '../services/api'
import type { Run } from '../types/run'

export const canStop = (run: Run) =>
  run.status === 'running' || run.status === 'queued' || run.status === 'paused' || run.status === 'waiting'
/** Moving on its own: running, queued, or waiting for a limit or an AI helper. */
export const isMoving = (run: Run) => run.status === 'running' || run.status === 'queued' || run.status === 'waiting'
export const canResume = (run: Run) => run.status === 'stopped' || run.status === 'failed'

/** Stop keeps what is done; Resume continues with the same request. */
export function useRunControls(run: Run, onChanged: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      onChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return {
    busy,
    error,
    stop: () => act(() => JobsAPI.cancel(run.id)),
    resume: () => act(() => JobsAPI.retry(run.id)),
  }
}
