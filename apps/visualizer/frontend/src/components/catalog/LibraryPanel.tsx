import { useState, type ReactElement } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { keys, useQuery } from '../../data'
import { ReviewAndStartAPI } from '../../services/api'
import type { PhotoFolder } from '../../services/api'
import { Select } from '../ui/Select'
import { NAV_LIBRARY } from '../../constants/strings'

/** A node in the folder tree: a directory, or a folder that holds photos (which may also hold subfolders). */
interface FolderNode {
  name: string
  /** Unique key for collapse state: the accumulated directory path. */
  key: string
  /** Full path used to filter the grid, set only on a folder that holds photos. */
  folderPath: string | null
  photos: number
  children: FolderNode[]
}

/** Build the directory tree from the flat folder list, splitting each path into segments. */
function buildFolderTree(folders: PhotoFolder[]): FolderNode {
  const root: FolderNode = { name: '', key: '', folderPath: null, photos: 0, children: [] }
  for (const f of folders) {
    // Drop empty pieces so a leading "/" and a UNC "//host/" collapse into clean segments.
    const segments = f.path.split('/').filter((s) => s.length > 0)
    let node = root
    let acc = ''
    for (const seg of segments) {
      acc = acc ? `${acc}/${seg}` : seg
      let child = node.children.find((c) => c.name === seg)
      if (!child) {
        child = { name: seg, key: acc, folderPath: null, photos: 0, children: [] }
        node.children.push(child)
      }
      node = child
    }
    // The last segment is the folder itself: record its filter path and photo count.
    node.folderPath = f.path
    node.photos = f.photos
  }
  const sort = (node: FolderNode): void => {
    node.children.sort((a, b) => a.name.localeCompare(b.name))
    for (const c of node.children) sort(c)
  }
  sort(root)
  return root
}

/**
 * The constant Library panel: the folder tree every module shares (ADR-0024). Directories
 * collapse and expand on click so internal folders reveal one level at a time; a folder that
 * holds photos is a link that filters the grid to it and below, via the `folder` query param.
 * Collections are a follow-up.
 */
export function LibraryPanel() {
  const location = useLocation()
  const navigate = useNavigate()
  const { folders } = useQuery(keys.folders(), () => ReviewAndStartAPI.folders().catch(() => ({ folders: [] })), {
    initialValue: { folders: [] },
  })
  const tree = buildFolderTree(folders)

  const current = (() => {
    const raw = new URLSearchParams(location.search).get('folder') ?? ''
    return raw.trim() || null
  })()

  // Small screens have no room for the folder tree: a picker over the same folders filters the
  // grid the same way.
  const pickFolder = (path: string) => {
    const sp = new URLSearchParams(location.search)
    if (path === '') sp.delete('folder')
    else sp.set('folder', path)
    const q = sp.toString()
    navigate({ pathname: location.pathname, search: q ? `?${q}` : '' })
  }
  const sortedFolders = [...folders].sort((a, b) => a.path.localeCompare(b.path))

  const folderLink = (path: string | null) => {
    const sp = new URLSearchParams(location.search)
    if (path === null) sp.delete('folder')
      else sp.set('folder', path)
    const q = sp.toString()
    return { pathname: location.pathname, search: q ? `?${q}` : '' }
  }

  // Until the user toggles anything, the top level is expanded (folders load after first render,
  // so the default is derived from the tree rather than frozen at mount). Deeper folders stay
  // collapsed and reveal one click at a time.
  const [expandedOverride, setExpandedOverride] = useState<Set<string> | null>(null)
  const expanded = expandedOverride ?? new Set(tree.children.map((c) => c.key))
  const toggle = (key: string) => {
    const next = new Set(expanded)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    setExpandedOverride(next)
  }

  const renderNode = (node: FolderNode, depth: number): ReactElement => {
    const hasChildren = node.children.length > 0
    const isFolder = node.folderPath !== null
    const isOpen = expanded.has(node.key)
    const indent = { paddingLeft: `${8 + depth * 14}px` }
    const active = isFolder && current === node.folderPath

    return (
      <div key={node.key}>
        <div className="flex items-center gap-1 rounded-base hover:bg-surface-hover" style={indent}>
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggle(node.key)}
              aria-expanded={isOpen}
              aria-label={isOpen ? `Collapse ${node.name}` : `Expand ${node.name}`}
              className="w-5 shrink-0 text-xs text-text-secondary hover:text-text"
            >
              {isOpen ? '▾' : '▸'}
            </button>
          ) : (
            <span className="w-5 shrink-0" />
          )}
          {isFolder ? (
            <Link
              to={folderLink(node.folderPath)}
              className={`flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-sm ${
                active ? 'text-accent font-semibold' : 'text-text-secondary hover:text-text'
              }`}
            >
              <span className="min-w-0 flex-1 truncate">{node.name}</span>
              <span className="text-xs text-text-tertiary tabular-nums">{node.photos.toLocaleString('en-US')}</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => toggle(node.key)}
              className="flex min-w-0 flex-1 items-center py-1.5 text-left text-sm text-text-secondary hover:text-text"
            >
              <span className="min-w-0 flex-1 truncate">{node.name}</span>
            </button>
          )}
        </div>
        {isOpen && hasChildren ? node.children.map((c) => renderNode(c, depth + 1)) : null}
      </div>
    )
  }

  return (
    <>
      <div className="mb-4 lg:hidden">
        <label htmlFor="library-folder-picker" className="mb-1.5 block text-xs font-medium text-text-tertiary">
          {NAV_LIBRARY}
        </label>
        <Select
          id="library-folder-picker"
          className="h-11"
          value={current ?? ''}
          onChange={(e) => pickFolder(e.target.value)}
        >
          <option value="">All photos</option>
          {sortedFolders.map((f) => (
            <option key={f.path} value={f.path}>
              {f.path} ({f.photos.toLocaleString('en-US')})
            </option>
          ))}
        </Select>
      </div>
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
          {tree.children.map((c) => renderNode(c, 0))}
        </nav>
      </aside>
    </>
  )
}