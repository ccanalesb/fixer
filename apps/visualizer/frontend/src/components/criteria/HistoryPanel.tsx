import { Suspense } from 'react'
import { ErrorBoundary, ErrorState, keys, useQuery } from '../../data'
import {
  CriteriaAPI,
  type CriterionKind,
  type CriterionVersion,
  type CriteriaForecast,
  type CriteriaPerspective,
  type CriteriaProfile,
} from '../../services/api'
import { Modal } from '../modal/Modal'
import { Badge } from '../ui/badges'
import { Button } from '../ui/Button'
import {
  CRITERIA_CLOSE,
  CRITERIA_CURRENT,
  CRITERIA_FIXERS_VERSION,
  CRITERIA_FORECAST_SUMMARY,
  CRITERIA_FULL_TEXT,
  CRITERIA_GO_BACK,
  CRITERIA_HISTORY_LEAD,
  CRITERIA_HISTORY_LOADING,
  CRITERIA_HISTORY_TITLE,
  CRITERIA_VERSION_DATE,
} from '../../constants/strings'

type Content = CriterionVersion['content']

function FullText({ kind, content }: { kind: CriterionKind; content: Content }) {
  if (kind === 'perspective') {
    const c = content as CriteriaPerspective['content']
    return <pre className="whitespace-pre-wrap font-sans">{c.prompt_markdown}</pre>
  }
  if (kind === 'forecast') {
    const c = content as CriteriaForecast['content']
    return (
      <>
        <p>{CRITERIA_FORECAST_SUMMARY(c.high_from_level, c.threshold)}</p>
        {c.questions.map((q) => (
          <p key={q.id}>
            <b className="text-text">{q.name}</b>: {q.instructions}
          </p>
        ))}
      </>
    )
  }
  const c = content as CriteriaProfile['content']
  return (
    <>
      {c.definition.dimensions.map((d) => (
        <p key={d.slug}>
          <b className="text-text">{d.name}</b>: {d.question}
        </p>
      ))}
      {Object.entries(c.rule.level_sets).map(([set, bands]) => (
        <p key={set}>
          {set}: fails at {bands.fails_at_most} or below, strong from {bands.strong_at_least}
        </p>
      ))}
    </>
  )
}

function Versions({
  kind,
  subject,
  highlight,
  onGoBack,
}: {
  kind: CriterionKind
  subject: string
  highlight: number | null
  onGoBack: ((v: CriterionVersion) => void) | null
}) {
  const history = useQuery(keys.criteria.history(kind, subject), () => CriteriaAPI.history(kind, subject))
  return (
    <div className="space-y-3">
      {history.versions.map((v) => (
        <div
          key={v.version}
          className={`rounded-card border p-3 text-sm ${v.version === highlight ? 'border-accent' : 'border-border'}`}
          data-testid={`version-${v.version}`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-text">v{v.version}</span>
            <span className="text-text-tertiary">{CRITERIA_VERSION_DATE(v.created_at)}</span>
            {v.by_fixer ? <Badge>{CRITERIA_FIXERS_VERSION}</Badge> : null}
            {v.current ? <Badge variant="success">{CRITERIA_CURRENT}</Badge> : null}
          </div>
          <p className="mt-1 text-text">{v.change}</p>
          <details className="mt-2 text-xs text-text-secondary" open={v.version === highlight}>
            <summary className="cursor-pointer text-accent">{CRITERIA_FULL_TEXT}</summary>
            <div className="mt-1 space-y-1">
              <FullText kind={kind} content={v.content} />
            </div>
          </details>
          {!v.current && onGoBack ? (
            <div className="mt-2">
              <Button size="sm" onClick={() => onGoBack(v)}>
                {CRITERIA_GO_BACK(v.version)}
              </Button>
            </div>
          ) : null}
        </div>
      ))}
    </div>
  )
}

/** Every version of one criterion, newest first; going back loads a version into the editor. */
export function HistoryPanel({
  kind,
  subject,
  name,
  highlight = null,
  onGoBack,
  onClose,
}: {
  kind: CriterionKind
  subject: string
  name: string
  highlight?: number | null
  /** Null shows the history read only. */
  onGoBack: ((v: CriterionVersion) => void) | null
  onClose: () => void
}) {
  return (
    <Modal onClose={onClose} maxWidth="2xl">
      <div className="p-6 flex flex-col gap-4 bg-bg max-h-[90vh] overflow-y-auto">
        <div>
          <h2 className="text-lg font-semibold text-text">{CRITERIA_HISTORY_TITLE(name)}</h2>
          <p className="text-sm text-text-tertiary">{CRITERIA_HISTORY_LEAD}</p>
        </div>
        <ErrorBoundary fallback={({ error, reset }) => <ErrorState error={error} reset={reset} />}>
          <Suspense fallback={<p className="text-sm text-text-secondary">{CRITERIA_HISTORY_LOADING}</p>}>
            <Versions kind={kind} subject={subject} highlight={highlight} onGoBack={onGoBack} />
          </Suspense>
        </ErrorBoundary>
        <div className="flex justify-end">
          <Button size="sm" variant="ghost" onClick={onClose}>
            {CRITERIA_CLOSE}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
