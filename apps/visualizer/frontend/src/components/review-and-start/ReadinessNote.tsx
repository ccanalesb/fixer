import { useState } from 'react'
import { Button } from '../ui/Button'
import { ProvidersAPI, type PlanReadiness } from '../../services/api'
import {
  RS_CHECKING,
  RS_FIX_IN_AI_HELPERS,
  RS_FIX_IN_CRITERIA,
  RS_READY,
  RS_TURN_BACK_ON,
} from '../../constants/strings'

interface ReadinessNoteProps {
  readiness: PlanReadiness
  checking: boolean
  /** Leave for AI helpers or Criteria, keeping the request. */
  onOpen: (where: 'ai_helpers' | 'criteria') => void
  /** Ask the plan again after a repair made here. */
  onRepaired: () => void
}

/** Whether one capability can run, and the repair: here when it can be, else where it is made. */
export function ReadinessNote({ readiness, checking, onOpen, onRepaired }: ReadinessNoteProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (readiness.ready) {
    if (readiness.message && !checking) {
      return <p className="text-sm text-text-secondary" data-testid="readiness-waits">{readiness.message}</p>
    }
    return <span className="text-sm text-success">{checking ? RS_CHECKING : RS_READY}</span>
  }

  const turnBackOn = async () => {
    if (!readiness.provider_id) return
    setBusy(true)
    setError(null)
    try {
      await ProvidersAPI.update(readiness.provider_id, { enabled: true })
      onRepaired()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div role="alert" className="space-y-2 rounded-base border border-error/25 bg-error/[0.06] px-3 py-2 text-sm text-text">
      <p>{readiness.message}</p>
      <div className="flex flex-wrap gap-2">
        {readiness.repair === 'turn_provider_on' ? (
          <Button size="sm" variant="primary" type="button" disabled={busy} onClick={() => void turnBackOn()}>
            {RS_TURN_BACK_ON}
          </Button>
        ) : null}
        {readiness.repair === 'criteria' ? (
          <Button size="sm" type="button" onClick={() => onOpen('criteria')}>
            {RS_FIX_IN_CRITERIA}
          </Button>
        ) : (
          <Button size="sm" type="button" onClick={() => onOpen('ai_helpers')}>
            {RS_FIX_IN_AI_HELPERS}
          </Button>
        )}
      </div>
      {error ? <p className="text-error">{error}</p> : null}
    </div>
  )
}
