import { useState } from 'react'
import { CullingProfilesAPI } from '../../services/api'
import { keys, useQuery } from '../../data'
import { Button } from '../ui/Button'
import {
  CULL_EYE_STATE_HELP,
  CULL_EYE_STATE_OFF,
  CULL_EYE_STATE_ON,
  CULL_EYE_STATE_THRESHOLD_HELP,
  CULL_EYE_STATE_THRESHOLD_LABEL,
  CULL_EYE_STATE_TITLE,
  CULLING_MODELS_SAVE,
  CULLING_MODELS_CANCEL,
  CULLING_MODELS_NOT_SAVED,
} from '../../constants/strings'

type LocalSignalBlock = { id: string; enabled: boolean; threshold?: number }

const EYE_STATE_ID = 'eye state'
const EYE_STATE_DEFAULT = 0.5

const validThreshold = (text: string) => {
  const n = Number(text)
  return text.trim() !== '' && Number.isFinite(n) && n > 0 && n <= 1
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="relative inline-flex h-5 w-9 flex-none cursor-pointer">
      <input
        type="checkbox"
        className="peer sr-only"
        aria-label={label}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="absolute inset-0 rounded-full bg-border-strong transition peer-checked:bg-accent peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-accent" />
      <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition peer-checked:translate-x-4" />
    </label>
  )
}

/**
 * The Cull module's eye-state block: the third local vision signal (ADR-0024). On/off and the
 * open threshold, from the pipeline setting's "Local signals" section; a change is a new pipeline
 * setting version and a re-decide, so turning it on changes the next run's behaviour.
 */
export function EyeStateBlock() {
  const pipeline = useQuery(keys.cullingProfiles.pipeline(), () => CullingProfilesAPI.getPipeline())
  const [threshold, setThreshold] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const block: LocalSignalBlock =
    pipeline.config.local_signals?.find((b) => b.id === EYE_STATE_ID) ??
    { id: EYE_STATE_ID, enabled: false, threshold: EYE_STATE_DEFAULT }

  const shownThreshold = threshold ?? String(block.threshold ?? EYE_STATE_DEFAULT)
  const thresholdChanged = Number(shownThreshold) !== (block.threshold ?? EYE_STATE_DEFAULT)
  const thresholdValid = validThreshold(shownThreshold)

  const save = async (body: { enabled?: boolean; threshold?: number }) => {
    setError(null)
    try {
      await CullingProfilesAPI.saveLocalSignal({ id: EYE_STATE_ID, ...body })
      setThreshold(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed')
    }
  }

  const toggle = (enabled: boolean) => void save({ enabled })

  const saveThreshold = () => {
    if (!thresholdChanged || !thresholdValid) return
    void save({ threshold: Number(shownThreshold) })
  }

  return (
    <div className="rounded-card border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-text">{CULL_EYE_STATE_TITLE}</h2>
          <p className="mt-1 text-sm text-text-secondary">{CULL_EYE_STATE_HELP}</p>
        </div>
        <Toggle label={CULL_EYE_STATE_TITLE} checked={block.enabled} onChange={toggle} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
        <span className={`font-medium ${block.enabled ? 'text-text' : 'text-text-tertiary'}`}>
          {block.enabled ? CULL_EYE_STATE_ON : CULL_EYE_STATE_OFF}
        </span>
      </div>

      {block.enabled ? (
        <div className="mt-3 rounded-base border border-border bg-bg px-3 py-2">
          <label className="block">
            <span className="text-xs font-medium text-text-secondary">{CULL_EYE_STATE_THRESHOLD_LABEL}</span>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <input
                aria-label={CULL_EYE_STATE_THRESHOLD_LABEL}
                className="w-20 border border-border rounded-base px-2 py-1 bg-bg"
                value={shownThreshold}
                onChange={(e) => setThreshold(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveThreshold()
                }}
              />
              {thresholdChanged ? (
                <>
                  <Button type="button" size="sm" variant="primary" disabled={!thresholdValid} onClick={saveThreshold}>
                    {CULLING_MODELS_SAVE}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setThreshold(null)}>
                    {CULLING_MODELS_CANCEL}
                  </Button>
                </>
              ) : null}
              {!thresholdValid && shownThreshold.trim() !== '' ? (
                <span className="text-error">{CULL_EYE_STATE_THRESHOLD_HELP}</span>
              ) : thresholdChanged && thresholdValid ? (
                <span className="text-warning">{CULLING_MODELS_NOT_SAVED}</span>
              ) : null}
            </div>
          </label>
          <p className="mt-1 text-xs text-text-tertiary">{CULL_EYE_STATE_THRESHOLD_HELP}</p>
        </div>
      ) : null}

      {error ? <p className="mt-2 text-sm text-error" role="alert">{error}</p> : null}
    </div>
  )
}
