import type { Run } from '../../types/run'
import { Badge } from '../ui/badges'
import { Card } from '../ui/Card'
import {
  runBadge,
  runCulls,
  runDoes,
  runModels,
  runOutcome,
  runPercent,
  runPhotosLine,
  runSoFar,
  runStatusBesideCount,
  runStatusSentence,
  runTitle,
  runWhen,
} from '../../utils/runWords'
import { RunActions } from './RunActions'
import { RunPausePanel } from './RunPausePanel'
import { RunTechnicalDetails } from './RunTechnicalDetails'
import {
  RUN_FIELD_AI,
  RUN_FIELD_DOES,
  RUN_FIELD_PHOTOS,
  RUN_FIELD_SO_FAR,
  RUN_FIELD_WHEN,
  RUN_FOLLOW_UP,
} from '../../constants/strings'

export function RunProgressBar({ value }: { value: number }) {
  return (
    <div
      className="mt-3 h-2 w-full rounded-full bg-surface"
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="h-2 rounded-full bg-accent transition-all duration-300" style={{ width: `${value}%` }} />
    </div>
  )
}

/** A run that is running, queued, paused or waiting, in plain words. */
export function RunCard({ run, onChanged }: { run: Run; onChanged: () => void }) {
  const badge = runBadge(run)
  const photos = runPhotosLine(run)
  const soFar = runSoFar(run)
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-text">{runTitle(run)}</h3>
          <p className="text-sm text-text-secondary">
            {runCulls(run) ? runStatusSentence(run) : runStatusBesideCount(run)}
          </p>
          <RunFollowUps run={run} />
        </div>
        <Badge variant={badge.variant}>{badge.label}</Badge>
      </div>
      {run.status !== 'paused' && <RunProgressBar value={runPercent(run)} />}
      <RunPausePanel run={run} onChanged={onChanged} />
      <dl className="mt-3 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 text-sm">
        {photos && (
          <>
            <dt className="text-text-tertiary">{RUN_FIELD_PHOTOS}</dt>
            <dd className="text-text">{photos}</dd>
          </>
        )}
        <dt className="text-text-tertiary">{RUN_FIELD_DOES}</dt>
        <dd className="text-text">{runDoes(run)}</dd>
        <dt className="text-text-tertiary">{RUN_FIELD_AI}</dt>
        <dd className="text-text">{runModels(run)}</dd>
        {soFar && (
          <>
            <dt className="text-text-tertiary">{RUN_FIELD_SO_FAR}</dt>
            <dd className="text-text">{soFar}</dd>
          </>
        )}
        <dt className="text-text-tertiary">{RUN_FIELD_WHEN}</dt>
        <dd className="text-text">{runWhen(run)}</dd>
      </dl>
      <RunActions run={run} onChanged={onChanged} />
      <RunTechnicalDetails run={run} />
    </Card>
  )
}

/** What was done from the run's page afterwards, such as a write to Lightroom. */
function RunFollowUps({ run }: { run: Run }) {
  return run.follow_ups.map((f) => (
    <div key={f.id} className="text-sm text-text-tertiary">
      {RUN_FOLLOW_UP(runTitle({ name: null, type: f.type }), runBadge(f).label)}
    </div>
  ))
}

/** A finished, stopped or failed run, as one row of the past runs. */
export function PastRunRow({ run, onChanged }: { run: Run; onChanged: () => void }) {
  const badge = runBadge(run)
  const photos = runPhotosLine(run)
  return (
    <div className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-text">
            {runTitle(run)} <Badge variant={badge.variant}>{badge.label}</Badge>
          </div>
          <div className="text-sm text-text-tertiary">
            {[runWhen(run), photos, runOutcome(run)].filter(Boolean).join(' · ')}
          </div>
          <RunFollowUps run={run} />
        </div>
      </div>
      <RunActions run={run} onChanged={onChanged} />
      <RunTechnicalDetails run={run} />
    </div>
  )
}
