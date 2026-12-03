import { Suspense, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { keys, useQuery, ErrorBoundary } from '../../data'
import { LrWritebackAPI } from '../../services/api'
import type { Run } from '../../types/run'
import { forCatalogKind } from '../../utils/catalogKindCopy'
import { formatDateTime } from '../../utils/date'
import { runCulls } from '../../utils/runWords'
import { Button } from '../ui/Button'
import { Spinner } from '../ui/Spinner'
import { UndoRunDialog } from './UndoRunDialog'
import { WritePreviewDialog } from './WritePreviewDialog'
import {
  LIGHTROOM_MARKS_OPEN_SETTINGS,
  RUN_LIGHTROOM_NOTHING_YET_FILES,
  RUN_LIGHTROOM_NOTHING_YET_LR,
  RUN_LIGHTROOM_NOT_ALLOWED_FILES,
  RUN_LIGHTROOM_NOT_ALLOWED_LR,
  RUN_LIGHTROOM_UNDONE_FILES,
  RUN_LIGHTROOM_UNDONE_LR,
  RUN_LIGHTROOM_WRITING,
  RUN_LIGHTROOM_WROTE_FILES,
  RUN_LIGHTROOM_WROTE_LR,
  SETTINGS_ROUTE,
  UNDO_RUN,
  WRITE_TO_FILES,
  WRITE_TO_LIGHTROOM,
} from '../../constants/strings'

const REDECIDE = 'batch_redecide_cull_verdicts_from_stored_answers'

/** Runs whose results are marks: culling runs and re-decides. */
function runDecides(run: Pick<Run, 'type'>): boolean {
  return runCulls(run) || run.type === REDECIDE
}

function Marks({ run }: { run: Run }) {
  const settings = useQuery(keys.lrWriteback.settings(), () => LrWritebackAPI.getSettings())
  const writes = useQuery(keys.lrWriteback.run(run.id), () => LrWritebackAPI.runWrites(run.id))
  const [dialog, setDialog] = useState<'write' | 'undo' | null>(null)
  const [undone, setUndone] = useState(false)

  const kind = settings.catalog_kind
  const allowed = settings.write_stars || settings.write_reject
  const settled = run.status === 'finished' || run.status === 'stopped'
  const canWrite = allowed && settled && runDecides(run) && !writes.writing
  const canUndo = writes.current_photos > 0 && !writes.writing
  if (!runDecides(run) && writes.wrote_photos === 0) return null

  const when = writes.last_written_at ? formatDateTime(writes.last_written_at) : ''
  let line: ReactNode
  if (writes.writing) {
    line = (
      <span className="inline-flex items-center gap-2">
        <Spinner sizeClass="h-4 w-4" /> {RUN_LIGHTROOM_WRITING}
      </span>
    )
  } else if (writes.current_photos > 0) {
    line = forCatalogKind(kind, RUN_LIGHTROOM_WROTE_LR, RUN_LIGHTROOM_WROTE_FILES)(writes.current_photos, when)
  } else if (undone || writes.wrote_photos > 0) {
    line = forCatalogKind(kind, RUN_LIGHTROOM_UNDONE_LR, RUN_LIGHTROOM_UNDONE_FILES)
  } else if (!allowed) {
    line = (
      <>
        {forCatalogKind(kind, RUN_LIGHTROOM_NOT_ALLOWED_LR, RUN_LIGHTROOM_NOT_ALLOWED_FILES)}{' '}
        <Link to={SETTINGS_ROUTE} className="font-medium text-accent hover:underline">
          {LIGHTROOM_MARKS_OPEN_SETTINGS}
        </Link>
        .
      </>
    )
  } else {
    line = forCatalogKind(kind, RUN_LIGHTROOM_NOTHING_YET_LR, RUN_LIGHTROOM_NOTHING_YET_FILES)
  }

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3">
      <p className="text-sm text-text-secondary">{line}</p>
      <div className="flex flex-wrap gap-2">
        {canUndo && (
          <Button size="sm" onClick={() => setDialog('undo')}>
            {UNDO_RUN}
          </Button>
        )}
        {canWrite && (
          <Button size="sm" variant="primary" onClick={() => setDialog('write')}>
            {forCatalogKind(kind, WRITE_TO_LIGHTROOM, WRITE_TO_FILES)}
          </Button>
        )}
      </div>
      {dialog === 'write' && (
        <WritePreviewDialog
          scope={{ run_id: run.id }}
          catalogKind={kind}
          onCancel={() => setDialog(null)}
          onWritten={() => {
            setUndone(false)
            setDialog(null)
          }}
        />
      )}
      {dialog === 'undo' && (
        <UndoRunDialog
          runId={run.id}
          catalogKind={kind}
          onCancel={() => setDialog(null)}
          onUndone={() => {
            setUndone(true)
            setDialog(null)
          }}
        />
      )}
    </div>
  )
}

/** On a results page: write the run's marks after a preview, and undo everything it wrote. */
export function RunLightroomMarks({ run }: { run: Run }) {
  return (
    <ErrorBoundary fallback={() => null}>
      <Suspense fallback={null}>
        <Marks run={run} />
      </Suspense>
    </ErrorBoundary>
  )
}
