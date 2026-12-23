import { ModuleShell } from '../components/catalog/ModuleShell'
import { LightroomWritebackSection } from '../components/processing/LightroomWritebackSection'
import { NAV_DELIVER, DELIVER_PAGE_LEAD } from '../constants/strings'

/** Deliver: the shipped Lightroom write-back, as its own module entry point (ADR-0024). */
export function DeliverPage() {
  return (
    <ModuleShell>
      <div className="mb-6">
        <h1 className="text-section text-text mb-2">{NAV_DELIVER}</h1>
        <p className="text-text-secondary">{DELIVER_PAGE_LEAD}</p>
      </div>
      <div className="max-w-3xl">
        <LightroomWritebackSection />
      </div>
    </ModuleShell>
  )
}
