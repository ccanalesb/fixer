import { Suspense, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Card } from '../components/ui/Card'
import { Badge } from '../components/ui/badges'
import { Button } from '../components/ui/Button'
import { TabNav } from '../components/ui/Tabs'
import { SkeletonGrid } from '../components/ui/page-states'
import { ErrorBoundary, ErrorState } from '../data'
import { RunPhotosGrid } from '../components/activity/RunPhotosGrid'
import { RunProgressBar } from '../components/activity/RunCard'
import { RunTechnicalDetails } from '../components/activity/RunTechnicalDetails'
import { RunLightroomMarks } from '../components/lightroom/RunLightroomMarks'
import { MadeUnder } from '../components/criteria/MadeUnder'
import { canResume, canStop, isMoving, useRunControls } from '../hooks/useRunControls'
import { RunPausePanel } from '../components/activity/RunPausePanel'
import { useLiveRun } from '../hooks/useRuns'
import type { Run, RunDecision } from '../types/run'
import {
  runBadge,
  runCulls,
  runMakes,
  runModels,
  runPercent,
  runPhotosLine,
  runProgress,
  runStatusBesideCount,
  runTitle,
  runWhen,
} from '../utils/runWords'
import {
  ACTIVITY_ROUTE,
  RUN_ARCHIVE_PREPARED_OF,
  RUN_BACK_TO_ACTIVITY,
  RUN_CHECKED_FEWER,
  RUN_CHECKED_OF,
  RUN_CHOOSING_PHOTOS,
  RUN_CULLING_PROFILES,
  RUN_FILLING_IN,
  RUN_KEPT_NOT_YET,
  RUN_PREPARED_OF,
  RUN_DISAGREE_HINT,
  RUN_DONE_OF,
  RUN_NO_PHOTOS,
  RUN_NOT_FOUND,
  RUN_RESUME,
  RUN_RUNNING_NOW,
  RUN_STILL_TO_DO,
  RUN_STOP,
  RUN_STOPPED_BEFORE_PHOTOS,
  RUN_STOPPED_KEEPS,
  RUN_TAB_ALL,
  RUN_TAB_KEPT,
  RUN_TAB_SET_ASIDE,
  RUN_TAB_TO_DO,
} from '../constants/strings'

type Tab = 'all' | RunDecision

const fmt = (n: number) => n.toLocaleString('en-US')

/** A number in the summary that opens those photos. */
function Num({ value, onClick, label }: { value: number; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="font-semibold text-accent hover:underline tabular-nums"
    >
      {fmt(value)}
    </button>
  )
}

function Summary({ run, onPick }: { run: Run; onPick: (t: Tab) => void }) {
  const s = run.summary!
  const toDo = runProgress(run)?.toDo ?? 0
  const partial = toDo > 0
  const moving = isMoving(run)
  const finished = run.status === 'finished'
  const photos = s.photos === 1 ? 'photo' : 'photos'
  const fewer = s.checked !== null && s.checked < s.photos
  const keptToDo = s.kept_to_do ?? 0
  const made = runMakes(run)
  return (
    <Card className="mb-6">
      {runCulls(run) ? (
        <p className="text-text-secondary">
          Of <b className="text-text">{fmt(s.photos)}</b> {photos}, {moving ? 'so far ' : ''}Fixer kept{' '}
          <Num value={s.kept} onClick={() => onPick('kept')} label={`${fmt(s.kept)} kept`} /> and set aside{' '}
          <Num value={s.set_aside} onClick={() => onPick('set_aside')} label={`${fmt(s.set_aside)} set aside`} />.
          {partial && (
            <>
              {' '}
              <Num value={toDo} onClick={() => onPick('to_do')} label={RUN_STILL_TO_DO(toDo)} /> still to do
              {keptToDo > 0 && made ? `, ${RUN_KEPT_NOT_YET(keptToDo, toDo, made)}` : ''}.
            </>
          )}
        </p>
      ) : (
        <p className="text-text-secondary">
          {fewer || partial || !finished ? 'This run covers' : 'Fixer worked on'}{' '}
          <b className="text-text">{fmt(s.photos)}</b> {photos}
          {partial ? (
            <>
              ; <Num value={toDo} onClick={() => onPick('to_do')} label={RUN_STILL_TO_DO(toDo)} /> still to do.
            </>
          ) : (
            '.'
          )}
        </p>
      )}
      {fewer && (
        <p className="mt-1 text-sm text-text-secondary">
          {RUN_CHECKED_FEWER(s.checked!, s.photos, runCulls(run), finished)}
        </p>
      )}
      {runCulls(run) && <p className="mt-1 text-sm text-text-tertiary">{RUN_DISAGREE_HINT}</p>}
      {run.culling_profiles && run.culling_profiles.names.length > 0 ? (
        <p className="mt-1 text-sm text-text-secondary" data-testid="run-culling-profiles">
          {RUN_CULLING_PROFILES(run.culling_profiles)}
        </p>
      ) : null}
      {run.criteria && run.status !== 'running' && run.status !== 'queued' ? (
        <div className="mt-3 border-t border-border pt-3">
          <MadeUnder madeUnder={run.criteria} runId={run.id} />
        </div>
      ) : null}
    </Card>
  )
}

function ProgressNotice({ run, onChanged }: { run: Run; onChanged: () => void }) {
  const { busy, error, stop, resume } = useRunControls(run, onChanged)
  const progress = runProgress(run)
  const toDo = progress?.toDo ?? 0
  const active = canStop(run)
  const moving = isMoving(run)
  if (!active && !(canResume(run) && toDo > 0) && run.status !== 'failed') return null
  const done = progress?.done ?? 0
  return (
    <div
      role="status"
      className={`mb-4 rounded-card border p-4 ${
        moving ? 'border-accent/25 bg-accent-light' : 'border-warning/30 bg-warning/[0.06]'
      }`}
    >
      <p className="font-semibold text-text">{runStatusBesideCount(run)}</p>
      {progress && (
        <p className="mt-1 text-sm text-text-secondary">
          {RUN_DONE_OF(done, progress.total)} <b className="text-text">{RUN_STILL_TO_DO(toDo)}</b>
          {run.status === 'running' ? ` · ${RUN_RUNNING_NOW}` : ''}
        </p>
      )}
      {canResume(run) && progress && done > 0 && (
        <p className="mt-1 text-sm text-text-secondary">{RUN_STOPPED_KEEPS(done)}</p>
      )}
      <RunPausePanel run={run} onChanged={onChanged} />
      {moving && <RunProgressBar value={runPercent(run)} />}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {canResume(run) && (
          <Button size="sm" variant="primary" disabled={busy} onClick={() => void resume()}>
            {RUN_RESUME}
          </Button>
        )}
        {active && (
          <Button size="sm" disabled={busy} onClick={() => void stop()}>
            {RUN_STOP}
          </Button>
        )}
        {error && <span className="text-sm text-error">{error}</span>}
      </div>
    </div>
  )
}

/** While the archive is first prepared: how many of the run's photos are prepared and checked, and how far the archive is. */
function FillingIn({ run }: { run: Run }) {
  const p = run.preparation
  if (!p) return null
  const s = run.summary
  const total = s?.photos ?? (p.reading ? null : p.photos)
  const checked = runProgress(run)?.done ?? 0
  return (
    <section className="mb-4" data-testid="run-filling-in" aria-label={RUN_FILLING_IN}>
      <Card>
        <h2 className="text-card-title text-text">{RUN_FILLING_IN}</h2>
        <p className="mt-1 text-sm text-text-secondary">{RUN_PREPARED_OF(p.prepared, p.photos, p.reading)}</p>
        <p className="text-sm text-text-secondary">{RUN_CHECKED_OF(checked, total)}</p>
        <p className="mt-2 text-xs text-text-tertiary">
          {RUN_ARCHIVE_PREPARED_OF(p.archive_prepared, p.archive_photos, p.reading)}
        </p>
      </Card>
    </section>
  )
}

/** What one run produced: a summary whose numbers filter the Photos grid below it. */
export function RunResultPage() {
  const { runId = '' } = useParams()
  const { run, error, refresh, revision } = useLiveRun(runId)
  const [tab, setTab] = useState<Tab>('all')

  if (error && !run) {
    return (
      <div>
        <Link to={ACTIVITY_ROUTE} className="text-sm text-accent hover:underline">
          {RUN_BACK_TO_ACTIVITY}
        </Link>
        <p className="mt-4 text-text-secondary">{RUN_NOT_FOUND}</p>
      </div>
    )
  }
  if (!run) return <SkeletonGrid count={12} />

  const badge = runBadge(run)
  const s = run.summary
  const toDo = s?.to_do ?? 0
  const tabs = [
    { id: 'all', label: RUN_TAB_ALL },
    ...(runCulls(run)
      ? [
          { id: 'kept', label: RUN_TAB_KEPT },
          { id: 'set_aside', label: RUN_TAB_SET_ASIDE },
        ]
      : []),
    ...(toDo > 0 ? [{ id: 'to_do', label: RUN_TAB_TO_DO }] : []),
  ]
  const activeTab = tabs.some((t) => t.id === tab) ? tab : 'all'

  return (
    <div>
      <div className="mb-6 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-section text-text mb-2">
            {runTitle(run)} <Badge variant={badge.variant}>{badge.label}</Badge>
          </h1>
          <p className="text-text-secondary">
            {[runWhen(run), runPhotosLine(run), runModels(run)].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Link to={ACTIVITY_ROUTE} className="shrink-0 text-sm font-medium text-accent hover:underline">
          {RUN_BACK_TO_ACTIVITY}
        </Link>
      </div>

      <ProgressNotice run={run} onChanged={() => void refresh()} />
      <FillingIn run={run} />
      <RunLightroomMarks run={run} />

      {s ? (
        <>
          <Summary run={run} onPick={setTab} />
          <TabNav tabs={tabs} activeTab={activeTab} onTabChange={(t) => setTab(t as Tab)} />
          <div className="mt-6">
            <ErrorBoundary fallback={({ error: e, reset }) => <ErrorState error={e} reset={reset} />}>
              <Suspense fallback={<SkeletonGrid count={12} />}>
                <RunPhotosGrid
                  runId={run.id}
                  decision={activeTab === 'all' ? null : activeTab}
                  revision={revision}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
        </>
      ) : (
        <Card className="mb-6">
          <p className="text-text-secondary">
            {!run.photo_run ? RUN_NO_PHOTOS : canStop(run) ? RUN_CHOOSING_PHOTOS : RUN_STOPPED_BEFORE_PHOTOS}
          </p>
        </Card>
      )}
      <RunTechnicalDetails run={run} />
    </div>
  )
}
