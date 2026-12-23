import { Suspense } from 'react'
import { ModuleShell } from '../components/catalog/ModuleShell'
import { SharpnessBlock } from '../components/cull/SharpnessBlock'
import { FacesPoseBlock } from '../components/cull/FacesPoseBlock'
import { EyeStateBlock } from '../components/cull/EyeStateBlock'
import { NAV_CULL, CULL_PAGE_LEAD, CULL_SIGNALS_LOADING } from '../constants/strings'

/**
 * Cull: the local vision-signal layer (ADR-0024). Sharpness, faces+pose and eye state are live — three
 * filter sources, opt-in default-off, with the culling profile and Score forecast unchanged. The rest
 * of the layer (ranking) lands in later slices.
 */
export function CullPage() {
  return (
    <ModuleShell>
      <div className="mb-6">
        <h1 className="text-section text-text mb-2">{NAV_CULL}</h1>
        <p className="text-text-secondary">{CULL_PAGE_LEAD}</p>
      </div>
      <div className="space-y-4">
        <Suspense fallback={<p className="text-sm text-text-secondary">{CULL_SIGNALS_LOADING}</p>}>
          <SharpnessBlock />
        </Suspense>
        <Suspense fallback={<p className="text-sm text-text-secondary">{CULL_SIGNALS_LOADING}</p>}>
          <FacesPoseBlock />
        </Suspense>
        <Suspense fallback={<p className="text-sm text-text-secondary">{CULL_SIGNALS_LOADING}</p>}>
          <EyeStateBlock />
        </Suspense>
      </div>
    </ModuleShell>
  )
}
