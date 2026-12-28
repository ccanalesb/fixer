import { useState } from 'react'
import { Button } from '../ui/Button'
import { ErrorBoundary } from '../../data'
import { CullAPI, JobsAPI, CULL_LOCAL_SIGNALS_JOB_TYPE, type CullQualitySummary } from '../../services/api'
import { keys, useQuery } from '../../data'
import {
  CULL_BUCKET_BLURRED,
  CULL_BUCKET_CLOSED_EYES,
  CULL_BUCKET_DUPLICATES,
  CULL_BUCKET_HIGHLIGHTS,
  CULL_BUCKET_MAYBE,
  CULL_BUCKET_SELECTED,
  CULL_BUCKET_UNRATED,
  CULL_QUALITY_CUTS,
  CULL_QUALITY_DUPLICATES,
  CULL_QUALITY_LAST_RUN,
  CULL_QUALITY_NO_RUN,
  CULL_QUALITY_PANEL,
  CULL_QUALITY_RUN_ACTION,
  CULL_QUALITY_RUN_QUEUED,
  CULL_QUALITY_RUN_SELECT_FIRST,
} from '../../constants/strings'

const BUCKET_ROWS = [
  ['selected', CULL_BUCKET_SELECTED],
  ['highlights', CULL_BUCKET_HIGHLIGHTS],
  ['maybe', CULL_BUCKET_MAYBE],
  ['duplicates', CULL_BUCKET_DUPLICATES],
  ['blurred', CULL_BUCKET_BLURRED],
  ['closed_eyes', CULL_BUCKET_CLOSED_EYES],
  ['unrated', CULL_BUCKET_UNRATED],
] as const

/**
 * The Cull module's right-side panel: the latest quality run (thresholds and how many photos went to
 * each bucket) and the run button for the photos selected in the grid.
 */
export function QualityPanel({ selection }: { selection: readonly string[] }) {
  return (
    <ErrorBoundary fallback={() => null}>
      <QualityPanelBody selection={selection} />
    </ErrorBoundary>
  )
}

function QualityPanelBody({ selection }: { selection: readonly string[] }) {
  const summary = useQuery(keys.cull.qualitySummary(), () => CullAPI.qualitySummary())
  const [runState, setRunState] = useState<'idle' | 'queued' | 'error'>('idle')

  const run = async () => {
    try {
      await JobsAPI.create(CULL_LOCAL_SIGNALS_JOB_TYPE, { image_keys: [...selection] })
      setRunState('queued')
    } catch {
      setRunState('error')
    }
  }

  const last = summary.last_run
  const counts = summary.counts
  return (
    <aside className="w-72 shrink-0 space-y-3">
      <div className="rounded-card border border-border bg-surface p-3.5">
        <h3 className="text-[13px] font-semibold text-text">{CULL_QUALITY_PANEL}</h3>
        {last ? (
          <>
            <p className="mt-1.5 text-xs text-text-secondary">{CULL_QUALITY_LAST_RUN(last.total)}</p>
            {last.blur_cut !== null && last.soft_cut !== null ? (
              <p className="mt-0.5 text-xs text-text-tertiary">{CULL_QUALITY_CUTS(last.blur_cut, last.soft_cut)}</p>
            ) : null}
            <p className="mt-0.5 text-xs text-text-tertiary">{CULL_QUALITY_DUPLICATES(last.duplicate_groups)}</p>
          </>
        ) : (
          <p className="mt-1.5 text-xs text-text-tertiary">{CULL_QUALITY_NO_RUN}</p>
        )}
        <div className="mt-2 divide-y divide-border">
          {BUCKET_ROWS.map(([bucket, label]) => (
            <div key={bucket} className="flex items-center justify-between py-1.5 text-[13px]">
              <span className="text-text-secondary">{label}</span>
              <span className="font-semibold tabular-nums text-text">
                {counts[bucket as keyof CullQualitySummary['counts']].toLocaleString('en-US')}
              </span>
            </div>
          ))}
        </div>
      </div>

      <Button type="button" variant="primary" fullWidth disabled={selection.length === 0} onClick={() => void run()}>
        {selection.length > 0 ? CULL_QUALITY_RUN_ACTION(selection.length) : CULL_QUALITY_RUN_SELECT_FIRST}
      </Button>

      {runState === 'queued' ? (
        <p className="text-xs text-success" role="status">
          {CULL_QUALITY_RUN_QUEUED}
        </p>
      ) : runState === 'error' ? (
        <p className="text-xs text-error" role="alert">
          Could not start the run.
        </p>
      ) : null}
    </aside>
  )
}
