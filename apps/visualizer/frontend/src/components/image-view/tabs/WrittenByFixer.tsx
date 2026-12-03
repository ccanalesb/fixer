import { Link } from 'react-router-dom'
import type { LrWritebackPhotoDetailResponse } from '../../../services/api'
import { formatDateTime } from '../../../utils/date'
import { runTitle } from '../../../utils/runWords'
import {
  ACTIVITY_ROUTE,
  WRITTEN_BY_FIXER_EARLIER_RUN,
  WRITTEN_BY_FIXER_FILE,
  WRITTEN_BY_FIXER_LR,
  WRITTEN_BY_FIXER_NOTHING,
  WRITTEN_BY_FIXER_REJECT,
  WRITTEN_BY_FIXER_RUN,
  WRITTEN_BY_FIXER_STARS,
} from '../../../constants/strings'
import { Fact, FactsBlock } from '../detail-blocks'

type RunRef = LrWritebackPhotoDetailResponse['written_by']['stars']

function ByRun({ run }: { run: RunRef }) {
  if (!run) return <span className="text-text-tertiary">{WRITTEN_BY_FIXER_EARLIER_RUN}</span>
  return (
    <>
      {WRITTEN_BY_FIXER_RUN}{' '}
      <Link to={`${ACTIVITY_ROUTE}/${encodeURIComponent(run.id)}`} className="font-medium text-accent hover:underline">
        {runTitle({ name: run.name, type: run.type ?? '' })}
      </Link>
    </>
  )
}

/** What Fixer wrote on this photo, when, and which run wrote it. */
export function WrittenByFixer({ detail, isFolder }: { detail: LrWritebackPhotoDetailResponse; isFolder: boolean }) {
  const stars = detail.rating.app_wrote
  const reject = detail.flag.app_wrote_reject
  const when = detail.written_at ? formatDateTime(detail.written_at) : null
  return (
    <FactsBlock title={isFolder ? WRITTEN_BY_FIXER_FILE : WRITTEN_BY_FIXER_LR}>
      {!stars && !reject ? (
        <dd className="col-span-2 text-text-secondary">{WRITTEN_BY_FIXER_NOTHING}</dd>
      ) : null}
      <Fact
        label={WRITTEN_BY_FIXER_STARS}
        value={
          stars ? (
            <span className="text-xs text-text-secondary">
              {when ? `${when} · ` : null}
              <ByRun run={detail.written_by.stars} />
            </span>
          ) : null
        }
      />
      <Fact
        label={WRITTEN_BY_FIXER_REJECT}
        value={
          reject ? (
            <span className="text-xs text-text-secondary">
              {when ? `${when} · ` : null}
              <ByRun run={detail.written_by.reject} />
            </span>
          ) : null
        }
      />
    </FactsBlock>
  )
}
