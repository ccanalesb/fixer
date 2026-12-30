import { Suspense, useState } from 'react'
import { Button } from '../ui/Button'
import { Select } from '../ui/Select'
import { ErrorBoundary } from '../../data'
import type { CatalogSelection } from '../images/CatalogTab'
import {
  CullAPI,
  JobsAPI,
  CULL_LOCAL_SIGNALS_JOB_TYPE,
  type CullQualityPreferences,
  type CullQualityPreferencesPatch,
  type CullQualitySummary,
} from '../../services/api'
import { keys, useQuery } from '../../data'
import { Segmented } from './Segmented'
import {
  CULL_BUCKET_BLURRED,
  CULL_BUCKET_CLOSED_EYES,
  CULL_BUCKET_DUPLICATES,
  CULL_BUCKET_HIGHLIGHTS,
  CULL_BUCKET_MAYBE,
  CULL_BUCKET_SELECTED,
  CULL_BUCKET_UNRATED,
  CULL_CATEGORY_LABEL,
  CULL_CATEGORY_OPTIONS,
  CULL_MODE_ASSISTED,
  CULL_MODE_ASSISTED_HINT,
  CULL_MODE_AUTO,
  CULL_MODE_LABEL,
  CULL_MODE_MANUAL,
  CULL_MODE_MANUAL_HINT,
  CULL_QUALITY_CUTS,
  CULL_QUALITY_DUPLICATES,
  CULL_QUALITY_LAST_RUN,
  CULL_QUALITY_LAST_RUN_SELECTED,
  CULL_QUALITY_NO_RUN,
  CULL_QUALITY_PANEL,
  CULL_QUALITY_RUN_ACTION,
  CULL_QUALITY_RUN_ALL,
  CULL_QUALITY_RUN_ASSISTED,
  CULL_QUALITY_RUN_ASSISTED_ALL,
  CULL_QUALITY_RUN_MANUAL,
  CULL_QUALITY_RUN_QUEUED,
  CULL_QUALITY_RUN_SELECT_FIRST,
  CULL_SETTINGS_PANEL,
  CULL_SETTINGS_SAVE_ERROR,
  CULL_TARGET_HINT,
  CULL_TARGET_LABEL,
  CULL_THRESHOLD_LABEL,
  CULL_THRESHOLD_OPTIONS,
} from '../../constants/strings'

const BUCKET_ROWS = [
  ['selected', CULL_BUCKET_SELECTED],
  ['highlights', CULL_BUCKET_HIGHLIGHTS],
  ['maybe', CULL_BUCKET_MAYBE],
  ['duplicates', CULL_BUCKET_DUPLICATES],
  ['blurred', CULL_BUCKET_BLURRED],
  ['closed_eyes', CULL_BUCKET_CLOSED_EYES],
  ['unrated', CULL_BUCKET_UNRATED],
] as const

/**
 * The Cull module's right-side panel: the cull settings (mode, shoot category, target share and
 * strictness), the latest quality run (thresholds and how many photos went to each bucket) and the
 * run button for the photos selected in the grid — checked one by one or the whole matching view.
 */
export function QualityPanel({ selection }: { selection: CatalogSelection }) {
  return (
    <ErrorBoundary fallback={() => null}>
      <Suspense fallback={<aside className="w-full shrink-0 lg:order-2 lg:w-72" />}>
        <QualityPanelBody selection={selection} />
      </Suspense>
    </ErrorBoundary>
  )
}

function QualityPanelBody({ selection }: { selection: CatalogSelection }) {
  const summary = useQuery(keys.cull.qualitySummary(), () => CullAPI.qualitySummary())
  const [prefs, setPrefs] = useState<CullQualityPreferences>(summary.prefs)
  const [saveFailed, setSaveFailed] = useState(false)
  const [runState, setRunState] = useState<'idle' | 'queued' | 'error'>('idle')

  const updatePrefs = (patch: CullQualityPreferencesPatch) => {
    const previous = prefs
    setPrefs({ ...prefs, ...patch })
    setSaveFailed(false)
    void CullAPI.saveQualityPreferences(patch).catch(() => {
      setPrefs(previous)
      setSaveFailed(true)
    })
  }

  const run = async () => {
    try {
      // A whole-view selection names the view's query; the backend resolves it to the same photos
      // the grid lists, so the run covers every page without shipping thousands of keys.
      await JobsAPI.create(
        CULL_LOCAL_SIGNALS_JOB_TYPE,
        selection.allMatching
          ? { catalog_query: selection.catalogQuery }
          : { image_keys: [...selection.keys] },
      )
      setRunState('queued')
    } catch {
      setRunState('error')
    }
  }

  const isManual = prefs.cull_type === 'manual'
  const isAuto = prefs.cull_type === 'auto'
  const count = selection.allMatching ? selection.total : selection.keys.length
  const runLabel = isManual
    ? CULL_QUALITY_RUN_MANUAL
    : count === 0
      ? CULL_QUALITY_RUN_SELECT_FIRST
      : selection.allMatching
        ? prefs.cull_type === 'assisted'
          ? CULL_QUALITY_RUN_ASSISTED_ALL(count)
          : CULL_QUALITY_RUN_ALL(count)
        : prefs.cull_type === 'assisted'
          ? CULL_QUALITY_RUN_ASSISTED(count)
          : CULL_QUALITY_RUN_ACTION(count)
  const last = summary.last_run
  const counts = summary.counts
  return (
    <aside className="w-full shrink-0 space-y-3 lg:order-2 lg:w-72">
      <div className="rounded-card border border-border bg-surface p-3.5">
        <h3 className="text-[13px] font-semibold text-text">{CULL_SETTINGS_PANEL}</h3>

        <p className="mt-2 text-xs text-text-secondary">{CULL_MODE_LABEL}</p>
        <div className="mt-1">
          <Segmented
            label={CULL_MODE_LABEL}
            value={prefs.cull_type}
            onChange={(cull_type) => updatePrefs({ cull_type })}
            options={[
              { id: 'auto', label: CULL_MODE_AUTO },
              { id: 'assisted', label: CULL_MODE_ASSISTED },
              { id: 'manual', label: CULL_MODE_MANUAL },
            ]}
          />
        </div>

        <label htmlFor="cull-category" className="mt-3 block text-xs text-text-secondary">
          {CULL_CATEGORY_LABEL}
        </label>
        <Select
          id="cull-category"
          wrapperClassName="mt-1"
          className="h-11 sm:h-9"
          value={prefs.category}
          onChange={(e) => updatePrefs({ category: e.target.value as CullQualityPreferences['category'] })}
        >
          {CULL_CATEGORY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>

        {isAuto ? (
          <>
            <div className="mt-3 flex items-center justify-between text-xs text-text-secondary">
              <label htmlFor="cull-target">{CULL_TARGET_LABEL}</label>
              <span className="font-semibold tabular-nums text-text">{prefs.ai_threshold_c2t}%</span>
            </div>
            <input
              id="cull-target"
              type="range"
              min={1}
              max={99}
              value={prefs.ai_threshold_c2t}
              onChange={(e) => updatePrefs({ ai_threshold_c2t: Number(e.target.value) })}
              className="mt-1 w-full"
            />
            <p className="text-xs text-text-tertiary">{CULL_TARGET_HINT(prefs.ai_threshold_c2t)}</p>

            <label htmlFor="cull-threshold" className="mt-3 block text-xs text-text-secondary">
              {CULL_THRESHOLD_LABEL}
            </label>
            <Select
              id="cull-threshold"
              wrapperClassName="mt-1"
              className="h-11 sm:h-9"
              value={prefs.ai_threshold}
              onChange={(e) => updatePrefs({ ai_threshold: e.target.value as CullQualityPreferences['ai_threshold'] })}
            >
              {CULL_THRESHOLD_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </>
        ) : (
          <p className="mt-2 text-xs text-text-tertiary">
            {prefs.cull_type === 'assisted' ? CULL_MODE_ASSISTED_HINT : CULL_MODE_MANUAL_HINT}
          </p>
        )}

        {saveFailed ? (
          <p className="mt-2 text-xs text-error" role="alert">
            {CULL_SETTINGS_SAVE_ERROR}
          </p>
        ) : null}
      </div>

      <div className="rounded-card border border-border bg-surface p-3.5">
        <h3 className="text-[13px] font-semibold text-text">{CULL_QUALITY_PANEL}</h3>
        {last ? (
          <>
            <p className="mt-1.5 text-xs text-text-secondary">
              {last.cull_type === 'auto'
                ? CULL_QUALITY_LAST_RUN_SELECTED(last.selected_count, last.total)
                : CULL_QUALITY_LAST_RUN(last.total)}
            </p>
            {last.blur_cut !== null && last.soft_cut !== null ? (
              <p className="mt-0.5 text-xs text-text-tertiary">{CULL_QUALITY_CUTS(last.blur_cut, last.soft_cut)}</p>
            ) : null}
            <p className="mt-0.5 text-xs text-text-tertiary">{CULL_QUALITY_DUPLICATES(last.duplicate_groups)}</p>
          </>
        ) : (
          <p className="mt-1.5 text-xs text-text-tertiary">{CULL_QUALITY_NO_RUN}</p>
        )}
        <div className="mt-2 divide-y divide-border">
          {BUCKET_ROWS.map(([bucket, label]) => (
            <div key={bucket} className="flex items-center justify-between py-1.5 text-[13px]">
              <span className="text-text-secondary">{label}</span>
              <span className="font-semibold tabular-nums text-text">
                {counts[bucket as keyof CullQualitySummary['counts']].toLocaleString('en-US')}
              </span>
            </div>
          ))}
        </div>
      </div>

      <Button
        type="button"
        variant="primary"
        fullWidth
        disabled={isManual || count === 0}
        onClick={() => void run()}
      >
        {runLabel}
      </Button>

      {runState === 'queued' ? (
        <p className="text-xs text-success" role="status">
          {CULL_QUALITY_RUN_QUEUED}
        </p>
      ) : runState === 'error' ? (
        <p className="text-xs text-error" role="alert">
          Could not start the run.
        </p>
      ) : null}
    </aside>
  )
}
