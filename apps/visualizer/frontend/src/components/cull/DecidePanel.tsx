import { useState } from 'react'
import { Button } from '../ui/Button'
import { CullAPI, CullingProfilesAPI, JobsAPI, type PipelineSettingResponse } from '../../services/api'
import { keys, useQuery } from '../../data'
import { RowSwitch } from './RowSwitch'
import {
  DECIDE_PANEL_PROFILE,
  DECIDE_PANEL_PROFILE_ANSWERS,
  DECIDE_PANEL_PROFILE_SUB,
  DECIDE_PANEL_FILTER_RULE,
  DECIDE_PANEL_FORECAST,
  DECIDE_PANEL_FORECAST_SUB,
  DECIDE_PANEL_THRESHOLD,
  DECIDE_PANEL_VERDICTS,
  DECIDE_PANEL_VERDICT,
  DECIDE_PANEL_SET_ASIDE,
  DECIDE_PANEL_CULL,
  DECIDE_PANEL_CULL_PICK,
  DECIDE_PANEL_CULL_PICK_SUB,
  DECIDE_REDECIDE_ACTION,
  DECIDE_REDECIDE_QUEUED,
} from '../../constants/strings'

const REDECIDE_JOB_TYPE = 'batch_redecide_cull_verdicts_from_stored_answers'

/** One threshold stepper row for the Score forecast panel. */
function ThresholdStepper({ value, onStep }: { value: number; onStep: (v: number) => void }) {
  const step = 0.005
  const fmt = value.toFixed(3)
  return (
    <span className="inline-flex items-center gap-0.5 overflow-hidden rounded-[7px] border border-border">
      <button
        type="button"
        aria-label="lower threshold"
        className="h-6 w-6 bg-surface text-text hover:bg-surface-hover"
        onClick={() => onStep(Math.max(0, value - step))}
      >
        −
      </button>
      <span className="min-w-[46px] text-center text-[13px] font-semibold tabular-nums">{fmt}</span>
      <button
        type="button"
        aria-label="raise threshold"
        className="h-6 w-6 bg-surface text-text hover:bg-surface-hover"
        onClick={() => onStep(Math.min(1, value + step))}
      >
        +
      </button>
    </span>
  )
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-card border border-border bg-surface p-3.5">
      <h3 className="text-[13px] font-semibold text-text">{title}</h3>
      <div className="mt-1 divide-y divide-border">{children}</div>
    </div>
  )
}

function Row({ name, sub, trailing }: { name: string; sub?: string; trailing?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 py-2">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-text">{name}</div>
        {sub ? <div className="text-[11px] text-text-tertiary">{sub}</div> : null}
      </div>
      {trailing}
    </div>
  )
}

/**
 * Decide module's culling controls, as the left panel the module shell prototype draws (ADR-0024):
 * the culling-profile switches, the Score forecast threshold, a verdict tally, and Re-decide.
 */
export function DecidePanel() {
  const pipeline = useQuery(keys.cullingProfiles.pipeline(), () => CullingProfilesAPI.getPipeline())
  const summary = useQuery(keys.cull.summary(), () => CullAPI.summary())
  const [runState, setRunState] = useState<'idle' | 'queued' | 'error'>('idle')

  const cfg: PipelineSettingResponse['config'] = pipeline.config
  const threshold = cfg.score_forecast.threshold
  const cullPickEnabled = cfg.local_signals?.find((b) => b.id === 'cull-not-selected')?.enabled ?? false

  const setThreshold = (v: number) => {
    void CullingProfilesAPI.saveScoreForecast({ threshold: v }).catch(() => {})
  }

  const redecide = async () => {
    try {
      await JobsAPI.create(REDECIDE_JOB_TYPE, {})
      setRunState('queued')
    } catch {
      setRunState('error')
    }
  }

  return (
    <aside className="w-full shrink-0 space-y-3 lg:order-2 lg:w-72">
      <Panel title={DECIDE_PANEL_PROFILE}>
        <Row
          name={DECIDE_PANEL_PROFILE_ANSWERS}
          sub={DECIDE_PANEL_PROFILE_SUB}
          trailing={
            <RowSwitch
              label={DECIDE_PANEL_PROFILE_ANSWERS}
              checked={cfg.culling_profiles_enabled}
              onToggle={(v) => void CullingProfilesAPI.saveCullingProfileSwitches({ enabled: v })}
            />
          }
        />
        <Row
          name={DECIDE_PANEL_FILTER_RULE}
          trailing={
            <RowSwitch
              label={DECIDE_PANEL_FILTER_RULE}
              checked={cfg.culling_profiles_filter_enabled}
              onToggle={(v) => void CullingProfilesAPI.saveCullingProfileSwitches({ filter_enabled: v })}
            />
          }
        />
      </Panel>

      <Panel title={DECIDE_PANEL_FORECAST}>
        <Row
          name={DECIDE_PANEL_FORECAST}
          sub={DECIDE_PANEL_FORECAST_SUB}
          trailing={
            <RowSwitch
              label={DECIDE_PANEL_FORECAST}
              checked={cfg.score_forecast.enabled}
              onToggle={(v) => void CullingProfilesAPI.saveScoreForecast({ enabled: v })}
            />
          }
        />
        <div className="flex items-center justify-between gap-2 py-2">
          <span className="text-[13px] font-medium text-text">{DECIDE_PANEL_THRESHOLD}</span>
          <ThresholdStepper value={threshold} onStep={setThreshold} />
        </div>
      </Panel>

      <Panel title={DECIDE_PANEL_CULL}>
        <Row
          name={DECIDE_PANEL_CULL_PICK}
          sub={DECIDE_PANEL_CULL_PICK_SUB}
          trailing={
            <RowSwitch
              label={DECIDE_PANEL_CULL_PICK}
              checked={cullPickEnabled}
              onToggle={(v) => void CullingProfilesAPI.saveLocalSignal({ id: 'cull-not-selected', enabled: v })}
            />
          }
        />
      </Panel>

      <Panel title={DECIDE_PANEL_VERDICTS}>
        <Row name={DECIDE_PANEL_VERDICT(summary.not_passed_count, DECIDE_PANEL_SET_ASIDE)} />
        <Row name={DECIDE_PANEL_VERDICT(summary.tab_counts.culling_profile, DECIDE_PANEL_PROFILE)} />
        <Row name={DECIDE_PANEL_VERDICT(summary.tab_counts.score_forecast, DECIDE_PANEL_FORECAST)} />
      </Panel>

      <Button type="button" variant="primary" fullWidth onClick={() => void redecide()}>
        {DECIDE_REDECIDE_ACTION}
      </Button>

      {runState === 'queued' ? (
        <p className="text-xs text-success" role="status">
          {DECIDE_REDECIDE_QUEUED}
        </p>
      ) : runState === 'error' ? (
        <p className="text-xs text-error" role="alert">
          Could not start the run.
        </p>
      ) : null}
    </aside>
  )
}
