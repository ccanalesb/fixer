import { useState } from 'react'
import { LrWritebackAPI, type LrWritebackSettingsResponse } from '../../services/api'
import { keys, useQuery } from '../../data'
import { Button } from '../ui/Button'
import { RowSwitch } from '../cull/RowSwitch'
import { WritePreviewDialog } from './WritePreviewDialog'
import {
  DELIVER_PANEL_WRITE_TITLE,
  DELIVER_PANEL_HINT,
  DELIVER_PANEL_STARS,
  DELIVER_PANEL_REJECT,
  DELIVER_PANEL_WHAT,
  DELIVER_PANEL_WHAT_EMPTY,
  DELIVER_PANEL_WHAT_HINT,
  DELIVER_PANEL_WRITE_ACTION,
} from '../../constants/strings'

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-card border border-border bg-surface p-3.5">
      <h3 className="text-[13px] font-semibold text-text">{title}</h3>
      <div className="mt-1 divide-y divide-border">{children}</div>
    </div>
  )
}

function Row({ name, sub, trailing }: { name: string; sub?: string; trailing?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 py-2">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-text">{name}</div>
        {sub ? <div className="text-[11px] text-text-tertiary">{sub}</div> : null}
      </div>
      {trailing}
    </div>
  )
}

/**
 * Deliver module's write-back controls, as the side panel the module shell prototype draws (ADR-0024):
 * the two write switches, a short "what would be written" summary, and the confirm-before-write action.
 * The full write-back section (profiles, per-photo counts, status) stays on Settings.
 */
export function DeliverPanel() {
  const settings = useQuery(keys.lrWriteback.settings(), () => LrWritebackAPI.getSettings())
  const [writeDialog, setWriteDialog] = useState(false)

  const setSwitch = (kind: 'stars' | 'reject', on: boolean) => {
    void LrWritebackAPI.patchSettings(kind === 'stars' ? { write_stars: on } : { write_reject: on }).catch(() => {})
  }

  const s: LrWritebackSettingsResponse = settings
  const pendingStars = s.counts.stars.pending
  const pendingReject = s.counts.reject.pending
  const canWrite = (s.write_stars || s.write_reject) && s.catalog_write_available

  return (
    <aside className="w-full shrink-0 space-y-3 lg:order-2 lg:w-72">
      <Panel title={DELIVER_PANEL_WRITE_TITLE}>
        <Row
          name={DELIVER_PANEL_STARS}
          trailing={<RowSwitch label={DELIVER_PANEL_STARS} checked={s.write_stars} onToggle={(v) => setSwitch('stars', v)} />}
        />
        <Row
          name={DELIVER_PANEL_REJECT}
          trailing={<RowSwitch label={DELIVER_PANEL_REJECT} checked={s.write_reject} onToggle={(v) => setSwitch('reject', v)} />}
        />
        <p className="pt-2 text-xs text-text-tertiary">{DELIVER_PANEL_HINT}</p>
      </Panel>

      <Panel title={DELIVER_PANEL_WHAT}>
        {pendingStars + pendingReject === 0 ? (
          <p className="py-2 text-xs text-text-tertiary">{DELIVER_PANEL_WHAT_EMPTY}</p>
        ) : (
          <p className="py-2 text-xs text-text-tertiary">{DELIVER_PANEL_WHAT_HINT(pendingStars, pendingReject)}</p>
        )}
      </Panel>

      <Button type="button" variant="primary" fullWidth disabled={!canWrite} onClick={() => setWriteDialog(true)}>
        {DELIVER_PANEL_WRITE_ACTION}
      </Button>

      {writeDialog ? (
        <WritePreviewDialog
          scope={{}}
          catalogKind={s.catalog_kind}
          onCancel={() => setWriteDialog(false)}
          onWritten={() => setWriteDialog(false)}
        />
      ) : null}
    </aside>
  )
}
