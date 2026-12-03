import { useEffect, useState } from 'react'
import { CriteriaAPI, type CriteriaDraft, type CriteriaEffect } from '../services/api'

const DEBOUNCE_MS = 300

/** What `draft` would do to the photos checked last, asked again a moment after each edit; nothing is saved. */
export function useCriteriaEffect(draft: CriteriaDraft | null): { effect: CriteriaEffect | null; error: string | null } {
  const [state, setState] = useState<{ key: string; effect: CriteriaEffect | null; error: string | null }>({
    key: '',
    effect: null,
    error: null,
  })
  const key = draft ? JSON.stringify(draft) : ''
  useEffect(() => {
    if (!draft) return
    let cancelled = false
    const timer = setTimeout(() => {
      CriteriaAPI.effect(draft)
        .then((effect) => !cancelled && setState({ key, effect, error: null }))
        .catch((e: unknown) => !cancelled && setState({ key, effect: null, error: e instanceof Error ? e.message : String(e) }))
    }, DEBOUNCE_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // `key` stands for `draft`'s content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return state.key === key ? { effect: state.effect, error: state.error } : { effect: null, error: null }
}
