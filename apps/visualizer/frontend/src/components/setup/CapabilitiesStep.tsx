import { useState } from 'react'
import { Button } from '../ui/Button'
import type { DecideModelOffer, OnboardingCapabilities } from '../../services/api'
import { chosenCapabilityTitles, useModelAnswer } from './capabilities'
import {
  SETUP_CAPABILITIES,
  SETUP_CAPABILITIES_LEAD,
  SETUP_CONTINUE,
  SETUP_CULL_NEEDS_MODEL,
  SETUP_CULL_NEEDS_OWN,
  SETUP_EXAMPLE,
  SETUP_EXAMPLE_FROM_YOUR_MODEL,
  SETUP_NEEDS,
  SETUP_TURN_ON_SCORING,
} from '../../constants/strings'

/** Choose what Fixer does: each capability with what it needs and an example, a real answer once a model gave one. */
export function CapabilitiesStep({
  initial,
  decideModel,
  saving,
  onContinue,
}: {
  initial: OnboardingCapabilities
  decideModel: DecideModelOffer
  saving: boolean
  onContinue: (caps: OnboardingCapabilities) => void
}) {
  const [caps, setCaps] = useState(initial)
  const answer = useModelAnswer()
  const chosen = chosenCapabilityTitles(caps)

  return (
    <>
      <p className="text-sm text-text-secondary">{SETUP_CAPABILITIES_LEAD}</p>
      <div className="divide-y divide-border rounded-card border border-border">
        {SETUP_CAPABILITIES.map((c) => {
          const blocked = c.requires !== undefined && !caps[c.requires]
          const realAnswer = c.id === 'describe' ? answer : null
          return (
            <label key={c.id} className={`flex gap-3 p-4 ${blocked ? 'opacity-50' : 'cursor-pointer'}`}>
              <input
                type="checkbox"
                className="mt-1"
                aria-label={c.title}
                checked={caps[c.id] && !blocked}
                disabled={blocked}
                onChange={(e) => setCaps({ ...caps, [c.id]: e.target.checked })}
              />
              <div className="min-w-0 space-y-1.5">
                <div className="text-sm font-semibold text-text">{c.title}</div>
                <p className="text-sm text-text-secondary">{c.body}</p>
                <div
                  className="rounded-base border border-border bg-surface px-3 py-2 text-xs text-text-secondary"
                  data-testid={`setup-example-${c.id}`}
                >
                  <span className="font-semibold uppercase tracking-wide text-text-tertiary">
                    {realAnswer ? SETUP_EXAMPLE_FROM_YOUR_MODEL : SETUP_EXAMPLE}
                  </span>{' '}
                  · {realAnswer ?? c.example}
                </div>
                <p className="text-xs text-text-tertiary">
                  {SETUP_NEEDS}{' '}
                  {c.id === 'cull' ? (decideModel.offered ? SETUP_CULL_NEEDS_MODEL(decideModel) : SETUP_CULL_NEEDS_OWN) : c.needs}
                  {blocked ? ` ${SETUP_TURN_ON_SCORING}` : ''}
                </p>
              </div>
            </label>
          )
        })}
      </div>
      <Button variant="primary" disabled={chosen.length === 0 || saving} onClick={() => onContinue(caps)}>
        {SETUP_CONTINUE}
      </Button>
    </>
  )
}
