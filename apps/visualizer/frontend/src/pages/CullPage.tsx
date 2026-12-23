import { ModuleShell } from '../components/catalog/ModuleShell'
import { NAV_CULL, CULL_PAGE_LEAD } from '../constants/strings'

/**
 * Cull is a placeholder in this slice (ADR-0024 / #649): a module with an empty tools
 * panel. The local vision-signal layer that fills it is the next slice.
 */
export function CullPage() {
  return (
    <ModuleShell>
      <div className="mb-6">
        <h1 className="text-section text-text mb-2">{NAV_CULL}</h1>
        <p className="text-text-secondary">{CULL_PAGE_LEAD}</p>
      </div>
      <div className="rounded-card border border-border bg-surface p-8 text-center text-sm text-text-secondary">
        {CULL_PAGE_LEAD}
      </div>
    </ModuleShell>
  )
}
