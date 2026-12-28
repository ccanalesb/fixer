import { useState } from 'react'
import { ModuleShell } from '../components/catalog/ModuleShell'
import { SignalPanel } from '../components/cull/SignalPanel'
import { type ShootType, shootDefaultFor } from '../components/cull/signalCatalog'
import { CullingProfilesAPI } from '../services/api'
import { keys, useQuery } from '../data'
import { Suspense } from 'react'
import { CatalogTab } from '../components/images/CatalogTab'
import { cullSignalBadges } from '../components/cull/CullSignalBadges'
import { SkeletonGrid } from '../components/ui/page-states'
import { FILTER_PERSIST_KEYS } from '../stores/pageUiStore'
import { NAV_CULL, CULL_PAGE_LEAD } from '../constants/strings'

const gridSuspenseFallback = <SkeletonGrid count={12} />

/** The three filter signals whose thresholds a shoot type seeds. */
const FILTER_SIGNAL_IDS = ['sharpness', 'faces+pose', 'eye state'] as const

/**
 * Cull: the local, offline signal layer (ADR-0024). The catalog grid stays visible at the centre, and
 * the signal controls sit in a right-side panel — the module shell's constant-gallery shape. The three
 * filter signals (sharpness, eye state, faces+pose) are opt-in default-off; ranking annotates and
 * aesthetics annotates.
 *
 * Configuring a signal only configures: choosing a shoot type or moving a threshold changes nothing about
 * what was decided. The work runs when the photographer selects photos in the grid and runs Cull over
 * that group — Fixer measures the enabled signals on just those photos, then decides them.
 */
export function CullPage() {
  const pipeline = useQuery(keys.cullingProfiles.pipeline(), () => CullingProfilesAPI.getPipeline())
  const statuses = useQuery(keys.cullingProfiles.signalStatus(), () => CullingProfilesAPI.getSignalStatus())
  const [shootType, setShootType] = useState<ShootType>('Other')
  const [selection, setSelection] = useState<readonly string[]>([])

  const blocks = pipeline.config.local_signals ?? []

  const saveLocalSignal = (id: string, body: { enabled?: boolean; threshold?: number }) => {
    void CullingProfilesAPI.saveLocalSignal({ id, ...body }).catch(() => {})
  }

  // Choosing a shoot type seeds the three filter thresholds to that shoot's defaults, so the dropdown
  // has a real effect on what a later run sets aside — not just a label.
  const changeShootType = (type: ShootType) => {
    setShootType(type)
    for (const id of FILTER_SIGNAL_IDS) {
      const threshold = shootDefaultFor(id, type)
      if (threshold !== undefined) saveLocalSignal(id, { threshold })
    }
  }

  return (
    <ModuleShell>
      <div className="mb-5">
        <h1 className="text-section text-text mb-2">{NAV_CULL}</h1>
        <p className="text-text-secondary">{CULL_PAGE_LEAD}</p>
      </div>

      <div className="flex items-start gap-6">
        <div className="min-w-0 flex-1">
          <Suspense fallback={gridSuspenseFallback}>
            <CatalogTab
              includeSignals
              sortByCull
              filterKeys={['decision', 'flagged']}
              persistKey={FILTER_PERSIST_KEYS.cull}
              overlayRenderer={(img) => cullSignalBadges(img)}
              onSelectionChange={setSelection}
              hideDecisionBar
            />
          </Suspense>
        </div>
        <SignalPanel
          blocks={blocks}
          statuses={statuses}
          shootType={shootType}
          selection={selection}
          onShootType={changeShootType}
          onToggle={(id, enabled) => saveLocalSignal(id, { enabled })}
          onThreshold={(id, threshold) => saveLocalSignal(id, { threshold })}
        />
      </div>
    </ModuleShell>
  )
}
