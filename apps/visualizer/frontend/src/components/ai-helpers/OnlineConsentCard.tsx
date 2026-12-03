import { useState } from 'react'
import { keys, useQuery } from '../../data'
import { AiHelpersAPI } from '../../services/api'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import {
  AI_HELPERS_AGREE,
  AI_HELPERS_CONSENT_GIVEN,
  AI_HELPERS_CONSENT_NOT_GIVEN,
  AI_HELPERS_IN_USE,
  AI_HELPERS_ONLINE,
  AI_HELPERS_ONLINE_LEAD,
  AI_HELPERS_ONLINE_NONE,
  AI_HELPERS_WITHDRAW,
} from '../../constants/strings'

const day = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Each online provider, whether photos may be sent to it, and a way to agree or withdraw. */
export function OnlineConsentCard() {
  const status = useQuery(keys.providers.aiHelpers(), () => AiHelpersAPI.status())
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const setConsent = (providerId: string, given: boolean) => {
    setBusyId(providerId)
    setError(null)
    AiHelpersAPI.setConsent(providerId, given)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusyId(null))
  }

  return (
    <Card>
      <h2 className="text-card-title text-text">{AI_HELPERS_ONLINE}</h2>
      <p className="mb-3 text-sm text-text-secondary">{AI_HELPERS_ONLINE_LEAD}</p>
      {status.online_providers.length === 0 ? (
        <p className="text-sm text-text-secondary">{AI_HELPERS_ONLINE_NONE}</p>
      ) : (
        <ul className="divide-y divide-border">
          {status.online_providers.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="text-sm">
                <span className="font-medium text-text">{p.name}</span>
                {p.describes && <span className="text-text-tertiary"> · {AI_HELPERS_IN_USE}</span>}
                <div className="text-text-secondary">
                  {p.photo_consent_at ? AI_HELPERS_CONSENT_GIVEN(day(p.photo_consent_at)) : AI_HELPERS_CONSENT_NOT_GIVEN}
                </div>
              </div>
              <Button
                size="sm"
                variant={p.photo_consent_at ? 'ghost' : 'primary'}
                disabled={busyId === p.id}
                onClick={() => setConsent(p.id, !p.photo_consent_at)}
              >
                {p.photo_consent_at ? AI_HELPERS_WITHDRAW : AI_HELPERS_AGREE}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-2 text-sm text-error">{error}</p>}
    </Card>
  )
}
