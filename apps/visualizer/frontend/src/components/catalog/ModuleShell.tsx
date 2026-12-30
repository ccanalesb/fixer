import type { ReactNode } from 'react'
import { LibraryPanel } from './LibraryPanel'

/**
 * The module frame (ADR-0024): the constant Library panel on the left, the module's
 * content on the right. Every pipeline module shares this, so the catalog stays in
 * view while Cull / Decide / Describe / Deliver each bring their own controls.
 */
export function ModuleShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-stretch gap-6 lg:flex-row lg:items-start">
      <LibraryPanel />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
