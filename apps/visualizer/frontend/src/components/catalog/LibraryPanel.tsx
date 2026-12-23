import { Link, useLocation } from 'react-router-dom'
import { keys, useQuery } from '../../data'
import { ReviewAndStartAPI } from '../../services/api'
import { NAV_LIBRARY } from '../../constants/strings'

/**
 * The constant Library panel: the folder tree every module shares (ADR-0024).
 * Selecting a folder filters the module's photo grid to that folder and below it,
 * by carrying the `folder` query param on the current route. Collections are a
 * follow-up, so only folders are listed.
 */
export function LibraryPanel() {
  const location = useLocation()
  const { folders } = useQuery(keys.folders(), () => ReviewAndStartAPI.folders().catch(() => ({ folders: [] })), {
    initialValue: { folders: [] },
  })

  const current = (() => {
    const raw = new URLSearchParams(location.search).get('folder') ?? ''
    return raw.trim() || null
  })()

  const folderLink = (path: string | null) => {
    const sp = new URLSearchParams(location.search)
    if (path === null) sp.delete('folder')
    else sp.set('folder', path)
    const q = sp.toString()
    return { pathname: location.pathname, search: q ? `?${q}` : '' }
  }

  return (
    <aside
      aria-label={NAV_LIBRARY}
      className="hidden lg:block w-56 shrink-0 overflow-y-auto border-r border-border bg-surface py-3"
    >
      <h2 className="px-4 pb-2 text-xs font-semibold text-text-secondary">{NAV_LIBRARY}</h2>
      <nav className="space-y-0.5 px-2">
        <Link
          to={folderLink(null)}
          className={`block rounded-base px-3 py-1.5 text-sm ${
            current === null
              ? 'bg-accent-light text-accent font-semibold'
              : 'text-text-secondary hover:bg-surface-hover hover:text-text'
          }`}
        >
          All photos
        </Link>
        {folders.map((f) => {
          const active = current === f.path
          return (
            <Link
              key={f.path}
              to={folderLink(f.path)}
              className={`block rounded-base px-3 py-1.5 text-sm ${
                active
                  ? 'bg-accent-light text-accent font-semibold'
                  : 'text-text-secondary hover:bg-surface-hover hover:text-text'
              }`}
            >
              <span className="block truncate">{f.label}</span>
              <span className="block text-xs text-text-tertiary tabular-nums">
                {f.photos.toLocaleString('en-US')}
              </span>
            </Link>
          )
        })}
      </nav>
    </aside>
  )
}
