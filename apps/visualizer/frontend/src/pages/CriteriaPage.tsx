import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { ErrorBoundary, ErrorState, criteriaChanged, keys, useQuery } from '../data'
import {
  ApiRequestError,
  CriteriaAPI,
  CullingProfilesAPI,
  PerspectivesAPI,
  type CriteriaDraft,
  type CriteriaMadeUnder,
  type CriteriaOverview,
  type CriterionKind,
  type CriterionVersion,
} from '../services/api'
import { Card } from '../components/ui/Card'
import { Badge } from '../components/ui/badges'
import { Button } from '../components/ui/Button'
import { ForecastFields } from '../components/criteria/ForecastFields'
import { ForecastFollow, type FollowChoice } from '../components/criteria/ForecastFollow'
import { followsRubric } from '../components/cull/forecastQuestionsDraft'
import { minimalNewProfileBody } from '../components/cull/minimalProfile'
import { fromForecastEdit, toForecastEdit, type ForecastEdit } from '../components/criteria/forecastEdit'
import { HistoryPanel } from '../components/criteria/HistoryPanel'
import { ImpactBox } from '../components/criteria/ImpactBox'
import { MadeUnder } from '../components/criteria/MadeUnder'
import { useApplyToChecked } from '../hooks/useApplyToChecked'
import { useCriteriaEffect } from '../hooks/useCriteriaEffect'
import { ProfileFields, type ProfileContent } from '../components/criteria/ProfileFields'
import { RubricFields, type PerspectiveContent } from '../components/criteria/RubricFields'
import { ReviewAndStartReturnNotice } from '../components/review-and-start/ReturnNotice'
import { useUnsavedChangesGuard } from '../hooks/useUnsavedChangesGuard'
import { perspectiveSummary } from '../utils/perspectiveSummary'
import {
  CRITERIA_ACTIVE,
  CRITERIA_APPLY,
  CRITERIA_CANCEL,
  CRITERIA_CHECKED_DEFAULT_NAME,
  CRITERIA_CHECKED_LEAD,
  CRITERIA_CHECKED_NONE,
  CRITERIA_CHECKED_SCOPE,
  CRITERIA_CHECKED_TITLE,
  CRITERIA_CLOSE,
  CRITERIA_COSTS_AI,
  CRITERIA_COSTS_INSTANT,
  CRITERIA_COSTS_LIGHTROOM,
  CRITERIA_COSTS_TITLE,
  CRITERIA_CULLING_ON,
  CRITERIA_COMBINE_ALL,
  CRITERIA_COMBINE_ANY,
  CRITERIA_COMBINE_TITLE,
  CRITERIA_CULLING_SETS_ASIDE,
  CRITERIA_FOLLOW_CHOOSE,
  CRITERIA_FOLLOWS_RUBRIC,
  CRITERIA_DUPLICATE,
  CRITERIA_DUPLICATE_HINT,
  CRITERIA_EDIT,
  CRITERIA_EDIT_RUBRIC,
  CRITERIA_FORECAST,
  CRITERIA_FORECAST_LEAD,
  CRITERIA_FORECAST_OFF,
  CRITERIA_FORECAST_SUMMARY,
  CRITERIA_HISTORY,
  CRITERIA_LEAD,
  CRITERIA_LOADED_NOTE,
  CRITERIA_NEEDS_AI,
  CRITERIA_NEW_BLANK_PROFILE,
  CRITERIA_NEW_PROFILE_NAME,
  CRITERIA_NEWER_SAVED,
  CRITERIA_OTHER_CRITERIA,
  CRITERIA_NO_AI,
  CRITERIA_NOT_MEASURED,
  CRITERIA_OFF,
  CRITERIA_PERSPECTIVES,
  CRITERIA_PERSPECTIVES_LEAD,
  CRITERIA_PROFILE_ACTIVE,
  CRITERIA_PROFILE_SUMMARY,
  CRITERIA_PROFILES,
  CRITERIA_PROFILES_LEAD,
  CRITERIA_RESTORE_FIXER,
  CRITERIA_RESTORED_FIXER,
  CRITERIA_SAVE,
  CRITERIA_SAVE_NOTE,
  CRITERIA_SAVED,
  CRITERIA_SAVED_OFF,
  CRITERIA_SAVED_SETUP,
  CRITERIA_SAVED_WITH_FORECAST,
  CRITERIA_SAVING,
  CRITERIA_TITLE,
  CRITERIA_UNSAVED,
  CRITERIA_UP_TO_DATE,
  CRITERIA_VERSION_DATE,
  CRITERIA_WENT_BACK,
  CRITERIA_WRITTEN_BY_YOU,
} from '../constants/strings'

type CullingSetup = CriteriaOverview['setup']

type Editing =
  | { kind: 'culling_profile'; subject: string; content: ProfileContent; note?: string }
  | { kind: 'forecast'; edit: ForecastEdit; note?: string }
  | { kind: 'perspective'; subject: string; content: PerspectiveContent; note?: string }
  | { kind: 'setup'; setup: CullingSetup }

type HistoryOpen = { kind: CriterionKind; subject: string; highlight: number | null; readOnly: boolean }

const FORECAST_SUBJECT = 'forecast'

function draftOf(e: Editing): CriteriaDraft {
  if (e.kind === 'culling_profile') return { kind: e.kind, subject: e.subject, content: e.content }
  if (e.kind === 'forecast') return { kind: e.kind, content: fromForecastEdit(e.edit) }
  if (e.kind === 'perspective') return { kind: e.kind, subject: e.subject, content: e.content }
  return { kind: 'setup', ...e.setup }
}

/** The saved state the draft is compared with; null when its criterion is gone. */
function savedDraft(e: Editing, o: CriteriaOverview): CriteriaDraft | null {
  if (e.kind === 'culling_profile') {
    const p = o.profiles.find((x) => x.slug === e.subject)
    return p ? { kind: e.kind, subject: e.subject, content: p.content } : null
  }
  if (e.kind === 'forecast') return { kind: e.kind, content: fromForecastEdit(toForecastEdit(o.forecast.content)) }
  if (e.kind === 'perspective') {
    const p = o.perspectives.find((x) => x.slug === e.subject)
    return p ? { kind: e.kind, subject: e.subject, content: p.content } : null
  }
  return { kind: 'setup', ...o.setup }
}

const editingNote = (e: Editing | null) => (e && e.kind !== 'setup' ? e.note : undefined)

function nameOf(o: CriteriaOverview, kind: CriterionKind, subject: string): string {
  if (kind === 'forecast') return CRITERIA_FORECAST
  if (kind === 'perspective') return o.perspectives.find((p) => p.slug === subject)?.content.display_name ?? subject
  return o.profiles.find((p) => p.slug === subject)?.content.name ?? subject
}

function contentEditing(kind: CriterionKind, subject: string, content: CriterionVersion['content'], note: string): Editing {
  if (kind === 'forecast') return { kind, edit: toForecastEdit(content as CriteriaOverview['forecast']['content']), note }
  if (kind === 'perspective') return { kind, subject, content: content as PerspectiveContent, note }
  return { kind, subject, content: content as ProfileContent, note }
}

/** Whether a criterion the photos were decided under has been saved again since. */
function hasNewerVersion(m: CriteriaMadeUnder): boolean {
  return m.made_under.some((r) => m.current.some((c) => c.kind === r.kind && c.subject === r.subject && c.version > r.version))
}

function freeSlug(base: string, taken: readonly string[]): string {
  let slug = base
  for (let n = 2; taken.includes(slug); n++) slug = `${base}-${n}`
  return slug
}

function ActionLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="text-sm font-medium text-accent hover:underline" onClick={onClick}>
      {children}
    </button>
  )
}

function CriteriaPageInner({ embedded }: { embedded: boolean }) {
  const overview = useQuery(keys.criteria.overview(), () => CriteriaAPI.overview())
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState<Editing | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<{ field: string; message: string }[]>([])
  const [saved, setSaved] = useState<{ message: string; redecideOnly: boolean; perspective: string | null } | null>(null)
  const [historyOpen, setHistoryOpen] = useState<HistoryOpen | null>(null)
  const [followChoice, setFollowChoice] = useState<FollowChoice>(null)
  const { apply, busy: applying, error: applyError } = useApplyToChecked()

  const draft = editing ? draftOf(editing) : null
  const base = editing ? savedDraft(editing, overview) : null
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(base)
  const { effect, error: effectError } = useCriteriaEffect(dirty ? draft : null)
  useUnsavedChangesGuard(dirty, CRITERIA_UNSAVED)
  const follow = editing?.kind === 'perspective' && dirty && effect ? effect.forecast_questions : []
  const offersUpdate = follow.some((f) => f.after !== null)
  const mustChoose = offersUpdate && followChoice === null
  const updatesForecast = offersUpdate && followChoice === 'update'
  const impact = updatesForecast && effect?.with_forecast_update ? { ...effect, ...effect.with_forecast_update } : effect

  useEffect(() => {
    const id = location.hash.slice(1)
    if (id) document.getElementById(id)?.scrollIntoView({ block: 'start' })
  }, [location.hash])

  useEffect(() => {
    const ref = params.get('history')
    if (!ref) return
    const [kind, ...rest] = ref.split(':')
    const version = Number(params.get('version'))
    if (kind === 'culling_profile' || kind === 'forecast' || kind === 'perspective') {
      setHistoryOpen({ kind, subject: rest.join(':') || FORECAST_SUBJECT, highlight: version || null, readOnly: true })
    }
  }, [params])

  const closeHistory = () => {
    setHistoryOpen(null)
    if (params.has('history')) {
      params.delete('history')
      params.delete('version')
      setParams(params, { replace: true })
    }
  }

  const startEditing = (next: Editing | null) => {
    if (dirty && !window.confirm(CRITERIA_UNSAVED)) return
    setError(null)
    setFieldErrors([])
    setFollowChoice(null)
    setEditing(next)
  }

  const save = async () => {
    if (!editing || !draft) return
    setSaving(true)
    setError(null)
    setFieldErrors([])
    try {
      const { version, forecast_version } = await CriteriaAPI.save(draft, editingNote(editing), updatesForecast)
      const label =
        editing.kind === 'culling_profile'
          ? editing.content.name
          : editing.kind === 'perspective'
            ? editing.content.display_name
            : CRITERIA_FORECAST
      setSaved({
        message:
          editing.kind === 'setup' || version === null
            ? CRITERIA_SAVED_SETUP
            : forecast_version !== null
              ? CRITERIA_SAVED_WITH_FORECAST(`${label} v${version}`, forecast_version)
              : editing.kind === 'culling_profile' && !overview.setup.active_profiles.includes(editing.subject)
                ? CRITERIA_SAVED_OFF(`${label} v${version}`)
                : CRITERIA_SAVED(`${label} v${version}`),
        redecideOnly: impact !== null && impact.instant !== null && impact.answers_needed === 0 && impact.scores_needed === 0,
        perspective: editing.kind === 'perspective' ? editing.subject : null,
      })
      setEditing(null)
      setFollowChoice(null)
      criteriaChanged()
    } catch (e) {
      if (e instanceof ApiRequestError) setFieldErrors([...e.validationErrors])
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  const restoreFixer = async (kind: CriterionKind, subject: string) => {
    try {
      const { fixer } = await CriteriaAPI.history(kind, subject)
      if (fixer) startEditing(contentEditing(kind, subject, fixer, CRITERIA_RESTORED_FIXER))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const goBack = (v: CriterionVersion) => {
    if (!historyOpen) return
    const { kind, subject } = historyOpen
    closeHistory()
    startEditing(contentEditing(kind, subject, v.content, CRITERIA_WENT_BACK(v.version)))
  }

  const duplicate = async (slug: string, name: string) => {
    try {
      await CullingProfilesAPI.duplicate(slug, {
        new_slug: freeSlug(`${slug}-copy`, overview.profiles.map((p) => p.slug)),
        new_name: `${name} (copy)`,
      })
      criteriaChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const newBlankProfile = async () => {
    try {
      await CullingProfilesAPI.create(
        minimalNewProfileBody(freeSlug('new-profile', overview.profiles.map((p) => p.slug)), CRITERIA_NEW_PROFILE_NAME),
      )
      criteriaChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const togglePerspective = async (slug: string, active: boolean) => {
    try {
      await PerspectivesAPI.update(slug, { active })
      criteriaChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const setupDraft = editing?.kind === 'setup' ? editing.setup : overview.setup
  const editSetup = (fn: (s: CullingSetup) => CullingSetup) => {
    const next = fn(setupDraft)
    if (editing?.kind === 'setup') setEditing({ kind: 'setup', setup: next })
    else startEditing({ kind: 'setup', setup: next })
  }

  const errorsByField = Object.fromEntries(fieldErrors.map((e) => [e.field, e.message]))

  const saveBar = (extra?: ReactNode) => (
    <div className="mt-4 space-y-3 border-t border-border pt-4">
      {editingNote(editing) ? (
        <p className="rounded-base bg-accent-light px-3 py-2 text-sm text-text">{CRITERIA_LOADED_NOTE(editingNote(editing)!)}</p>
      ) : null}
      {dirty ? (
        <ImpactBox
          effect={impact}
          error={effectError}
          rubricUnchanged={
            draft?.kind === 'perspective' &&
            base?.kind === 'perspective' &&
            draft.content.prompt_markdown === base.content.prompt_markdown
          }
        />
      ) : null}
      <ForecastFollow follow={follow} choice={followChoice} onChoose={setFollowChoice} />
      {error ? (
        <p className="text-sm text-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" disabled={!dirty || saving || mustChoose} onClick={() => void save()}>
          {saving ? CRITERIA_SAVING : CRITERIA_SAVE}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => startEditing(null)}>
          {CRITERIA_CANCEL}
        </Button>
        {extra}
      </div>
      {mustChoose ? <p className="text-xs text-text-secondary">{CRITERIA_FOLLOW_CHOOSE}</p> : null}
      <p className="text-xs text-text-tertiary">{CRITERIA_SAVE_NOTE}</p>
    </div>
  )

  const restoreButton = (kind: CriterionKind, subject: string, has: boolean) =>
    has ? (
      <Button size="sm" variant="ghost" onClick={() => void restoreFixer(kind, subject)}>
        {CRITERIA_RESTORE_FIXER}
      </Button>
    ) : null

  const openHistory = (kind: CriterionKind, subject: string) =>
    setHistoryOpen({ kind, subject, highlight: null, readOnly: false })

  const fc = overview.forecast
  const checked = overview.checked
  const perspectiveOptions = overview.perspectives.map((p) => ({ slug: p.slug, name: p.content.display_name }))

  return (
    <div>
      {embedded ? null : (
        <>
          <div className="mb-6">
            <h1 className="text-section text-text mb-2">{CRITERIA_TITLE}</h1>
            <p className="text-text-secondary">{CRITERIA_LEAD}</p>
          </div>
          <ReviewAndStartReturnNotice />
        </>
      )}
      {saved ? (
        <div
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-success/25 bg-success/[0.06] p-4"
          role="status"
        >
          <p className="text-sm text-text">{saved.message}</p>
          <div className="flex gap-2">
            {checked.photos > 0 ? (
              <Button
                size="sm"
                variant="primary"
                disabled={applying}
                onClick={() => void apply({ run_id: null, redecide_only: saved.redecideOnly, perspective_slug: saved.perspective })}
              >
                {CRITERIA_APPLY}
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={() => setSaved(null)}>
              {CRITERIA_CLOSE}
            </Button>
          </div>
          {applyError ? <p className="w-full text-xs text-error">{applyError}</p> : null}
        </div>
      ) : null}
      {error && !editing ? (
        <p className="mb-4 text-sm text-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-6 min-w-0">
          <Card>
            <div id="culling-profiles" className="scroll-mt-24">
              <h2 className="text-card-title text-text">{CRITERIA_PROFILES}</h2>
              <p className="text-sm text-text-tertiary">{CRITERIA_PROFILES_LEAD}</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-4 text-sm text-text">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={setupDraft.culling_profiles_enabled}
                  onChange={(e) => {
                    const on = e.target.checked
                    editSetup((s) => ({ ...s, culling_profiles_enabled: on }))
                  }}
                />
                {CRITERIA_CULLING_ON}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={setupDraft.culling_profiles_filter_enabled}
                  onChange={(e) => {
                    const on = e.target.checked
                    editSetup((s) => ({ ...s, culling_profiles_filter_enabled: on }))
                  }}
                />
                {CRITERIA_CULLING_SETS_ASIDE}
              </label>
            </div>
            <div className="mt-4 divide-y divide-border rounded-card border border-border">
              {overview.profiles.map((p) => {
                const isEditing = editing?.kind === 'culling_profile' && editing.subject === p.slug
                const active = setupDraft.active_profiles.includes(p.slug)
                return (
                  <div key={p.slug} className="p-4" data-testid={`profile-${p.slug}`}>
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="checkbox"
                        aria-label={CRITERIA_PROFILE_ACTIVE(p.content.name)}
                        checked={active}
                        onChange={(e) => {
                          const on = e.target.checked
                          editSetup((s) => ({
                            ...s,
                            active_profiles: on ? [...s.active_profiles, p.slug] : s.active_profiles.filter((x) => x !== p.slug),
                          }))
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-text">
                          {p.content.name} <span className="font-normal text-text-tertiary">v{p.version}</span>
                        </div>
                        <div className="text-xs text-text-tertiary">
                          {CRITERIA_PROFILE_SUMMARY(p.content.definition.dimensions.length, CRITERIA_VERSION_DATE(p.saved_at))}
                        </div>
                      </div>
                      {!p.measured ? <Badge variant="warning">{CRITERIA_NOT_MEASURED}</Badge> : null}
                      {active ? <Badge variant="success">{CRITERIA_ACTIVE}</Badge> : <Badge>{CRITERIA_OFF}</Badge>}
                      <div className="flex gap-3">
                        {!isEditing ? (
                          <ActionLink onClick={() => startEditing({ kind: 'culling_profile', subject: p.slug, content: p.content })}>
                            {CRITERIA_EDIT}
                          </ActionLink>
                        ) : null}
                        <ActionLink onClick={() => void duplicate(p.slug, p.content.name)}>{CRITERIA_DUPLICATE}</ActionLink>
                        <ActionLink onClick={() => openHistory('culling_profile', p.slug)}>{CRITERIA_HISTORY}</ActionLink>
                      </div>
                    </div>
                    {isEditing && editing.kind === 'culling_profile' ? (
                      <div className="mt-4">
                        <ProfileFields
                          content={editing.content}
                          onChange={(fn) =>
                            setEditing((e) => (e?.kind === 'culling_profile' ? { ...e, content: fn(e.content), note: undefined } : e))
                          }
                          fieldErrors={errorsByField}
                        />
                        {saveBar(restoreButton('culling_profile', p.slug, p.has_fixer_version))}
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
            {setupDraft.active_profiles.length > 1 ? (
              <fieldset className="mt-3 space-y-1 rounded-base border border-border bg-surface px-3.5 py-2.5 text-sm text-text">
                <legend className="sr-only">{CRITERIA_COMBINE_TITLE}</legend>
                <div aria-hidden className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">
                  {CRITERIA_COMBINE_TITLE}
                </div>
                {(
                  [
                    ['any', CRITERIA_COMBINE_ANY],
                    ['all', CRITERIA_COMBINE_ALL],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="profiles-combine"
                      checked={setupDraft.profiles_combine === value}
                      onChange={() => editSetup((s) => ({ ...s, profiles_combine: value }))}
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
            ) : null}
            {editing?.kind === 'setup' ? saveBar() : null}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button size="sm" variant="secondary" onClick={() => void newBlankProfile()}>
                {CRITERIA_NEW_BLANK_PROFILE}
              </Button>
              <p className="text-xs text-text-tertiary">{CRITERIA_DUPLICATE_HINT}</p>
            </div>
          </Card>

          <Card>
            <div className="flex items-start justify-between gap-3">
              <div id="forecast" className="scroll-mt-24">
                <h2 className="text-card-title text-text">
                  {CRITERIA_FORECAST} <span className="text-sm font-normal text-text-tertiary">v{fc.version}</span>
                </h2>
                <p className="text-sm text-text-tertiary">{CRITERIA_FORECAST_LEAD}</p>
              </div>
              <div className="flex shrink-0 gap-3">
                {editing?.kind !== 'forecast' ? (
                  <ActionLink onClick={() => startEditing({ kind: 'forecast', edit: toForecastEdit(fc.content) })}>{CRITERIA_EDIT}</ActionLink>
                ) : null}
                <ActionLink onClick={() => openHistory('forecast', FORECAST_SUBJECT)}>{CRITERIA_HISTORY}</ActionLink>
              </div>
            </div>
            {editing?.kind === 'forecast' ? (
              <div className="mt-4">
                <ForecastFields
                  edit={editing.edit}
                  onChange={(fn) => setEditing((e) => (e?.kind === 'forecast' ? { ...e, edit: fn(e.edit), note: undefined } : e))}
                  perspectives={perspectiveOptions}
                  fieldErrors={fieldErrors}
                />
                {saveBar(restoreButton('forecast', FORECAST_SUBJECT, fc.has_fixer_version))}
              </div>
            ) : (
              <div className="mt-3 space-y-2 text-sm">
                <p className="text-text">
                  {fc.content.enabled ? CRITERIA_FORECAST_SUMMARY(fc.content.high_from_level, fc.content.threshold) : CRITERIA_FORECAST_OFF}
                </p>
                <div className="divide-y divide-border">
                  {fc.content.questions.map((q) => (
                    <div key={q.id} className="py-2">
                      <div className="flex flex-wrap items-center gap-2 font-medium text-text">
                        {q.name}
                        {q.perspective_slug !== null ? (
                          followsRubric(q) ? (
                            <Badge>
                              {CRITERIA_FOLLOWS_RUBRIC(
                                perspectiveOptions.find((p) => p.slug === q.perspective_slug)?.name ?? q.perspective_slug,
                              )}
                            </Badge>
                          ) : (
                            <Badge variant="accent">{CRITERIA_WRITTEN_BY_YOU}</Badge>
                          )
                        ) : null}
                      </div>
                      <p className="text-text-secondary">{q.instructions}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>

          <Card padding="none">
            <div id="perspectives" className="p-4 pb-2 scroll-mt-24">
              <h2 className="text-card-title text-text">{CRITERIA_PERSPECTIVES}</h2>
              <p className="text-sm text-text-tertiary">{CRITERIA_PERSPECTIVES_LEAD}</p>
            </div>
            <div className="divide-y divide-border">
              {overview.perspectives.map((p) => {
                const isEditing = editing?.kind === 'perspective' && editing.subject === p.slug
                return (
                  <div key={p.slug} className="px-4 py-3" data-testid={`perspective-${p.slug}`}>
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1"
                        aria-label={CRITERIA_PROFILE_ACTIVE(p.content.display_name)}
                        checked={p.active}
                        onChange={(e) => void togglePerspective(p.slug, e.target.checked)}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-text">
                          {p.content.display_name} <span className="font-normal text-text-tertiary">v{p.version}</span>{' '}
                          {!p.active ? <Badge>{CRITERIA_OFF}</Badge> : null}
                        </div>
                        {!isEditing ? <div className="text-xs text-text-tertiary line-clamp-2">{perspectiveSummary(p.content)}</div> : null}
                      </div>
                      <div className="flex shrink-0 gap-3">
                        {!isEditing ? (
                          <ActionLink onClick={() => startEditing({ kind: 'perspective', subject: p.slug, content: p.content })}>
                            {CRITERIA_EDIT_RUBRIC}
                          </ActionLink>
                        ) : null}
                        <ActionLink onClick={() => openHistory('perspective', p.slug)}>{CRITERIA_HISTORY}</ActionLink>
                      </div>
                    </div>
                    {isEditing && editing.kind === 'perspective' ? (
                      <div className="mt-3">
                        <RubricFields
                          content={editing.content}
                          onChange={(fn) =>
                            setEditing((e) => (e?.kind === 'perspective' ? { ...e, content: fn(e.content), note: undefined } : e))
                          }
                        />
                        {saveBar(restoreButton('perspective', p.slug, p.has_fixer_version))}
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <h2 className="font-semibold text-text">{CRITERIA_CHECKED_TITLE}</h2>
            <p className="mt-1 text-sm text-text-tertiary">{CRITERIA_CHECKED_LEAD}</p>
            {checked.photos === 0 || !checked.made_under ? (
              <p className="mt-3 text-sm text-text-secondary">{CRITERIA_CHECKED_NONE}</p>
            ) : (
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-text">
                    {CRITERIA_CHECKED_SCOPE(checked.name ?? CRITERIA_CHECKED_DEFAULT_NAME, checked.photos)}
                  </span>
                  {checked.made_under.outdated ? (
                    <Badge variant="accent">
                      {hasNewerVersion(checked.made_under) ? CRITERIA_NEWER_SAVED : CRITERIA_OTHER_CRITERIA}
                    </Badge>
                  ) : (
                    <Badge>{CRITERIA_UP_TO_DATE}</Badge>
                  )}
                </div>
                <MadeUnder madeUnder={checked.made_under} runId={null} />
              </div>
            )}
          </Card>
          <Card>
            <h2 className="font-semibold text-text">{CRITERIA_COSTS_TITLE}</h2>
            <div className="mt-2 space-y-2 text-sm text-text-secondary">
              <p>
                <Badge variant="success">{CRITERIA_NO_AI}</Badge> {CRITERIA_COSTS_INSTANT}
              </p>
              <p>
                <Badge variant="warning">{CRITERIA_NEEDS_AI}</Badge> {CRITERIA_COSTS_AI}
              </p>
              <p>{CRITERIA_COSTS_LIGHTROOM}</p>
            </div>
          </Card>
        </div>
      </div>

      {historyOpen ? (
        <HistoryPanel
          kind={historyOpen.kind}
          subject={historyOpen.subject}
          name={nameOf(overview, historyOpen.kind, historyOpen.subject)}
          highlight={historyOpen.highlight}
          onGoBack={historyOpen.readOnly ? null : goBack}
          onClose={closeHistory}
        />
      ) : null}
    </div>
  )
}

/**
 * Criteria: culling profiles, the Forecast and perspectives on one page, all saved the same way.
 * `embedded` leaves out the page's title, for setup's criteria step.
 */
export function CriteriaPage({ embedded = false }: { embedded?: boolean }) {
  return (
    <ErrorBoundary fallback={({ error, reset }) => <ErrorState error={error} reset={() => { criteriaChanged(); reset() }} />}>
      <Suspense fallback={<p className="text-sm text-text-secondary p-6">{CRITERIA_TITLE}…</p>}>
        <CriteriaPageInner embedded={embedded} />
      </Suspense>
    </ErrorBoundary>
  )
}
