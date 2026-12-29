import { useState } from 'react'
import { Button } from '../ui/Button'
import { JobsAPI, PerspectivesAPI } from '../../services/api'
import { keys, useQuery } from '../../data'
import {
  DESCRIBE_PANEL_MODEL,
  DESCRIBE_PANEL_MODEL_HINT,
  DESCRIBE_PANEL_DESCRIPTION,
  DESCRIBE_PANEL_SCORE,
  DESCRIBE_PANEL_PERSPECTIVES,
  DESCRIBE_RUN_ACTION,
} from '../../constants/strings'

const DESCRIBE_JOB_TYPE = 'batch_describe'

function Panel({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-card border border-border bg-surface p-3.5">
      <h3 className="text-[13px] font-semibold text-text">{title}</h3>
      {hint ? <p className="mt-0.5 text-xs text-text-tertiary">{hint}</p> : null}
      <div className="mt-1">{children}</div>
    </div>
  )
}

/** A single on/off chip (the prototype's `.chip.on`), for the perspectives' opt-in. */
function Chip({ label, on, onToggle }: { label: string; on: boolean; onToggle: (v: boolean) => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onToggle(!on)}
      className={`rounded-full border px-3 py-0.5 text-xs font-semibold transition ${
        on
          ? 'border-blue-200 bg-accent-light text-accent dark:border-blue-800'
          : 'border-border bg-surface text-text-secondary hover:bg-surface-hover'
      }`}
    >
      {label}
    </button>
  )
}

/**
 * Describe module's heavy-model controls, as the left panel the module shell prototype draws (ADR-0024):
 * description/score switches, the perspectives to run, and the describe action.
 */
export function DescribePanel() {
  const perspectives = useQuery(keys.perspectives.active(), () => PerspectivesAPI.list({ active_only: true }))
  const [runState, setRunState] = useState<'idle' | 'queued' | 'error'>('idle')
  const [chosen, setChosen] = useState<Set<string>>(() => new Set())

  const toggle = (slug: string, on: boolean) =>
    setChosen((prev) => {
      const next = new Set(prev)
      if (on) next.add(slug)
      else next.delete(slug)
      return next
    })

  const run = async () => {
    try {
      await JobsAPI.create(DESCRIBE_JOB_TYPE, {})
      setRunState('queued')
    } catch {
      setRunState('error')
    }
  }

  return (
    <aside className="w-full shrink-0 space-y-3 lg:order-2 lg:w-72">
      <Panel title={DESCRIBE_PANEL_MODEL} hint={DESCRIBE_PANEL_MODEL_HINT}>
        <div className="flex items-center justify-between gap-2 py-2">
          <span className="text-[13px] font-medium text-text">{DESCRIBE_PANEL_DESCRIPTION}</span>
        </div>
        <div className="flex items-center justify-between gap-2 py-2">
          <span className="text-[13px] font-medium text-text">{DESCRIBE_PANEL_SCORE}</span>
        </div>
      </Panel>

      <Panel title={DESCRIBE_PANEL_PERSPECTIVES}>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {perspectives.map((p) => (
            <Chip
              key={p.slug}
              label={p.display_name}
              on={chosen.has(p.slug)}
              onToggle={(v) => toggle(p.slug, v)}
            />
          ))}
        </div>
      </Panel>

      <Button type="button" variant="primary" fullWidth onClick={() => void run()}>
        {DESCRIBE_RUN_ACTION}
      </Button>

      {runState === 'queued' ? (
        <p className="text-xs text-success" role="status">
          Run queued — watch Activity.
        </p>
      ) : runState === 'error' ? (
        <p className="text-xs text-error" role="alert">
          Could not start the run.
        </p>
      ) : null}
    </aside>
  )
}
