import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { InlineNotice } from '../components/ui/InlineNotice'
import { ProviderModelSelect } from '../components/ui/ProviderModelSelect'
import { WorkerSlider } from '../components/ui/WorkerSlider'
import { ReadinessNote } from '../components/review-and-start/ReadinessNote'
import { useReviewAndStart } from '../hooks/useReviewAndStart'
import {
  PerspectivesAPI,
  ReviewAndStartAPI,
  type PhotoFolder,
  type PlanReadiness,
  type RunStage,
  type WorkPlan,
  type WorkRequest,
  type WorkScope,
} from '../services/api'
import {
  ADVANCED_DATE_12MONTHS,
  ADVANCED_DATE_18MONTHS,
  ADVANCED_DATE_1MONTH,
  ADVANCED_DATE_24MONTHS,
  ADVANCED_DATE_2MONTHS,
  ADVANCED_DATE_3MONTHS,
  ADVANCED_DATE_6MONTHS,
  ADVANCED_DATE_9MONTHS,
  ADVANCED_DATE_YEAR_2023,
  ADVANCED_DATE_YEAR_2024,
  ADVANCED_DATE_YEAR_2025,
  ADVANCED_DATE_YEAR_2026,
  formatEstimate,
  RS_REDECIDE_COUNTS,
  RS_REDECIDE_ONLY,
  RS_REDECIDE_TAKES,
  REVIEW_AND_START_AI_HELPERS_ROUTE,
  REVIEW_AND_START_CULLING_CRITERIA_ROUTE,
  REVIEW_AND_START_DISCARD,
  REVIEW_AND_START_LEAD,
  REVIEW_AND_START_LEAD_DRAFT,
  REVIEW_AND_START_LEAD_LAST,
  REVIEW_AND_START_LEAD_SAME,
  REVIEW_AND_START_LOADING,
  REVIEW_AND_START_PERSPECTIVES_ROUTE,
  REVIEW_AND_START_TITLE,
  RS_ADVANCED,
  RS_BACKFILL,
  RS_BACKFILL_HINT,
  RS_BLOCKED,
  RS_CAP_CULL,
  RS_CAP_DESCRIBE,
  RS_CAP_SCORE,
  RS_CRITERIA,
  RS_CULL_COUNTS,
  RS_CULL_CRITERIA,
  RS_CULL_FROM_CRITERIA,
  RS_CULL_OFF,
  RS_PROFILE_ACTIVE,
  RS_PROFILES_FOR_RUN,
  RS_PROFILES_FOR_RUN_NOTE,
  CRITERIA_COMBINE_ALL,
  CRITERIA_COMBINE_ANY,
  RS_DATES_LABEL,
  RS_DESCRIBE_COUNTS,
  RS_ESTIMATE_CULL_NOTE,
  RS_ESTIMATE_MEASURED,
  RS_ESTIMATE_TYPICAL,
  RS_FIXER_WILL,
  RS_FOLDER_CHOOSE,
  RS_FOLDER_LABEL,
  RS_FOLLOW_RUN,
  RS_LIGHTROOM_NOTE,
  RS_MIN_RATING,
  RS_MIN_RATING_ANY,
  RS_MODEL,
  RS_MODEL_CHANGE,
  RS_MODEL_FOR_THIS_RUN,
  RS_MODEL_NAME,
  RS_MODEL_SHARED_NOTE,
  RS_MODEL_USE_DEFAULT,
  RS_NOTHING_TO_DO,
  RS_PERSPECTIVES_ALL,
  RS_PERSPECTIVES_CHANGE,
  RS_PHOTO_COUNT,
  RS_PHOTO_COUNT_PENDING,
  RS_PHOTOS,
  RS_REDO_CULL,
  RS_REDO_DESCRIBE,
  RS_REDO_SCORE,
  RS_SCOPE_ALL,
  RS_SCOPE_DATES,
  RS_SCOPE_FOLDER,
  RS_SCOPE_SELECTION,
  RS_SCORE_COUNTS,
  RS_SEPARATE,
  RS_SEPARATE_CULL,
  RS_SEPARATE_DESCRIBE,
  RS_SEPARATE_SCORE,
  RS_START,
  RS_STARTED,
  RS_STARTING,
  RS_TAKES_ABOUT,
  runResultsRoute,
} from '../constants/strings'

const DATE_OPTIONS: { value: string; label: string }[] = [
  { value: '1months', label: ADVANCED_DATE_1MONTH },
  { value: '2months', label: ADVANCED_DATE_2MONTHS },
  { value: '3months', label: ADVANCED_DATE_3MONTHS },
  { value: '6months', label: ADVANCED_DATE_6MONTHS },
  { value: '9months', label: ADVANCED_DATE_9MONTHS },
  { value: '12months', label: ADVANCED_DATE_12MONTHS },
  { value: '18months', label: ADVANCED_DATE_18MONTHS },
  { value: '24months', label: ADVANCED_DATE_24MONTHS },
  { value: '2026', label: ADVANCED_DATE_YEAR_2026 },
  { value: '2025', label: ADVANCED_DATE_YEAR_2025 },
  { value: '2024', label: ADVANCED_DATE_YEAR_2024 },
  { value: '2023', label: ADVANCED_DATE_YEAR_2023 },
]

const SELECT_CLASS =
  'rounded-base border border-border bg-bg px-3 py-1.5 text-sm text-text focus:outline-none focus:ring-2 focus:ring-accent'
const CHECKBOX_CLASS = 'h-4 w-4 rounded border-border text-accent focus:ring-accent focus:ring-offset-0'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-2 px-4 py-3 sm:grid-cols-[10rem_1fr]">
      <dt className="text-sm font-medium text-text-secondary">{label}</dt>
      <dd className="min-w-0 space-y-2 text-sm text-text">{children}</dd>
    </div>
  )
}

/** Which culling profiles this run uses, and how several combine; Criteria's stay as they are. */
function ProfilesForRun({ cull, set }: { cull: WorkPlan['cull']; set: (f: (r: WorkRequest) => WorkRequest) => void }) {
  const chosen = cull.profiles.map((p) => p.slug)
  const active = cull.choosable.filter((p) => p.active).map((p) => p.slug)
  const choose = (slug: string, on: boolean) => {
    const next = cull.choosable.map((p) => p.slug).filter((s) => (s === slug ? on : chosen.includes(s)))
    if (next.length === 0) return
    const asCriteria = next.length === active.length && next.every((s) => active.includes(s))
    set((r) => ({ ...r, culling_profiles: asCriteria ? null : next }))
  }
  return (
    <fieldset className="space-y-1" data-testid="rs-profiles-for-run">
      <legend className="text-text-secondary">{RS_PROFILES_FOR_RUN}</legend>
      {cull.choosable.map((p) => (
        <Check
          key={p.slug}
          id={`rs-profile-${p.slug}`}
          label={`${p.name} v${p.version}${p.active ? ` · ${RS_PROFILE_ACTIVE}` : ''}`}
          checked={chosen.includes(p.slug)}
          disabled={chosen.length === 1 && chosen.includes(p.slug)}
          onChange={(v) => choose(p.slug, v)}
        />
      ))}
      {chosen.length > 1
        ? (
            [
              ['any', CRITERIA_COMBINE_ANY],
              ['all', CRITERIA_COMBINE_ALL],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="rs-profiles-combine"
                checked={cull.combine === value}
                onChange={() => set((r) => ({ ...r, profiles_combine: value }))}
              />
              {label}
            </label>
          ))
        : null}
      <p className="text-xs text-text-tertiary">{RS_PROFILES_FOR_RUN_NOTE}</p>
    </fieldset>
  )
}

function Check({ id, label, checked, onChange, disabled }: {
  id: string
  label: string
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-sm text-text">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className={CHECKBOX_CLASS}
      />
      <span>{label}</span>
    </label>
  )
}

const scopeOf = (kind: WorkScope['kind'], prev: WorkScope, folders: PhotoFolder[]): WorkScope => ({
  kind,
  folder: kind === 'folder' ? (prev.folder ?? folders[0]?.path ?? null) : null,
  date_filter: kind === 'dates' ? (prev.date_filter ?? '1months') : null,
  image_keys: kind === 'selection' ? prev.image_keys : null,
  label: kind === 'selection' ? prev.label : null,
  last_days: kind === 'selection' ? (prev.last_days ?? null) : null,
})

export function ReviewAndStartPage() {
  const navigate = useNavigate()
  const rs = useReviewAndStart()
  const [folders, setFolders] = useState<PhotoFolder[]>([])
  const [perspectives, setPerspectives] = useState<{ slug: string; display_name: string }[]>([])
  const [changingModel, setChangingModel] = useState(false)
  const [choosingPerspectives, setChoosingPerspectives] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  // A selection made elsewhere stays offered after choosing another scope here.
  const [selection, setSelection] = useState<WorkScope | null>(null)
  const carried = rs.request?.scope.kind === 'selection' ? rs.request.scope : null
  useEffect(() => {
    if (carried) setSelection(carried)
  }, [carried])

  useEffect(() => {
    ReviewAndStartAPI.folders()
      .then((r) => setFolders(r.folders))
      .catch(() => setFolders([]))
    PerspectivesAPI.list({ active_only: true })
      .then((rows) => setPerspectives(rows.map((p) => ({ slug: p.slug, display_name: p.display_name }))))
      .catch(() => setPerspectives([]))
  }, [])

  const { request, plan } = rs
  if (rs.loadError) {
    return (
      <InlineNotice tone="error" className="mt-6">
        {rs.loadError}
      </InlineNotice>
    )
  }
  if (!request) return <p className="mt-6 text-sm text-text-secondary">{REVIEW_AND_START_LOADING}</p>

  const set = (fn: (r: WorkRequest) => WorkRequest) => rs.update(fn)
  const leaveFor = async (where: 'ai_helpers' | 'criteria', line: 'cull' | 'score' | 'describe') => {
    await rs.flushDraft()
    if (where === 'ai_helpers') navigate(REVIEW_AND_START_AI_HELPERS_ROUTE)
    else navigate(line === 'cull' ? REVIEW_AND_START_CULLING_CRITERIA_ROUTE : REVIEW_AND_START_PERSPECTIVES_ROUTE)
  }
  const readiness = (r: PlanReadiness, line: 'cull' | 'score' | 'describe') => (
    <ReadinessNote
      readiness={r}
      checking={rs.planning}
      onOpen={(where) => void leaveFor(where, line)}
      onRepaired={rs.refreshPlan}
    />
  )

  const lead =
    rs.source === 'draft'
      ? REVIEW_AND_START_LEAD_DRAFT
      : rs.source === 'same_as_last'
        ? REVIEW_AND_START_LEAD_SAME
        : rs.source === 'last'
          ? REVIEW_AND_START_LEAD_LAST
          : REVIEW_AND_START_LEAD
  const selectionScope = carried ?? selection
  const work = plan ? workUnits(plan) : 0
  const canStart = plan !== null && plan.ready && work > 0 && !rs.planning && rs.starting === null
  const startStage = (stage: RunStage) => void rs.start(stage)

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-section text-text mb-2">{REVIEW_AND_START_TITLE}</h1>
        <p className="text-text-secondary">{lead}</p>
      </div>

      <Card padding="none">
        <dl className="divide-y divide-border">
          <Row label={RS_PHOTOS}>
            <div className="space-y-2" role="radiogroup" aria-label={RS_PHOTOS}>
              {(
                [
                  ['all', RS_SCOPE_ALL],
                  ['folder', RS_SCOPE_FOLDER],
                  ['dates', RS_SCOPE_DATES],
                  ...(selectionScope ? [['selection', RS_SCOPE_SELECTION(selectionScope.image_keys?.length ?? 0, selectionScope.label)]] : []),
                ] as [WorkScope['kind'], string][]
              ).map(([kind, label]) => (
                <label key={kind} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="scope"
                    checked={request.scope.kind === kind}
                    onChange={() => set((r) => ({ ...r, scope: scopeOf(kind, selectionScope && kind === 'selection' ? selectionScope : r.scope, folders) }))}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            {request.scope.kind === 'folder' ? (
              <label className="flex flex-col gap-1">
                <span className="text-xs text-text-secondary">{RS_FOLDER_LABEL}</span>
                <select
                  className={SELECT_CLASS}
                  value={request.scope.folder ?? ''}
                  onChange={(e) => set((r) => ({ ...r, scope: { ...r.scope, folder: e.target.value || null } }))}
                >
                  <option value="">{RS_FOLDER_CHOOSE}</option>
                  {folders.map((f) => (
                    <option key={f.path} value={f.path}>
                      {f.label} ({f.photos.toLocaleString('en-US')})
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {request.scope.kind === 'dates' ? (
              <label className="flex flex-col gap-1">
                <span className="text-xs text-text-secondary">{RS_DATES_LABEL}</span>
                <select
                  className={SELECT_CLASS}
                  value={request.scope.date_filter ?? ''}
                  onChange={(e) => set((r) => ({ ...r, scope: { ...r.scope, date_filter: e.target.value } }))}
                >
                  {DATE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <p className="font-semibold" data-testid="rs-photo-count">
              {plan ? RS_PHOTO_COUNT(plan.photos) : RS_PHOTO_COUNT_PENDING}
            </p>
          </Row>

          <Row label={RS_FIXER_WILL}>
            <Check
              id="rs-describe"
              label={RS_CAP_DESCRIBE}
              checked={request.describe}
              onChange={(v) => set((r) => ({ ...r, describe: v, ...(v ? { redecide_only: false } : {}) }))}
            />
            <Check
              id="rs-score"
              label={RS_CAP_SCORE}
              checked={request.score}
              onChange={(v) => set((r) => ({ ...r, score: v, ...(v ? { redecide_only: false } : {}) }))}
            />
          </Row>

          <Row label={RS_CAP_CULL}>
            {plan === null ? null : plan.cull.on ? (
              <div className="space-y-2" data-line="cull">
                <p className="text-text-secondary">{RS_CULL_FROM_CRITERIA}</p>
                <p>
                  <span className="text-text-secondary">{RS_CRITERIA}: </span>
                  {RS_CULL_CRITERIA(plan.cull.profiles, plan.cull.forecast, plan.cull.forecast_version)}
                </p>
                {plan.cull.choosable.length > 1 ? (
                  <ProfilesForRun cull={plan.cull} set={set} />
                ) : null}
                <p>
                  <span className="text-text-secondary">{RS_MODEL}: </span>
                  {plan.cull.model}
                </p>
                {plan.cull.redecide_only ? (
                  <p data-testid="rs-redecide-counts">{RS_REDECIDE_COUNTS(plan.cull.redecided, plan.cull.answers_needed)}</p>
                ) : (
                  <p>{RS_CULL_COUNTS(plan.cull.reused, plan.cull.new, plan.cull.left)}</p>
                )}
                <Check
                  id="rs-redecide-only"
                  label={RS_REDECIDE_ONLY}
                  checked={Boolean(request.redecide_only)}
                  onChange={(v) => set((r) => ({ ...r, redecide_only: v, ...(v ? { describe: false, score: false } : {}) }))}
                />
                {!request.redecide_only ? (
                  <Check id="rs-redo-cull" label={RS_REDO_CULL} checked={request.redo.cull} onChange={(v) => set((r) => ({ ...r, redo: { ...r.redo, cull: v } }))} />
                ) : null}
                {readiness(plan.cull.readiness, 'cull')}
              </div>
            ) : (
              <p className="text-text-secondary">{RS_CULL_OFF}</p>
            )}
          </Row>

          {request.describe && plan ? (
            <Row label={RS_CAP_DESCRIBE}>
              <div className="space-y-2" data-line="describe">
                <ModelLine
                  plan={plan}
                  request={request}
                  changing={changingModel}
                  onToggle={() => setChangingModel((v) => !v)}
                  onChange={(model) => set((r) => ({ ...r, model }))}
                />
                <p>{RS_DESCRIBE_COUNTS(plan.describe.reused, plan.describe.new)}</p>
                <Check
                  id="rs-redo-describe"
                  label={RS_REDO_DESCRIBE}
                  checked={request.redo.describe}
                  onChange={(v) => set((r) => ({ ...r, redo: { ...r.redo, describe: v } }))}
                />
                {readiness(plan.describe.readiness, 'describe')}
              </div>
            </Row>
          ) : null}

          {request.score && plan ? (
            <Row label={RS_CAP_SCORE}>
              <div className="space-y-2" data-line="score">
                <p>
                  <span className="text-text-secondary">{RS_CRITERIA}: </span>
                  {request.perspective_slugs === null
                    ? `${RS_PERSPECTIVES_ALL} (${plan.score.perspectives.map((p) => p.name).join(', ')})`
                    : plan.score.perspectives.map((p) => p.name).join(', ')}{' '}
                  <button type="button" className="font-medium text-accent hover:underline" onClick={() => setChoosingPerspectives((v) => !v)}>
                    {RS_PERSPECTIVES_CHANGE}
                  </button>
                </p>
                {choosingPerspectives ? (
                  <div className="space-y-1 rounded-base border border-border p-3">
                    {perspectives.map((p) => {
                      const chosen = request.perspective_slugs === null || request.perspective_slugs.includes(p.slug)
                      return (
                        <Check
                          key={p.slug}
                          id={`rs-perspective-${p.slug}`}
                          label={p.display_name}
                          checked={chosen}
                          onChange={(v) =>
                            set((r) => {
                              const current = r.perspective_slugs ?? perspectives.map((x) => x.slug)
                              const next = v ? [...new Set([...current, p.slug])] : current.filter((s) => s !== p.slug)
                              return { ...r, perspective_slugs: next.length === perspectives.length ? null : next }
                            })
                          }
                        />
                      )
                    })}
                  </div>
                ) : null}
                {!request.describe ? (
                  <ModelLine
                    plan={plan}
                    request={request}
                    changing={changingModel}
                    onToggle={() => setChangingModel((v) => !v)}
                    onChange={(model) => set((r) => ({ ...r, model }))}
                  />
                ) : (
                  <p className="text-text-secondary">{RS_MODEL_SHARED_NOTE}</p>
                )}
                <p>{RS_SCORE_COUNTS(plan.score.reused, plan.score.new)}</p>
                <Check
                  id="rs-redo-score"
                  label={RS_REDO_SCORE}
                  checked={request.redo.score}
                  onChange={(v) => set((r) => ({ ...r, redo: { ...r.redo, score: v } }))}
                />
                {readiness(plan.score.readiness, 'score')}
              </div>
            </Row>
          ) : null}

          <Row label={RS_TAKES_ABOUT}>
            {plan ? (
              <>
                <p className="font-semibold" data-testid="rs-estimate">
                  {work === 0 ? RS_NOTHING_TO_DO : plan.cull.redecide_only ? RS_REDECIDE_TAKES : formatEstimate(plan.estimate.seconds)}
                </p>
                {work > 0 && !plan.cull.redecide_only ? (
                  <p className="text-xs text-text-tertiary">
                    {plan.estimate.basis === 'measured' ? RS_ESTIMATE_MEASURED : RS_ESTIMATE_TYPICAL}
                    {plan.cull.on ? ` ${RS_ESTIMATE_CULL_NOTE}` : ''}
                  </p>
                ) : null}
              </>
            ) : (
              <p className="text-text-secondary">{RS_PHOTO_COUNT_PENDING}</p>
            )}
          </Row>
        </dl>
      </Card>

      <div>
        <button
          type="button"
          aria-expanded={advanced}
          onClick={() => setAdvanced((v) => !v)}
          className="text-sm font-medium text-accent hover:text-accent-hover"
        >
          {advanced ? '▾' : '▸'} {RS_ADVANCED}
        </button>
        {advanced ? (
          <Card className="mt-3 space-y-4">
            <WorkerSlider value={request.max_workers} onChange={(v) => set((r) => ({ ...r, max_workers: v }))} />
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-text">{RS_MIN_RATING}</span>
              <select
                className={SELECT_CLASS}
                value={request.min_rating === null ? '' : String(request.min_rating)}
                onChange={(e) => set((r) => ({ ...r, min_rating: e.target.value === '' ? null : Number(e.target.value) }))}
              >
                <option value="">{RS_MIN_RATING_ANY}</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}+ stars
                  </option>
                ))}
              </select>
            </label>
            <div>
              <Check
                id="rs-backfill"
                label={RS_BACKFILL}
                checked={request.backfill_visual_tags}
                disabled={request.redo.describe || request.redo.score}
                onChange={(v) => set((r) => ({ ...r, backfill_visual_tags: v }))}
              />
              <p className="ml-6 text-xs text-text-tertiary">{RS_BACKFILL_HINT}</p>
            </div>
            <div className="space-y-2 border-t border-border pt-4">
              <h3 className="text-sm font-semibold text-text">{RS_SEPARATE}</h3>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" type="button" disabled={rs.starting !== null || !plan?.cull.on} onClick={() => startStage('cull')}>
                  {rs.starting === 'cull' ? RS_STARTING : RS_SEPARATE_CULL}
                </Button>
                <Button size="sm" type="button" disabled={rs.starting !== null} onClick={() => startStage('describe')}>
                  {rs.starting === 'describe' ? RS_STARTING : RS_SEPARATE_DESCRIBE}
                </Button>
                <Button size="sm" type="button" disabled={rs.starting !== null} onClick={() => startStage('score')}>
                  {rs.starting === 'score' ? RS_STARTING : RS_SEPARATE_SCORE}
                </Button>
              </div>
            </div>
          </Card>
        ) : null}
      </div>

      <div className="space-y-3">
        <p className="text-xs text-text-tertiary">{RS_LIGHTROOM_NOTE}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" size="lg" type="button" disabled={!canStart} onClick={() => startStage('all')}>
            {rs.starting === 'all' ? RS_STARTING : RS_START}
          </Button>
          {rs.source === 'draft' ? (
            <Button variant="ghost" type="button" onClick={() => void rs.discard()}>
              {REVIEW_AND_START_DISCARD}
            </Button>
          ) : null}
        </div>
        {plan && !plan.ready ? <p className="text-sm text-text-secondary">{RS_BLOCKED}</p> : null}
        {rs.planError ? <InlineNotice tone="error">{rs.planError}</InlineNotice> : null}
        {rs.startError ? <InlineNotice tone="error">{rs.startError}</InlineNotice> : null}
        {rs.started && plan ? (
          <InlineNotice>
            {RS_STARTED(plan.photos)}{' '}
            <Link to={runResultsRoute(rs.started.id)} className="font-medium text-accent underline">
              {RS_FOLLOW_RUN}
            </Link>
          </InlineNotice>
        ) : null}
      </div>
    </div>
  )
}

/** Photos of new work, all capabilities together; zero means there is nothing to start. */
function workUnits(plan: WorkPlan): number {
  return (
    (plan.cull.on ? (plan.cull.redecide_only ? plan.cull.redecided : plan.cull.new) : 0) +
    (plan.describe.chosen ? plan.describe.new : 0) +
    (plan.score.chosen ? plan.score.new : 0)
  )
}

function ModelLine({
  plan,
  request,
  changing,
  onToggle,
  onChange,
}: {
  plan: WorkPlan
  request: WorkRequest
  changing: boolean
  onToggle: () => void
  onChange: (model: WorkRequest['model']) => void
}) {
  const m = plan.describe.model
  return (
    <div className="space-y-2">
      <p>
        <span className="text-text-secondary">{RS_MODEL}: </span>
        {RS_MODEL_NAME(m.model, m.provider_name)}
        {m.for_this_run ? <span className="text-text-tertiary"> ({RS_MODEL_FOR_THIS_RUN})</span> : null}{' '}
        <button type="button" className="font-medium text-accent hover:underline" onClick={onToggle}>
          {RS_MODEL_CHANGE}
        </button>
      </p>
      {changing ? (
        <div className="space-y-2 rounded-base border border-border p-3">
          <ProviderModelSelect
            providerId={request.model?.provider_id ?? null}
            modelId={request.model?.model ?? null}
            onChange={(providerId, modelId) => onChange(providerId ? { provider_id: providerId, model: modelId } : null)}
          />
          {request.model ? (
            <button type="button" className="text-sm font-medium text-accent hover:underline" onClick={() => onChange(null)}>
              {RS_MODEL_USE_DEFAULT}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
