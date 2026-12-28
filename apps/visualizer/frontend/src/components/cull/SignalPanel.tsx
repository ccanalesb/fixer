import { useState } from 'react'
import { Button } from '../ui/Button'
import type { ShootType } from './signalCatalog'
import { SHOOT_TYPES, SIGNAL_CATALOG, shootDefaultFor } from './signalCatalog'
import { JobsAPI, CULL_LOCAL_SIGNALS_JOB_TYPE } from '../../services/api'
import type { SignalStatus } from '../../services/api'
import {
  CULL_SHOOT_TYPE_LABEL,
  CULL_SHOOT_TYPE_HELP,
  CULL_SIGNALS_HEADING,
  CULL_RUN_ACTION,
  CULL_RUN_SELECT_FIRST,
  CULL_RUN_QUEUED,
} from '../../constants/strings'

interface LocalSignalBlock {
  id: string
  enabled: boolean
  threshold?: number
}

function RowSwitch({ label, checked, onToggle }: { label: string; checked: boolean; onToggle: (v: boolean) => void }) {
  return (
    <label className="relative inline-flex h-[19px] w-[34px] flex-none cursor-pointer">
      <input
        type="checkbox"
        className="peer sr-only"
        aria-label={label}
        checked={checked}
        onChange={(e) => onToggle(e.target.checked)}
      />
      <span className="absolute inset-0 rounded-full bg-border-strong transition peer-checked:bg-accent" />
      <span className="absolute left-0.5 top-0.5 h-[15px] w-[15px] rounded-full bg-white transition peer-checked:translate-x-[15px]" />
    </label>
  )
}

/**
 * The Cull module's signal controls, as a right-side panel (ADR-0024 module shell): a Shoot type
 * selector and one row per signal module (on/off, and a stepper for the filter signals), with the
 * run action. The gallery stays visible beside it; this panel only configures the local layer.
 */
export function SignalPanel({
  blocks,
  statuses,
  shootType,
  selection,
  onShootType,
  onToggle,
  onThreshold,
}: {
  blocks: LocalSignalBlock[]
  statuses: SignalStatus[]
  shootType: ShootType
  selection: readonly string[]
  onShootType: (t: ShootType) => void
  onToggle: (id: string, enabled: boolean) => void
  onThreshold: (id: string, threshold: number) => void
}) {
  const [runState, setRunState] = useState<'idle' | 'queued' | 'error'>('idle')

  const blockFor = (id: string) => blocks.find((b) => b.id === id)

  const run = async () => {
    try {
      await JobsAPI.create(CULL_LOCAL_SIGNALS_JOB_TYPE, { image_keys: [...selection] })
      setRunState('queued')
    } catch {
      setRunState('error')
    }
  }

  return (
    <aside className="w-72 shrink-0 space-y-3">
      <div className="rounded-card border border-border bg-surface p-3.5">
        <h3 className="text-[13px] font-semibold text-text">{CULL_SHOOT_TYPE_LABEL}</h3>
        <select
          aria-label={CULL_SHOOT_TYPE_LABEL}
          className="mt-1.5 w-full rounded-base border border-border bg-bg px-2 py-1.5 text-[13px] text-text"
          value={shootType}
          onChange={(e) => onShootType(e.target.value as ShootType)}
        >
          {SHOOT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <p className="mt-1.5 text-xs text-text-tertiary">{CULL_SHOOT_TYPE_HELP}</p>
      </div>

      <div className="rounded-card border border-border bg-surface p-3.5">
        <h3 className="text-[13px] font-semibold text-text">{CULL_SIGNALS_HEADING}</h3>
        <div className="mt-1 divide-y divide-border">
          {SIGNAL_CATALOG.map((entry) => {
            const block = blockFor(entry.id)
            const checked = block?.enabled ?? false
            const value = block?.threshold ?? shootDefaultFor(entry.id, shootType)
            const status = statuses.find((s) => s.id === entry.id)
            const disabled = status?.state === 'not_installed'

            return (
              <div key={entry.id} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-text">{entry.name}</div>
                  <div className="text-[11px] text-text-tertiary">{entry.sub}</div>
                </div>
                {entry.role === 'filter' && value !== undefined ? (
                  <span className="inline-flex items-center gap-0.5 overflow-hidden rounded-[7px] border border-border">
                    <button
                      type="button"
                      aria-label={`lower ${entry.name}`}
                      disabled={disabled}
                      className="h-6 w-6 bg-surface text-text hover:bg-surface-hover disabled:opacity-40"
                      onClick={() => onThreshold(entry.id, Math.max(entry.min ?? value, value - (entry.step ?? 1)))}
                    >
                      −
                    </button>
                    <span className="min-w-[34px] text-center text-[13px] font-semibold tabular-nums">
                      {value}
                    </span>
                    <button
                      type="button"
                      aria-label={`raise ${entry.name}`}
                      disabled={disabled}
                      className="h-6 w-6 bg-surface text-text hover:bg-surface-hover disabled:opacity-40"
                      onClick={() => onThreshold(entry.id, Math.min(entry.max ?? value, value + (entry.step ?? 1)))}
                    >
                      +
                    </button>
                  </span>
                ) : null}
                <RowSwitch label={entry.name} checked={checked} onToggle={(v) => onToggle(entry.id, v)} />
              </div>
            )
          })}
        </div>
      </div>

      <Button type="button" variant="primary" fullWidth disabled={selection.length === 0} onClick={() => void run()}>
        {selection.length > 0 ? CULL_RUN_ACTION(selection.length) : CULL_RUN_SELECT_FIRST}
      </Button>

      {runState === 'queued' ? (
        <p className="text-xs text-success" role="status">
          {CULL_RUN_QUEUED}
        </p>
      ) : runState === 'error' ? (
        <p className="text-xs text-error" role="alert">
          Could not start the run.
        </p>
      ) : null}
    </aside>
  )
}
