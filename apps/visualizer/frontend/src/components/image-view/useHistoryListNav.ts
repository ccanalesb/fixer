import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { ListNav } from './useListNav'

type PhotoState = { openPhoto?: string | null; photoPushed?: boolean }

/**
 * `useListNav` with the open photo kept in the browser history: opening a photo adds a history
 * entry, so Back closes it and stays on the page. Prev / Next replace that entry.
 */
export function useHistoryListNav(keys: string[]) {
  const location = useLocation()
  const navigate = useNavigate()
  const rawState = location.state as (PhotoState & Record<string, unknown>) | null
  const openKey = typeof rawState?.openPhoto === 'string' ? rawState.openPhoto : null
  const pushed = rawState?.photoPushed === true

  const show = useCallback(
    (key: string | null, push: boolean) =>
      navigate(
        { pathname: location.pathname, search: location.search, hash: location.hash },
        {
          replace: !push,
          state: { ...(rawState ?? {}), openPhoto: key, photoPushed: key !== null && (push || pushed) },
        },
      ),
    [navigate, location.pathname, location.search, location.hash, rawState, pushed],
  )

  const open = useCallback((key: string) => show(key, openKey === null), [show, openKey])
  const close = useCallback(() => {
    if (pushed) navigate(-1)
    else show(null, false)
  }, [pushed, navigate, show])

  const index = openKey === null ? -1 : keys.indexOf(openKey)
  const nav: ListNav | undefined =
    index >= 0 && keys.length > 1
      ? { keys, index, onIndexChange: (i) => show(keys[i] ?? openKey, false) }
      : undefined
  return { openKey, open, close, nav }
}
