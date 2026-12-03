import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ReviewAndStartAPI } from '../services/api'
import { REVIEW_AND_START_ROUTE } from '../constants/strings'

/** Opens Review and start on photos already checked; nothing runs until the photographer starts it. */
export function useApplyToChecked(): {
  apply: (choice: { run_id: string | null; redecide_only: boolean; perspective_slug?: string | null }) => Promise<void>
  busy: boolean
  error: string | null
} {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const apply = async (choice: { run_id: string | null; redecide_only: boolean; perspective_slug?: string | null }) => {
    setBusy(true)
    setError(null)
    try {
      await ReviewAndStartAPI.draftForCriteria(choice)
      navigate(REVIEW_AND_START_ROUTE)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }
  return { apply, busy, error }
}
