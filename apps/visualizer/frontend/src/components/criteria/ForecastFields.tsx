import { useState } from 'react'
import { Button } from '../ui/Button'
import { Badge } from '../ui/badges'
import {
  CRITERIA_FOLLOWS_RUBRIC,
  CRITERIA_FORECAST_LEVEL,
  CRITERIA_FORECAST_ON,
  CRITERIA_FORECAST_THRESHOLD,
  SFQ_ADD,
  SFQ_APPLIES,
  SFQ_LEVEL,
  SFQ_NAME,
  SFQ_NEW_NAME,
  SFQ_NONE,
  SFQ_OPTIONAL,
  SFQ_PERSPECTIVE,
  SFQ_PERSPECTIVE_HINT,
  SFQ_PERSPECTIVE_NONE,
  SFQ_QUESTION,
  SFQ_REMOVE,
  SFQ_REMOVE_TITLE,
  SFQ_TAB_LEVELS,
  SFQ_TAB_QUESTIONS,
  CRITERIA_UNLINK_NOTE,
  CRITERIA_WRITTEN_BY_YOU,
} from '../../constants/strings'
import { EmptyDot, Segmented } from '../cull/Segmented'
import { emptyLevels, followsRubric, newDraftQuestion, type DraftQuestion } from '../cull/forecastQuestionsDraft'
import type { ForecastEdit } from './forecastEdit'

type Tab = 'questions' | 'levels'

const INPUT = 'w-full border border-border rounded-base px-2 py-1 bg-bg text-text text-sm'

export function ForecastFields({
  edit,
  onChange,
  perspectives,
  fieldErrors,
}: {
  edit: ForecastEdit
  onChange: (fn: (e: ForecastEdit) => ForecastEdit) => void
  perspectives: { slug: string; name: string }[]
  fieldErrors: { field: string; message: string }[]
}) {
  const [tab, setTab] = useState<Tab>('questions')
  const [levelsKey, setLevelsKey] = useState(edit.questions[0]?.key ?? '')
  const draft = edit.questions
  const setDraft = (fn: (d: DraftQuestion[]) => DraftQuestion[]) => onChange((e) => ({ ...e, questions: fn(e.questions) }))
  const update = (key: string, change: Partial<DraftQuestion>) =>
    setDraft((d) => d.map((q) => (q.key === key ? { ...q, ...change } : q)))
  /** A change to what the model is asked: written by hand, so the question no longer follows its rubric. */
  const write = (key: string, change: Partial<DraftQuestion>) => update(key, { ...change, linked: false })
  const perspectiveName = (slug: string) => perspectives.find((p) => p.slug === slug)?.name ?? slug
  const errorsFor = (q: DraftQuestion, suffix?: string) =>
    q.id ? fieldErrors.filter((e) => (suffix ? e.field === `${q.id}.${suffix}` : e.field.split('.')[0] === q.id)) : []
  const levelsQuestion = draft.find((q) => q.key === levelsKey) ?? draft[0]

  const add = () => {
    const q = newDraftQuestion(SFQ_NEW_NAME)
    setDraft((d) => [...d, q])
    setLevelsKey(q.key)
  }

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-text">
          <input
            type="checkbox"
            checked={edit.enabled}
            onChange={(e) => {
              const enabled = e.target.checked
              onChange((x) => ({ ...x, enabled }))
            }}
          />
          {CRITERIA_FORECAST_ON}
        </label>
        <label className="flex items-center gap-2 text-text-secondary">
          {CRITERIA_FORECAST_LEVEL}
          <select
            className="border border-border rounded-base px-2 py-1 bg-bg text-text"
            value={edit.high_from_level}
            onChange={(e) => {
              const high_from_level = Number(e.target.value)
              onChange((x) => ({ ...x, high_from_level }))
            }}
          >
            {[5, 6, 7, 8, 9, 10].map((n) => (
              <option key={n} value={n}>
                {n}+
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-text-secondary">
          {CRITERIA_FORECAST_THRESHOLD}
          <input
            type="number"
            min={0.1}
            max={99.9}
            step={0.1}
            className="w-20 border border-border rounded-base px-2 py-1 bg-bg text-text"
            value={Math.round(edit.threshold * 1000) / 10}
            onChange={(e) => {
              const threshold = Number(e.target.value) / 100
              onChange((x) => ({ ...x, threshold }))
            }}
          />
        </label>
      </div>

      <Segmented<Tab>
        asTabs
        label="Forecast question sections"
        value={tab}
        onChange={setTab}
        options={[
          { id: 'questions', label: SFQ_TAB_QUESTIONS },
          { id: 'levels', label: SFQ_TAB_LEVELS },
        ]}
      />

      <div role="tabpanel">
        {tab === 'questions' ? (
          <div className="space-y-2">
            {draft.length === 0 ? <p className="text-text-secondary">{SFQ_NONE}</p> : null}
            {draft.map((q) => (
              <div key={q.key} className="bg-surface rounded-base p-3 flex flex-col gap-2">
                <div className="flex gap-2 items-center">
                  <input
                    className={`${INPUT} font-semibold`}
                    aria-label={SFQ_NAME}
                    value={q.name}
                    onChange={(e) => update(q.key, { name: e.target.value })}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    title={SFQ_REMOVE_TITLE}
                    onClick={() => setDraft((d) => d.filter((x) => x.key !== q.key))}
                  >
                    {SFQ_REMOVE}
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <span className="font-medium text-text-secondary">{SFQ_PERSPECTIVE}</span>
                  <select
                    className="border border-border rounded-base px-2 py-1 bg-bg text-text"
                    aria-label={`${SFQ_PERSPECTIVE} · ${q.name}`}
                    value={q.perspective_slug ?? ''}
                    onChange={(e) => update(q.key, { perspective_slug: e.target.value || null })}
                  >
                    <option value="">{SFQ_PERSPECTIVE_NONE}</option>
                    {perspectives.map((p) => (
                      <option key={p.slug} value={p.slug}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <span className="text-xs text-text-tertiary">{SFQ_PERSPECTIVE_HINT}</span>
                  {q.perspective_slug !== null ? (
                    followsRubric(q) ? (
                      <Badge>{CRITERIA_FOLLOWS_RUBRIC(perspectiveName(q.perspective_slug))}</Badge>
                    ) : (
                      <Badge variant="accent">{CRITERIA_WRITTEN_BY_YOU}</Badge>
                    )
                  ) : null}
                </div>
                <textarea
                  className={`${INPUT} min-h-[52px]`}
                  aria-label={`${SFQ_QUESTION} · ${q.name}`}
                  value={q.instructions}
                  onChange={(e) => write(q.key, { instructions: e.target.value })}
                />
                <label className="flex items-center gap-2 text-text-secondary">
                  <input type="checkbox" checked={q.optional} onChange={(e) => write(q.key, { optional: e.target.checked })} />
                  {SFQ_OPTIONAL}
                </label>
                {q.optional ? (
                  <div className="ml-4 pl-3 border-l-2 border-border flex flex-col gap-1.5">
                    <span className="font-medium text-text-secondary">{SFQ_APPLIES}</span>
                    <textarea
                      className={`${INPUT} min-h-[52px]`}
                      aria-label={`${SFQ_APPLIES} · ${q.name}`}
                      value={q.applies ?? ''}
                      onChange={(e) => write(q.key, { applies: e.target.value })}
                    />
                  </div>
                ) : null}
                {errorsFor(q).map((e) => (
                  <p key={e.field + e.message} className="text-xs text-error" role="alert">
                    {e.message}
                  </p>
                ))}
              </div>
            ))}
            <Button type="button" size="sm" variant="secondary" onClick={add}>
              {SFQ_ADD}
            </Button>
            <p className="text-xs text-text-tertiary">{CRITERIA_UNLINK_NOTE}</p>
          </div>
        ) : null}

        {tab === 'levels' && levelsQuestion ? (
          <div className="space-y-3">
            <Segmented
              label={SFQ_TAB_LEVELS}
              value={levelsQuestion.key}
              onChange={setLevelsKey}
              options={draft.map((q) => {
                const e = emptyLevels(q)
                return { id: q.key, label: <>{q.name || SFQ_NEW_NAME}{e ? <EmptyDot>{e}</EmptyDot> : null}</> }
              })}
            />
            <div className="grid grid-cols-[28px_1fr] gap-x-2 gap-y-1.5 items-center">
              {levelsQuestion.levels.map((text, i) => (
                <div key={i} className="contents">
                  <span className="text-xs text-text-tertiary text-right">{i + 1}</span>
                  <input
                    className={`${INPUT} ${text.trim() ? '' : 'border-warning'}`}
                    aria-label={SFQ_LEVEL(i + 1, levelsQuestion.name)}
                    aria-invalid={!text.trim()}
                    value={text}
                    onChange={(e) =>
                      write(levelsQuestion.key, {
                        levels: levelsQuestion.levels.map((l, k) => (k === i ? e.target.value : l)),
                      })
                    }
                  />
                </div>
              ))}
            </div>
            {errorsFor(levelsQuestion, 'levels').map((e) => (
              <p key={e.message} className="text-xs text-error" role="alert">
                {e.message}
              </p>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}
