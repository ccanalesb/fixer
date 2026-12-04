import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { JobsAPI, ProvidersAPI, RunsAPI, type DescriptionModel } from '../../services/api'
import type { Run } from '../../types/run'
import { runProgress } from '../../utils/runWords'
import { Button } from '../ui/Button'
import {
  AI_HELPERS_PROBLEM_WITH,
  AI_HELPERS_ROUTE,
  AI_LAYER_LABEL,
  RUN_OPEN_AI_HELPERS,
  RUN_PAUSE_KEPT,
  RUN_RETRY,
  RUN_RETRY_WHEN_LIMIT_RESETS,
  RUN_SWITCH_MODEL,
  RUN_SWITCH_MODEL_CONTINUE,
  RUN_SWITCH_MODEL_NOTE,
  RUN_WAIT_AI_HELPER,
  RUN_WAIT_CULLING_MODEL,
  RUN_WAIT_LIMIT,
  RUN_WAIT_READING,
} from '../../constants/strings'

const LINK_BUTTON =
  'inline-flex items-center rounded-base border border-border bg-surface px-3 py-1.5 text-sm font-medium text-text hover:bg-surface-hover'

const modelKey = (m: Pick<DescriptionModel, 'provider_id' | 'model_id'>) => `${m.provider_id}\u0000${m.model_id}`

/** "3:58" until `iso`. */
function countdown(iso: string | null | undefined, nowMs: number): string {
  const at = iso ? Date.parse(iso) : Number.NaN
  const left = Number.isFinite(at) ? Math.max(0, Math.round((at - nowMs) / 1000)) : 0
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
}

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [active])
  return now
}

/**
 * A paused run's way on (Retry, Retry when the limit resets, Switch model for this
 * run), what a waiting run waits for, with the time left, or which AI layer stopped a run.
 */
export function RunPausePanel({ run, onChanged }: { run: Run; onChanged: () => void }) {
  const now = useNow(run.status === 'waiting' && run.wait?.reason === 'limit')
  if (run.status === 'waiting' && run.wait) {
    return (
      <div className="mt-3 space-y-2 text-sm text-text-secondary" role="status">
        <p>
          {run.wait.reason === 'limit'
            ? RUN_WAIT_LIMIT(run.wait.provider_name ?? 'The AI service', countdown(run.wait.until, now))
            : run.wait.reason === 'culling_model'
              ? RUN_WAIT_CULLING_MODEL(run.wait.model ?? null)
              : run.wait.reason === 'reading'
                ? `${RUN_WAIT_READING(run.wait.found ?? null)}.`
                : RUN_WAIT_AI_HELPER}
        </p>
        {run.wait.reason === 'ai_helper' && (
          <Link to={AI_HELPERS_ROUTE} className={LINK_BUTTON}>
            {RUN_OPEN_AI_HELPERS}
          </Link>
        )}
      </div>
    )
  }
  if (run.status === 'failed' && run.problem) {
    return (
      <div className="mt-3 space-y-2 text-sm text-text-secondary" role="status">
        <p>
          {AI_HELPERS_PROBLEM_WITH} <b className="text-text">{AI_LAYER_LABEL[run.problem.layer] ?? run.problem.layer}</b>.{' '}
          {run.problem.message}
        </p>
        <Link to={AI_HELPERS_ROUTE} className={LINK_BUTTON}>
          {RUN_OPEN_AI_HELPERS}
        </Link>
      </div>
    )
  }
  if (run.status !== 'paused') return null
  return <PausedRunActions run={run} onChanged={onChanged} />
}

function PausedRunActions({ run, onChanged }: { run: Run; onChanged: () => void }) {
  const pause = run.pause
  const [models, setModels] = useState<DescriptionModel[]>([])
  const [choice, setChoice] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ProvidersAPI.listDescriptionModels()
      .then((res) => {
        if (cancelled) return
        const others = res.models.filter(
          (m) => !(m.provider_id === (run.provider_id ?? pause?.provider_id) && m.model_id === (run.provider_model ?? pause?.model)),
        )
        setModels(others)
        setChoice((c) => c || (others[0] ? modelKey(others[0]) : ''))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [run.provider_id, run.provider_model, pause?.provider_id, pause?.model])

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
  const chosen = models.find((m) => modelKey(m) === choice)
  const progress = runProgress(run)

  return (
    <div role="alert" className="mt-3 space-y-3 rounded-card border border-warning/30 bg-warning/5 p-4">
      <div className="text-sm">
        {pause && (
          <p className="text-text-secondary">
            {AI_HELPERS_PROBLEM_WITH} <b className="text-text">{AI_LAYER_LABEL[pause.layer] ?? pause.layer}</b>. {pause.message}
          </p>
        )}
        {progress && (
          <p className="mt-1 text-text-secondary">
            {RUN_PAUSE_KEPT(progress.done, progress.toDo)}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" disabled={busy} onClick={() => void act(() => JobsAPI.retry(run.id))}>
          {RUN_RETRY}
        </Button>
        {pause?.layer === 'limit' && (
          <Button size="sm" disabled={busy} onClick={() => void act(() => RunsAPI.waitForLimit(run.id))}>
            {RUN_RETRY_WHEN_LIMIT_RESETS}
          </Button>
        )}
        {models.length > 0 && (
          <>
            <span className="text-sm text-text-secondary">{RUN_SWITCH_MODEL}</span>
            <select
              aria-label="Model for this run"
              value={choice}
              onChange={(e) => setChoice(e.target.value)}
              className="rounded-base border border-border bg-bg px-3 py-1.5 text-sm text-text"
            >
              {models.map((m) => (
                <option key={modelKey(m)} value={modelKey(m)}>
                  {m.model_name} — {m.provider_name}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              disabled={busy || !chosen}
              onClick={() =>
                chosen && void act(() => RunsAPI.switchModel(run.id, { provider_id: chosen.provider_id, model: chosen.model_id }))
              }
            >
              {RUN_SWITCH_MODEL_CONTINUE}
            </Button>
          </>
        )}
        <Link to={AI_HELPERS_ROUTE} className={LINK_BUTTON}>
          {RUN_OPEN_AI_HELPERS}
        </Link>
      </div>
      {models.length > 0 && <p className="text-xs text-text-tertiary">{RUN_SWITCH_MODEL_NOTE}</p>}
      {error && <p className="text-sm text-error">{error}</p>}
    </div>
  )
}
