import { useState } from 'react'
import { Link } from 'react-router-dom'
import { cullingModelsChanged, cullingProfilesChanged, keys, useQuery } from '../../data'
import { CullingModelsAPI, type CullingModelsUsable, type CullingStageKind } from '../../services/api'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { StageFixLink } from '../cull/CullingStageDialog'
import { cullingProfileNote, isUnusable, scoreForecastWarning, STAGE_NAME } from '../cull/stageUsability'
import { turnStageOff } from '../cull/pipelineStageSwitch'
import {
  AI_HELPERS_CHECK_AGAIN,
  AI_HELPERS_MODEL,
  AI_HELPERS_SET_ASIDE,
  AI_HELPERS_SET_ASIDE_LEAD,
  AI_HELPERS_STAGE_OFF,
  AI_HELPERS_STAGE_READY,
  CULLING_OPEN_SETTINGS,
  CULLING_TURN_OFF,
  PROCESSING_SETTINGS_STAGE_ROUTE,
  STAGE_ENDPOINT_THIS_APP,
} from '../../constants/strings'

const STAGES: readonly CullingStageKind[] = ['culling_profile', 'score_forecast']

const LINK_BUTTON =
  'inline-flex items-center rounded-base border border-border bg-surface px-3 py-1.5 text-sm font-medium text-text hover:bg-surface-hover'

function problemText(stage: CullingStageKind, usable: CullingModelsUsable): string {
  const s = usable[stage]
  if (stage === 'score_forecast') return scoreForecastWarning(s)
  const { text, sub } = cullingProfileNote(s)
  return `${text} ${sub}`
}

function StageRow({
  stage,
  usable,
  busy,
  onTurnOff,
}: {
  stage: CullingStageKind
  usable: CullingModelsUsable
  busy: boolean
  onTurnOff: (stage: CullingStageKind) => void
}) {
  const s = usable[stage]
  const where = s.endpoint === 'this_app' ? STAGE_ENDPOINT_THIS_APP : (s.provider_name ?? s.endpoint)
  return (
    <li className="py-3" data-testid={`set-aside-${stage}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-text">{STAGE_NAME[stage]}</span>
        <span className="text-xs text-text-tertiary">
          {!s.on ? AI_HELPERS_STAGE_OFF : isUnusable(s) ? null : AI_HELPERS_STAGE_READY}
        </span>
      </div>
      {s.on && s.model && (
        <p className="text-sm text-text-secondary">
          {AI_HELPERS_MODEL}: {s.model} · {where}
        </p>
      )}
      {!s.on && (
        <div className="mt-2">
          <Link to={PROCESSING_SETTINGS_STAGE_ROUTE(stage)} className={LINK_BUTTON}>
            {CULLING_OPEN_SETTINGS}
          </Link>
        </div>
      )}
      {isUnusable(s) && (
        <div role="alert" className="mt-2 rounded-base border border-warning/30 bg-warning/5 px-3 py-2 text-sm">
          <p className="text-text">{problemText(stage, usable)}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <StageFixLink stage={stage} usable={usable} />
            {s.problem !== 'converting' && (
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => onTurnOff(stage)}>
                {CULLING_TURN_OFF[stage]}
              </Button>
            )}
          </div>
        </div>
      )}
    </li>
  )
}

/** Set aside frames: each culling stage, its model, and what keeps it from running. */
export function SetAsideHelperCard() {
  const usable = useQuery(keys.cullingModelsUsable(), () => CullingModelsAPI.usable())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const turnOff = (stage: CullingStageKind) => {
    setBusy(true)
    setError(null)
    turnStageOff(stage)
      .then(() => cullingProfilesChanged())
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false))
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-card-title text-text">{AI_HELPERS_SET_ASIDE}</h2>
          <p className="text-sm text-text-secondary">{AI_HELPERS_SET_ASIDE_LEAD}</p>
        </div>
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => cullingModelsChanged()}>
          {AI_HELPERS_CHECK_AGAIN}
        </Button>
      </div>
      <ul className="divide-y divide-border">
        {STAGES.map((stage) => (
          <StageRow key={stage} stage={stage} usable={usable} busy={busy} onTurnOff={turnOff} />
        ))}
      </ul>
      {error && <p className="mt-2 text-sm text-error">{error}</p>}
    </Card>
  )
}
