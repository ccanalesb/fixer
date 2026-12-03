import { Link } from 'react-router-dom'
import { canResume, canStop, useRunControls } from '../../hooks/useRunControls'
import type { Run } from '../../types/run'
import { Button } from '../ui/Button'
import {
  RUN_OPEN_RESULT,
  RUN_OPEN_SO_FAR,
  RUN_RESULT_ROUTE,
  RUN_RESUME,
  RUN_STOP,
} from '../../constants/strings'

export function RunActions({
  run,
  onChanged,
  showOpen = true,
}: {
  run: Run
  onChanged: () => void
  showOpen?: boolean
}) {
  const { busy, error, stop, resume } = useRunControls(run, onChanged)
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {canResume(run) && (
        <Button size="sm" variant="primary" disabled={busy} onClick={() => void resume()}>
          {RUN_RESUME}
        </Button>
      )}
      {canStop(run) && (
        <Button size="sm" disabled={busy} onClick={() => void stop()}>
          {RUN_STOP}
        </Button>
      )}
      {showOpen && run.photo_run && run.summary && (
        <Link
          to={RUN_RESULT_ROUTE(run.id)}
          className={`inline-flex items-center rounded-base px-3 py-1.5 text-sm font-medium ${
            run.status === 'finished'
              ? 'bg-accent text-white border-2 border-accent'
              : 'bg-surface text-text border border-border hover:bg-surface-hover'
          }`}
        >
          {run.status === 'finished' ? RUN_OPEN_RESULT : RUN_OPEN_SO_FAR}
        </Link>
      )}
      {error && <span className="text-sm text-error">{error}</span>}
    </div>
  )
}
