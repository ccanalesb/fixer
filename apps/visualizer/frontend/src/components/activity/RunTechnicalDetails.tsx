import { useState } from 'react'
import { JobsAPI } from '../../services/api'
import type { Job } from '../../types/job'
import type { Run } from '../../types/run'
import { JobDetailModal } from '../jobs/JobDetailModal'
import { runTitle } from '../../utils/runWords'
import { jobTypeLabel } from '../../utils/jobTypeLabel'
import { RUN_TECHNICAL_DETAILS, RUN_TECHNICAL_DETAILS_OPEN } from '../../constants/strings'

/** Logs, the raw request and the result, behind one disclosure. */
export function RunTechnicalDetails({ run }: { run: Run }) {
  const [job, setJob] = useState<Job | null>(null)
  const [error, setError] = useState<string | null>(null)
  const open = (id: string) => {
    setError(null)
    JobsAPI.get(id)
      .then(setJob)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-text-tertiary hover:text-text">{RUN_TECHNICAL_DETAILS}</summary>
      <div className="mt-2 space-y-1 text-text-secondary">
        <p>
          <span className="font-mono text-xs">{run.type}</span> · <span className="font-mono text-xs">{run.id}</span>
          {run.current_step ? <> · {run.current_step}</> : null}
        </p>
        {run.error ? <p className="text-error">{run.error}</p> : null}
        <button type="button" className="font-medium text-accent hover:underline" onClick={() => open(run.id)}>
          {RUN_TECHNICAL_DETAILS_OPEN(runTitle(run))}
        </button>
        {run.follow_ups.map((f) => (
          <div key={f.id}>
            <button type="button" className="font-medium text-accent hover:underline" onClick={() => open(f.id)}>
              {RUN_TECHNICAL_DETAILS_OPEN(jobTypeLabel(f.type))}
            </button>{' '}
            <span className="text-text-tertiary">({f.status})</span>
          </div>
        ))}
        {error ? <p className="text-error">{error}</p> : null}
      </div>
      {job && <JobDetailModal job={job} onClose={() => setJob(null)} />}
    </details>
  )
}
