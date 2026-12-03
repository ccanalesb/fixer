import { useState } from 'react'
import { Link } from 'react-router-dom'
import { RunsAPI } from '../../services/api'
import { useJobEvents } from '../../hooks/useRuns'
import type { Job } from '../../types/job'
import { SINGLE_PHOTO_RUN_TYPES, runFinishedNotice } from '../../utils/runWords'
import { Button } from '../ui/Button'
import {
  ACTIVITY_ROUTE,
  RUN_NOTICE_DISMISS,
  RUN_NOTICE_OPEN_ACTIVITY,
  RUN_NOTICE_OPEN_RESULT,
  RUN_NOTICE_RECOVERED,
  RUN_RESULT_ROUTE,
} from '../../constants/strings'

type Notice = { text: string; to: string; action: string; tone: 'done' | 'problem' }

/** Statuses that need the photographer to know, wherever they are. */
const ENDED = new Set<Job['status']>(['completed', 'failed', 'paused'])

/** A run that finishes, or stops on a problem, says so wherever the photographer is. */
export function RunFinishNotice() {
  const [notice, setNotice] = useState<Notice | null>(null)
  const [seen] = useState(() => new Set<string>())

  useJobEvents({
    onChange: (job) => {
      if (job === null) {
        setNotice({ text: RUN_NOTICE_RECOVERED, to: ACTIVITY_ROUTE, action: RUN_NOTICE_OPEN_ACTIVITY, tone: 'done' })
        return
      }
      // Once per outcome: a run that paused and later finished says both.
      const seenKey = `${job.id}:${job.status}`
      if (!ENDED.has(job.status) || seen.has(seenKey)) return
      if (job.metadata?.part_of_run || job.metadata?.automatic || SINGLE_PHOTO_RUN_TYPES.has(job.type)) return
      seen.add(seenKey)
      void RunsAPI.get(job.id)
        .then((run) =>
          setNotice({
            text: runFinishedNotice(run),
            to: run.photo_run ? RUN_RESULT_ROUTE(run.id) : ACTIVITY_ROUTE,
            action: run.photo_run ? RUN_NOTICE_OPEN_RESULT : RUN_NOTICE_OPEN_ACTIVITY,
            tone: run.status === 'finished' ? 'done' : 'problem',
          }),
        )
        .catch(() => {})
    },
  })

  if (!notice) return null
  return (
    <div className="fixed bottom-6 right-6 z-[60] max-w-md" role="status" aria-live="polite">
      <div
        className={`flex items-center gap-3 rounded-card border bg-bg p-4 shadow-card ${
          notice.tone === 'done' ? 'border-accent/30' : 'border-error/30'
        }`}
      >
        <p className="text-sm font-medium text-text">{notice.text}</p>
        <Link
          to={notice.to}
          onClick={() => setNotice(null)}
          className="shrink-0 text-sm font-semibold text-accent hover:underline"
        >
          {notice.action}
        </Link>
        <Button size="sm" variant="ghost" onClick={() => setNotice(null)} aria-label={RUN_NOTICE_DISMISS}>
          ×
        </Button>
      </div>
    </div>
  )
}
