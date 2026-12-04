import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { onboardingChanged } from '../../data'
import { OnboardingAPI } from '../../services/api'
import { SETUP_REOPEN } from '../../constants/strings'

/** Reopen setup on Home with the current choices, leaving out the archive. */
export function ReopenSetupButton({ at }: { at: 'capabilities' | 'ai' }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reopen = async () => {
    setBusy(true)
    setError(null)
    try {
      await OnboardingAPI.reopen(at)
      onboardingChanged()
      navigate('/')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        className="text-sm font-medium text-accent hover:underline disabled:opacity-50"
        disabled={busy}
        onClick={() => void reopen()}
      >
        {SETUP_REOPEN}
      </button>
      {error ? <span className="text-xs text-error">{error}</span> : null}
    </div>
  )
}
