import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../ui/Button'
import type { StartingScope } from '../../services/api'
import {
  REVIEW_AND_START_ROUTE,
  SETUP_CONTINUE,
  SETUP_SCOPE_EMPTY,
  SETUP_SCOPE_LEAD,
  SETUP_SCOPE_LEAD_REOPENED,
  SETUP_SCOPE_OTHER,
  SETUP_SCOPE_PHOTOS,
} from '../../constants/strings'

/** Choose a small set of photos to start with; Fixer prepares them first. */
export function ScopeStep({
  scopes,
  initial,
  reopened,
  saving,
  onContinue,
}: {
  scopes: StartingScope[]
  initial: string | null
  reopened: boolean
  saving: boolean
  onContinue: (scopeId: string) => void
}) {
  const [picked, setChoice] = useState<string | null>(null)
  const firstWithPhotos = scopes.find((s) => s.photos > 0)?.id ?? null
  const choice = picked ?? (initial && scopes.some((s) => s.id === initial) ? initial : firstWithPhotos)
  const chosen = scopes.find((s) => s.id === choice) ?? null

  return (
    <>
      <p className="text-sm text-text-secondary">{reopened ? SETUP_SCOPE_LEAD_REOPENED : SETUP_SCOPE_LEAD}</p>
      <div className="divide-y divide-border rounded-card border border-border" role="radiogroup">
        {scopes.map((s) => (
          <label key={s.id} className={`flex items-center gap-3 p-3.5 ${s.photos === 0 ? 'opacity-50' : 'cursor-pointer'}`}>
            <input
              type="radio"
              name="setup-scope"
              aria-label={s.label}
              checked={choice === s.id}
              disabled={s.photos === 0}
              onChange={() => setChoice(s.id)}
            />
            <div className="flex-1">
              <div className="text-sm font-medium text-text">{s.label}</div>
              <div className="text-xs text-text-tertiary">{s.photos === 0 ? SETUP_SCOPE_EMPTY : s.detail}</div>
            </div>
            <span className="text-sm tabular-nums text-text-secondary">{SETUP_SCOPE_PHOTOS(s.photos)}</span>
          </label>
        ))}
        <Link to={REVIEW_AND_START_ROUTE} className="block p-3.5 text-sm font-medium text-accent hover:underline">
          {SETUP_SCOPE_OTHER}
        </Link>
      </div>
      <Button variant="primary" disabled={!chosen || chosen.photos === 0 || saving} onClick={() => chosen && onContinue(chosen.id)}>
        {SETUP_CONTINUE}
      </Button>
    </>
  )
}
