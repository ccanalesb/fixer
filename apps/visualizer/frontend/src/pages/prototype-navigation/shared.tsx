// PROTOTYPE — throwaway. Pieces every navigation model reuses, built from the
// app's own components and markup (Layout header, page title, TabNav,
// ImageTile, ImageDetailModal shell, CullingStageDialog, JobCard, SettingRow)
// so the variants differ in flow, not in look.
import { createContext, useContext, useEffect, useState, type Dispatch, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/badges/Badge'
import { Card } from '../../components/ui/Card/Card'
import { TabNav } from '../../components/ui/Tabs'
import { ThemeToggle } from '../../components/ui/ThemeToggle'
import { TileGrid } from '../../components/ui/TileGrid'
import { ImageTile } from '../../components/image-view/ImageTile'
import { ModalCloseButton } from '../../components/image-view/ModalCloseButton'
import { SettingRow } from '../../components/processing/SettingRow'
import {
  DECISION_LABEL,
  type Action,
  type Decision,
  type Draft,
  type Helper,
  type ProtoPhoto,
  type ProtoState,
  type WorkRequest,
} from './state'

/** Whether proposed capabilities are marked; toggled from the prototype bar. */
export const ShowProposed = createContext(false)

export function Proposed() {
  const show = useContext(ShowProposed)
  if (!show) return null
  return (
    <span title="Does not exist in Fixer today" className="ml-1.5 align-middle text-[11px] font-semibold uppercase tracking-wide text-accent">
      new
    </span>
  )
}

/* ---------- App chrome (copied from Layout.tsx) ---------- */

export function AppHeader({
  items,
  active,
  onNav,
  right,
}: {
  items: { id: string; label: string; badge?: ReactNode }[]
  active: string
  onNav: (id: string) => void
  right?: ReactNode
}) {
  return (
    <header className="sticky top-0 z-40 bg-bg border-b border-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <div className="flex items-center space-x-8">
            <h1 className="text-lg font-semibold text-text">Fixer</h1>
            <nav className="hidden md:flex items-center space-x-1">
              {items.map((item) => {
                const isActive = active === item.id
                return (
                  <button
                    key={item.id}
                    onClick={() => onNav(item.id)}
                    className={`px-3 py-1.5 rounded-base text-sm font-medium transition-all duration-150 inline-flex items-center gap-1.5
                      ${isActive ? 'bg-accent text-white shadow-sm font-semibold' : 'text-text-secondary hover:bg-surface hover:text-text'}`}
                    style={isActive ? { backgroundColor: 'var(--color-accent)', color: 'white' } : undefined}
                  >
                    {item.label}
                    {item.badge}
                  </button>
                )
              })}
            </nav>
          </div>
          <div className="flex items-center gap-2">
            {right}
            <ThemeToggle />
          </div>
        </div>
      </div>
    </header>
  )
}

export function PageMain({ children }: { children: ReactNode }) {
  return <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">{children}</main>
}

export function PageTitle({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <div>
        <h1 className="text-section text-text mb-2">{title}</h1>
        {subtitle && <p className="text-text-secondary">{subtitle}</p>}
      </div>
      {actions && <div className="flex gap-2 shrink-0">{actions}</div>}
    </div>
  )
}

/** Full-width notice under the header (BackendConnectivityBanner markup, accent tone). */
export function TopNotice({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="border-b border-accent bg-accent-light px-4 py-3 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl flex items-center justify-between gap-4">
        <p className="text-sm text-text">{children}</p>
        {action}
      </div>
    </div>
  )
}

/* ---------- Photos ---------- */

const DECISION_VARIANT: Record<Decision, 'success' | 'default' | 'warning' | 'accent'> = {
  kept: 'success',
  'set-aside': 'warning',
  unchecked: 'default',
  'kept-by-you': 'accent',
}

export function DecisionBadge({ decision }: { decision: Decision }) {
  return <Badge variant={DECISION_VARIANT[decision]}>{DECISION_LABEL[decision]}</Badge>
}

export type DecisionFilter = 'all' | 'kept' | 'set-aside' | 'unchecked'

export function filterPhotos(state: ProtoState, f: DecisionFilter, list = state.photos) {
  if (f === 'all') return list
  return list.filter((p) => {
    const d = state.decisions[p.key]
    return f === 'kept' ? d === 'kept' || d === 'kept-by-you' : d === f
  })
}

export function decisionTabs(_state: ProtoState, c: { kept: number; setAside: number; unchecked: number }) {
  return [
    { id: 'all', label: 'All' },
    { id: 'kept', label: `Kept (${c.kept.toLocaleString()})` },
    { id: 'set-aside', label: `Set aside (${c.setAside.toLocaleString()})` },
    { id: 'unchecked', label: `Not checked yet (${c.unchecked.toLocaleString()})` },
  ]
}

/** The filter row as it looks on Images today, trimmed to a few fields. */
export function FilterRow() {
  const field = (label: string, value: string) => (
    <label className="flex flex-col gap-1 text-sm text-text-secondary">
      {label}
      <select className="rounded-base border border-border bg-bg px-3 py-2 text-text" defaultValue={value}>
        <option>{value}</option>
      </select>
    </label>
  )
  return (
    <div className="flex flex-wrap gap-3 mb-6">
      {field('Folder', 'Street 3')}
      {field('Month', 'All dates')}
      {field('Min rating', 'Any')}
      {field('Perspective', 'Any')}
      {field('Sort by date', 'Newest first')}
    </div>
  )
}

export function PhotoGrid({
  state,
  photos,
  onOpen,
  highlight,
  dense,
}: {
  state: ProtoState
  photos: ProtoPhoto[]
  onOpen: (key: string) => void
  highlight?: Set<string>
  dense?: boolean
}) {
  const kind = state.archive?.kind === 'folder' ? 'folder' : 'lightroom'
  return (
    <TileGrid className={dense ? 'xl:grid-cols-5' : undefined}>
      {photos.map((p) => (
        <ImageTile
          key={p.key}
          image={p.view}
          variant="grid"
          primaryScoreSource="catalog"
          catalogKind={kind}
          className={highlight?.has(p.key) ? 'ring-2 ring-accent' : ''}
          overlayBadges={<DecisionBadge decision={state.prep.status === 'done' ? state.decisions[p.key] ?? 'unchecked' : 'unchecked'} />}
          onClick={() => onOpen(p.key)}
        />
      ))}
    </TileGrid>
  )
}

/* ---------- Photo detail (ImageDetailModal shell) ---------- */

type DetailTab = 'culling' | 'ai' | 'lightroom' | 'file'

function DetailBody({
  state,
  photo,
  dispatch,
  onWhy,
  stacked,
}: {
  state: ProtoState
  photo: ProtoPhoto
  dispatch: Dispatch<Action>
  onWhy: (t: 'profile' | 'forecast') => void
  stacked?: boolean
}) {
  const [tab, setTab] = useState<DetailTab>('culling')
  const decision = state.decisions[photo.key] ?? 'unchecked'
  const reason = state.reasons[photo.key]
  const whyTarget = reason?.startsWith('Culling profile') ? 'profile' : 'forecast'
  const folder = state.archive?.kind === 'folder'
  const tabs = [
    { id: 'culling', label: 'Decision' },
    { id: 'ai', label: 'AI' },
    { id: 'lightroom', label: folder ? 'XMP' : 'Lightroom' },
    { id: 'file', label: 'File' },
  ]
  const photoCol = (
    <>
      <div className={`overflow-hidden rounded-base bg-surface ${stacked ? 'h-64' : 'h-[34dvh] md:h-auto md:min-h-0 md:flex-1'}`}>
        {photo.thumb ? <img src={photo.thumb} alt={photo.filename} className="h-full w-full object-contain" /> : null}
      </div>
      <div className="flex flex-none flex-wrap items-center gap-2">
        <DecisionBadge decision={decision} />
      </div>
    </>
  )
  const panel = (
    <>
      <TabNav tabs={tabs} activeTab={tab} onTabChange={(t) => setTab(t as DetailTab)} />
      <div className="mt-4 min-h-0 flex-1 space-y-4 overflow-y-auto text-sm text-text-secondary">
        {tab === 'culling' && (
          <>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary mb-1">Why</div>
              <p className="text-text">{reason ?? 'Fixer has not checked this photo yet.'}</p>
              {decision === 'set-aside' && (
                <button onClick={() => onWhy(whyTarget)} className="mt-1 font-medium text-accent hover:underline">
                  Open {whyTarget === 'profile' ? `culling profile “${state.profileName}” v${state.profileVersion}` : `Forecast (${state.forecastLevel}+)`} →
                </button>
              )}
            </div>
            {decision !== 'kept' && decision !== 'kept-by-you' ? (
              <div className="flex items-center gap-3">
                <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'keep', key: photo.key })}>
                  Keep
                </Button>
                <span className="text-xs text-text-tertiary">Works whatever the AI state.<Proposed /></span>
              </div>
            ) : decision === 'kept-by-you' ? (
              <p>Kept by you: Fixer will not mark it as rejected. Description and score follow when a helper is ready.<Proposed /></p>
            ) : null}
          </>
        )}
        {tab === 'ai' && <p>{photo.score !== null ? `Best perspective: ${photo.bestLens} · ${photo.score}/10` : 'Not described yet.'}</p>}
        {tab === 'lightroom' && (
          <p>
            Fixer has written nothing to this photo.{' '}
            {state.writeback === 'ask' ? 'You will be asked before the first write.' : 'Writing is allowed; each change can be undone here.'}
          </p>
        )}
        {tab === 'file' && <p>{photo.filename} · {photo.folder} · {photo.date}</p>}
      </div>
    </>
  )
  if (stacked) {
    return (
      <div className="flex flex-col gap-3">
        {photoCol}
        {panel}
      </div>
    )
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[3fr_2fr] md:grid-rows-[minmax(0,1fr)] md:gap-6 md:p-6">
      <div className="flex flex-none flex-col gap-3 px-4 pb-3 pt-4 md:min-h-0 md:p-0">{photoCol}</div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col px-4 pb-4 md:p-0">{panel}</div>
    </div>
  )
}

function NavButtons({ onPrev, onNext }: { onPrev?: () => void; onNext?: () => void }) {
  return (
    <>
      <Button type="button" variant="secondary" size="sm" disabled={!onPrev} onClick={onPrev}>‹ Prev</Button>
      <Button type="button" variant="secondary" size="sm" disabled={!onNext} onClick={onNext}>Next ›</Button>
    </>
  )
}

export function PhotoDetailModal(props: {
  state: ProtoState
  photo: ProtoPhoto
  dispatch: Dispatch<Action>
  onClose: () => void
  onWhy: (t: 'profile' | 'forecast') => void
  onPrev?: () => void
  onNext?: () => void
}) {
  const { photo, onClose, onPrev, onNext } = props
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div
      className="fixed inset-0 z-50 backdrop-blur-sm md:flex md:items-center md:justify-center md:p-4"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.75)' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-bg shadow-deep md:h-[92vh] md:w-[min(1400px,94vw)] md:rounded-card"
        style={{ backgroundColor: 'var(--color-background)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-none items-center justify-between gap-3 border-b border-border px-4 py-3 md:px-6 md:py-4">
          <h2 className="text-card-title text-text truncate">
            {photo.filename}
            <span className="ml-2 text-xs font-normal text-text-tertiary">{photo.date}</span>
          </h2>
          <div className="flex items-center gap-2 shrink-0">
            <NavButtons onPrev={onPrev} onNext={onNext} />
            <ModalCloseButton onClick={onClose} />
          </div>
        </div>
        <DetailBody {...props} />
      </div>
    </div>,
    document.body,
  )
}

/** The same detail, docked beside the grid instead of over it. */
export function PhotoDetailPanel(props: {
  state: ProtoState
  photo: ProtoPhoto
  dispatch: Dispatch<Action>
  onWhy: (t: 'profile' | 'forecast') => void
  onPrev?: () => void
  onNext?: () => void
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-base font-semibold text-text truncate">{props.photo.filename}</div>
          <div className="text-xs text-text-tertiary">{props.photo.date}</div>
        </div>
        <div className="flex gap-2 shrink-0"><NavButtons onPrev={props.onPrev} onNext={props.onNext} /></div>
      </div>
      <DetailBody {...props} stacked />
    </div>
  )
}

/* ---------- Dialog (CullingStageDialog markup) ---------- */

export function Dialog({ title, children, actions, onClose }: { title: string; children: ReactNode; actions: ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-[480px] rounded-card border border-border-strong bg-bg p-6 shadow-deep"
        onClick={(e) => e.stopPropagation()}
      >
        <h5 className="mb-2 text-lg font-bold tracking-tight text-text">{title}</h5>
        <div className="text-sm text-text-secondary space-y-2">{children}</div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">{actions}</div>
      </div>
    </div>
  )
}

export function WritebackDialog({ state, count, onClose, dispatch }: { state: ProtoState; count: number; onClose: () => void; dispatch: Dispatch<Action> }) {
  const where = state.archive?.kind === 'folder' ? 'the photo files' : 'Lightroom'
  return (
    <Dialog
      title={`Write marks to ${where}?`}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>Not now</Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              dispatch({ type: 'allowWriteback' })
              onClose()
            }}
          >
            Write {count.toLocaleString()} marks
          </Button>
        </>
      }
    >
      <p>
        <b className="text-text">{count.toLocaleString()}</b> photos get a reject mark; kept photos get stars from their best perspective.
        Photos you rated or kept by hand are not touched. Each change can be undone from the photo.
      </p>
      <label className="flex items-center gap-2">
        <input type="checkbox" defaultChecked /> Don't ask again (change it in Settings)
      </label>
    </Dialog>
  )
}

/* ---------- Criteria (Perspectives / Settings markup) ---------- */

export function CriteriaCards({
  state,
  dispatch,
  focus,
  only,
}: {
  state: ProtoState
  dispatch: Dispatch<Action>
  focus?: 'profile' | 'forecast' | null
  only?: 'profile' | 'forecast' | 'lenses'
}) {
  const ring = (k: 'profile' | 'forecast') => (focus === k ? 'ring-2 ring-accent' : '')
  const forecastValue = state.draft?.kind === 'forecast' ? Number(state.draft.after) : state.forecastLevel
  const setForecast = (v: number) => {
    const draft: Draft = { kind: 'forecast', label: 'Forecast', before: `${state.forecastLevel}+`, after: String(v), affected: Math.max(0, (state.forecastLevel - v) * 2140) }
    if (v === state.forecastLevel) dispatch({ type: 'discardDraft' })
    else dispatch({ type: 'editDraft', draft })
  }
  return (
    <div className="space-y-4">
      {(!only || only === 'profile') && (
        <Card className={ring('profile')}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-text">Culling profile · {state.profileName}</h3>
              <p className="text-sm text-text-tertiary">Sets aside frames before anything is described. Version {state.profileVersion}.</p>
            </div>
            <Badge variant="success">Active</Badge>
          </div>
          <ul className="mt-3 space-y-1 text-sm text-text-secondary list-disc pl-5">
            <li>{state.profileQuestion}</li>
            <li>Is the frame more than empty space?</li>
            <li>Is the exposure recoverable?</li>
          </ul>
          <p className="mt-3 text-xs text-text-tertiary">Questions, levels and rules open from here (advanced).</p>
        </Card>
      )}
      {(!only || only === 'forecast') && (
        <Card className={ring('forecast')}>
          <h3 className="font-semibold text-text">Forecast</h3>
          <p className="text-sm text-text-tertiary">A pre-check from your perspectives: keeps photos likely to reach {forecastValue}+ on at least one.</p>
          <div className="mt-3 flex items-center gap-3">
            <span className="text-sm text-text-secondary">Keep photos likely to reach</span>
            <select
              value={forecastValue}
              onChange={(e) => setForecast(Number(e.target.value))}
              className="rounded-base border border-border bg-bg px-3 py-1.5 text-sm text-text"
            >
              {[5, 6, 7, 8, 9].map((n) => <option key={n} value={n}>{n}+</option>)}
            </select>
          </div>
        </Card>
      )}
      {(!only || only === 'lenses') && (
        <Card>
          <h3 className="font-semibold text-text">Perspectives</h3>
          <p className="text-sm text-text-tertiary">The lenses each kept photo is described and scored through.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {state.lenses.map((l) => <Badge key={l.name} variant={l.active ? 'accent' : 'default'}>{l.name}</Badge>)}
          </div>
        </Card>
      )}
    </div>
  )
}

/** Save vs save-and-apply, with how many photos change (InlineNotice markup). */
export function DraftNotice({ state, dispatch }: { state: ProtoState; dispatch: Dispatch<Action> }) {
  if (!state.draft) return null
  const d = state.draft
  return (
    <div role="status" className="rounded-base border border-accent/25 bg-accent-light px-3.5 py-2.5 text-sm text-text mb-4 space-y-2">
      <p>
        Unsaved: {d.label} {d.before} → {d.after}+. <b>{d.affected.toLocaleString()}</b> set-aside photos would be kept.<Proposed />
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'saveDraft', apply: true })}>Save and apply to the archive</Button>
        <Button size="sm" onClick={() => dispatch({ type: 'saveDraft', apply: false })}>Save only</Button>
        <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'discardDraft' })}>Discard</Button>
      </div>
    </div>
  )
}

/* ---------- AI helpers (SettingRow markup) ---------- */

export function HelpersCard({ state, onFix }: { state: ProtoState; onFix: (h: Helper) => void }) {
  return (
    <Card padding="none">
      <div className="divide-y divide-border">
        {state.helpers.map((h) => (
          <SettingRow
            key={h.id}
            name={h.task}
            description={h.ready ? h.who : 'Not set up yet'}
            control={
              h.ready ? (
                <Badge variant="success">Ready</Badge>
              ) : (
                <Button size="sm" variant="primary" onClick={() => onFix(h)}>Set up</Button>
              )
            }
          />
        ))}
      </div>
    </Card>
  )
}

/* ---------- Work (JobCard markup) ---------- */

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  return (
    <div className="mt-2">
      {label && (
        <div className="flex justify-between text-sm mb-1 text-text-secondary">
          <span>{label}</span>
          <span className="tabular-nums">{value}%</span>
        </div>
      )}
      <div className="w-full bg-border rounded-full h-2 overflow-hidden">
        <div className="bg-accent h-2 rounded-full transition-[width] duration-200" style={{ width: `${value}%` }} />
      </div>
    </div>
  )
}

const STATUS: Record<WorkRequest['status'], { label: string; variant: 'success' | 'warning' | 'accent' | 'default' }> = {
  review: { label: 'Ready to start', variant: 'default' },
  held: { label: 'Waiting on a helper', variant: 'warning' },
  running: { label: 'Running', variant: 'accent' },
  done: { label: 'Finished', variant: 'success' },
}

export function WorkCard({ r, onClick, actions }: { r: WorkRequest; onClick?: () => void; actions?: ReactNode }) {
  return (
    <Card onClick={onClick}>
      <div className="flex justify-between items-start mb-2">
        <div className="min-w-0">
          <h3 className="font-semibold text-text truncate">{r.goal}</h3>
          <p className="text-sm text-text-tertiary">{r.scope} · {r.scopeCount.toLocaleString()} photos · {r.criteria}</p>
        </div>
        <Badge variant={STATUS[r.status].variant}>{STATUS[r.status].label}</Badge>
      </div>
      {r.status === 'running' && <ProgressBar value={r.progress} label="Describing and scoring" />}
      {actions && <div className="mt-3 flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>{actions}</div>}
    </Card>
  )
}

export function PrepCard({ state }: { state: ProtoState }) {
  if (state.prep.status !== 'running') return null
  return (
    <Card>
      <div className="flex justify-between items-start">
        <h3 className="font-semibold text-text">Preparing your archive</h3>
        <Badge variant="accent">Running</Badge>
      </div>
      <ProgressBar value={state.prep.progress} label="Reading photos and building previews" />
      <p className="mt-2 text-xs text-text-tertiary">You can browse photos meanwhile.</p>
    </Card>
  )
}

/* ---------- First use (FirstRunSetupScreen markup) ---------- */

export function ArchiveChoice({ dispatch }: { dispatch: Dispatch<Action> }) {
  const card = (title: string, body: string, action: string, kind: 'folder' | 'Lightroom catalog') => (
    <div className="flex flex-col gap-2.5 rounded-card border border-border p-4 text-left">
      <h4 className="text-base font-semibold text-text">{title}</h4>
      <p className="flex-1 text-sm text-text-secondary">{body}</p>
      <Button variant="primary" className="w-full" onClick={() => dispatch({ type: 'chooseArchive', kind })}>{action}</Button>
    </div>
  )
  return (
    <div className="max-w-3xl">
      <PageTitle
        title="Welcome to Fixer"
        subtitle="Fixer goes through your archive with criteria you can read and edit. It sets aside frames not worth your time, describes and scores the rest through perspectives you choose, and brings back strong work you've overlooked. Nothing changes in Lightroom unless you allow it."
      />
      <div className="flex gap-4 rounded-card border border-accent p-5 shadow-[0_0_0_3px_var(--color-accent-light)]">
        <div className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-accent text-sm font-bold text-white">1</div>
        <div className="min-w-0 flex-1 space-y-3">
          <h3 className="font-semibold text-text">Where are your photos?</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {card('A folder of photos', 'JPEG, RAW or HEIC in folders. Marks go to XMP sidecars.', 'Choose folder', 'folder')}
            {card('A Lightroom Classic catalog', 'Reads your .lrcat. Marks go to Lightroom only when you allow it.', 'Choose catalog', 'Lightroom catalog')}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------- Side panel (modal header markup, docked) ---------- */

export function SidePanel({ title, crumbs, onClose, children }: { title: string; crumbs?: ReactNode; onClose: () => void; children: ReactNode }) {
  return (
    <aside
      className="fixed right-0 top-16 bottom-0 z-30 w-[440px] border-l border-border bg-bg shadow-deep flex flex-col"
      style={{ backgroundColor: 'var(--color-background)' }}
    >
      <div className="flex flex-none items-center justify-between gap-3 border-b border-border px-5 py-3">
        <div className="min-w-0">
          {crumbs && <div className="text-xs text-text-tertiary truncate">{crumbs}</div>}
          <h2 className="text-card-title text-text truncate">{title}</h2>
        </div>
        <ModalCloseButton onClick={onClose} />
      </div>
      <div className="flex-1 overflow-y-auto p-5 space-y-4">{children}</div>
    </aside>
  )
}
