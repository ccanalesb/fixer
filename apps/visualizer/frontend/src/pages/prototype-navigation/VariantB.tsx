// PROTOTYPE — throwaway. Model B: "One workspace".
// Hierarchy: a single place — the photos — with everything else as panels that
// stack on its right. Entry points: the top bar chips and the photo itself.
// Continuity: panels stack, so a repair opens on top of the request and closing
// it reveals the request untouched; criteria edits highlight affected photos live.
import { useMemo, useState, type Dispatch } from 'react'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/badges/Badge'
import { ThemeToggle } from '../../components/ui/ThemeToggle'
import {
  ArchiveChoice,
  CriteriaFields,
  DraftBar,
  HelperRow,
  PhotoSheet,
  PhotoTile,
  Progress,
  Proposed,
  WritebackPreview,
} from './shared'
import { counts, type Action, type Decision, type ProtoState, type ScenarioId, type WorkRequest } from './state'

export const VARIANT_B_NAME = 'One workspace — photos always on screen'

type Panel =
  | { kind: 'photo'; key: string }
  | { kind: 'criteria'; focus: 'profile' | 'forecast' | null }
  | { kind: 'helpers' }
  | { kind: 'activity' }
  | { kind: 'run' }
type View = 'photos' | 'worth' | 'style' | 'bursts'
type Filter = 'all' | Decision | 'request'

function startFor(s: ScenarioId): { panels: Panel[]; filter: Filter } {
  if (s === 'overrule') return { panels: [], filter: 'set-aside' }
  if (s === 'criteria') return { panels: [{ kind: 'criteria', focus: 'forecast' }], filter: 'set-aside' }
  if (s === 'repair') return { panels: [{ kind: 'run' }], filter: 'all' }
  if (s === 'returning') return { panels: [{ kind: 'activity' }], filter: 'all' }
  return { panels: [], filter: 'all' }
}

export function VariantB({ state, dispatch, scenario }: { state: ProtoState; dispatch: Dispatch<Action>; scenario: ScenarioId }) {
  const [panels, setPanels] = useState<Panel[]>(startFor(scenario).panels)
  const [filter, setFilter] = useState<Filter>(startFor(scenario).filter)
  const [view, setView] = useState<View>('photos')
  const [requestFilter, setRequestFilter] = useState<WorkRequest | null>(null)
  const [writeCount, setWriteCount] = useState<number | null>(null)
  const [menu, setMenu] = useState(false)

  const push = (p: Panel) => setPanels((ps) => [...ps.filter((x) => x.kind !== p.kind), p])
  const pop = () => setPanels((ps) => ps.slice(0, -1))
  const top = panels[panels.length - 1]

  const c = counts(state)
  const running = state.requests.filter((r) => r.status === 'running' || r.status === 'held')
  const helperIssue = state.helpers.some((h) => !h.ready)

  const visible = useMemo(() => {
    if (filter === 'request' && requestFilter) return state.photos.filter((p) => requestFilter.changedKeys.includes(p.key))
    let list = state.photos
    if (view === 'worth' || view === 'style') list = [...list].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 12)
    if (view === 'bursts') list = list.filter((p) => p.burst > 1)
    if (filter === 'all') return list
    return list.filter((p) => {
      const d = state.decisions[p.key]
      return filter === 'kept' ? d === 'kept' || d === 'kept-by-you' : d === filter
    })
  }, [filter, view, requestFilter, state.photos, state.decisions])

  // Live preview of a criteria change: highlight the set-aside photos that would flip.
  const flips = useMemo(() => {
    if (!state.draft) return new Set<string>()
    const share = Math.min(1, state.draft.affected / Math.max(1, c.setAside))
    const setAside = state.photos.filter((p) => state.decisions[p.key] === 'set-aside')
    return new Set(setAside.slice(0, Math.ceil(setAside.length * share)).map((p) => p.key))
  }, [state.draft, state.photos, state.decisions, c.setAside])

  const photoPanel = top?.kind === 'photo' ? top : undefined
  const openIdx = photoPanel ? visible.findIndex((p) => p.key === photoPanel.key) : -1
  const openPhoto = photoPanel ? state.photos.find((p) => p.key === photoPanel.key) : undefined

  return (
    <div className="h-screen flex flex-col bg-bg">
      {/* Top bar: archive, decision filter, view, and the panel chips. */}
      <header className="h-14 flex-shrink-0 border-b border-border flex items-center gap-4 px-4">
        <div className="relative">
          <button onClick={() => setMenu(!menu)} className="text-sm font-semibold text-text flex items-center gap-1">
            Fixer <span className="text-text-tertiary font-normal">· {state.archive ? state.archive.name : 'no archive'} ▾</span>
          </button>
          {menu && (
            <div className="absolute z-30 top-8 left-0 w-64 bg-bg border border-border rounded-card shadow-deep p-2 text-sm">
              <div className="px-2 py-1.5 text-text-tertiary text-xs">{state.archive?.kind} · {state.archive?.count.toLocaleString()} photos</div>
              <button className="w-full text-left px-2 py-1.5 rounded hover:bg-surface text-text">Switch archive…</button>
              <button className="w-full text-left px-2 py-1.5 rounded hover:bg-surface text-text">
                Lightroom marks: {state.writeback === 'allowed' ? 'allowed' : 'ask first'}
              </button>
              <button className="w-full text-left px-2 py-1.5 rounded hover:bg-surface text-text">Settings…</button>
            </div>
          )}
        </div>
        {state.archive && (
          <>
            <div className="flex rounded-base border border-border text-sm overflow-hidden">
              {(
                [
                  ['photos', 'Photos'],
                  ['bursts', 'Bursts'],
                  ['worth', 'Worth showing'],
                  ['style', 'Your style'],
                ] as [View, string][]
              ).map(([v, label]) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={`px-3 py-1 ${view === v ? 'bg-surface text-text font-semibold' : 'text-text-secondary'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex-1" />
            <Chip label="Criteria" active={panels.some((p) => p.kind === 'criteria')} dot={state.draft ? 'accent' : undefined} onClick={() => push({ kind: 'criteria', focus: null })} />
            <Chip label="AI helpers" active={panels.some((p) => p.kind === 'helpers')} dot={helperIssue ? 'warning' : 'success'} onClick={() => push({ kind: 'helpers' })} />
            <Chip label={`Activity${running.length ? ` · ${running.length}` : ''}`} active={panels.some((p) => p.kind === 'activity')} onClick={() => push({ kind: 'activity' })} />
          </>
        )}
        <ThemeToggle />
      </header>

      <div className="flex-1 flex min-h-0">
        <main className="flex-1 overflow-auto p-4">
          {!state.archive ? (
            <div className="p-8"><ArchiveChoice dispatch={dispatch} /></div>
          ) : (
            <>
              <div className="flex items-center gap-1.5 mb-3 text-sm flex-wrap">
                {(
                  [
                    ['all', 'All'],
                    ['kept', `Kept · ${c.kept.toLocaleString()}`],
                    ['set-aside', `Set aside · ${c.setAside.toLocaleString()}`],
                    ['unchecked', `Not checked yet · ${c.unchecked.toLocaleString()}`],
                  ] as [Filter, string][]
                ).map(([f, label]) => (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className={`px-3 py-1 rounded-full border ${filter === f ? 'border-accent text-accent bg-accent-light' : 'border-border text-text-secondary'}`}
                  >
                    {label}
                  </button>
                ))}
                {filter === 'request' && requestFilter && (
                  <Badge variant="accent">Decided by “{requestFilter.goal}” · {requestFilter.changed}</Badge>
                )}
                <div className="flex-1" />
                <Button size="sm" onClick={() => setWriteCount(c.setAside)}>Write marks…</Button>
                <Button size="sm" variant="primary" onClick={() => push({ kind: 'run' })}>Run on these…</Button>
              </div>
              {view !== 'photos' && (
                <p className="text-xs text-text-tertiary mb-3">
                  {view === 'worth' && 'Strong photos you haven\'t posted, ranked by best perspective. Same grid, different order.'}
                  {view === 'style' && 'Your style: the strengths that recur across your best work, with examples.'}
                  {view === 'bursts' && 'Bursts and near-duplicates: confirm or split each group.'}
                </p>
              )}
              {state.draft && (
                <p className="text-xs text-accent mb-3">Highlighted: photos that would be kept if you apply the change. <Proposed /></p>
              )}
              <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-2">
                {visible.map((p) => (
                  <PhotoTile
                    key={p.key}
                    photo={p}
                    highlight={flips.has(p.key) || photoPanel?.key === p.key}
                    decision={state.prep.status === 'done' ? state.decisions[p.key] : 'unchecked'}
                    onOpen={() => push({ kind: 'photo', key: p.key })}
                  />
                ))}
              </div>
            </>
          )}
        </main>

        {top && (
          <aside className="w-[440px] flex-shrink-0 border-l border-border bg-bg flex flex-col shadow-deep">
            {panels.length > 1 && (
              <div className="flex items-center gap-1 px-3 py-2 border-b border-border text-xs text-text-tertiary overflow-x-auto">
                {panels.map((p, i) => (
                  <span key={i} className="flex items-center gap-1 whitespace-nowrap">
                    {i > 0 && '›'}
                    <button onClick={() => setPanels(panels.slice(0, i + 1))} className={i === panels.length - 1 ? 'text-text font-semibold' : 'hover:text-text'}>
                      {panelTitle(p, state)}
                    </button>
                  </span>
                ))}
                <Proposed>stack</Proposed>
              </div>
            )}
            <div className="flex-1 overflow-auto">
              {top.kind === 'photo' && openPhoto && (
                <PhotoSheet
                  asPanel
                  state={state}
                  photo={openPhoto}
                  dispatch={dispatch}
                  onClose={pop}
                  onPrev={openIdx > 0 ? () => setPanels([...panels.slice(0, -1), { kind: 'photo', key: visible[openIdx - 1].key }]) : undefined}
                  onNext={openIdx >= 0 && openIdx < visible.length - 1 ? () => setPanels([...panels.slice(0, -1), { kind: 'photo', key: visible[openIdx + 1].key }]) : undefined}
                  onWhy={(t) => push({ kind: 'criteria', focus: t })}
                />
              )}
              {top.kind === 'criteria' && (
                <PanelBody title="Criteria" onClose={pop}>
                  <DraftBar state={state} dispatch={dispatch} />
                  <CriteriaFields state={state} dispatch={dispatch} focus={top.focus} dense />
                </PanelBody>
              )}
              {top.kind === 'helpers' && (
                <PanelBody title="AI helpers" onClose={pop}>
                  <div className="divide-y divide-border">
                    {state.helpers.map((h) => (
                      <HelperRow
                        key={h.id}
                        helper={h}
                        onFix={() => {
                          dispatch({ type: 'repairHelper', id: h.id })
                          // Closing the repair reveals what was under it.
                          if (panels.length > 1) pop()
                        }}
                      />
                    ))}
                  </div>
                  <p className="text-xs text-text-tertiary">Advanced: connections, models on this computer, fallback order.</p>
                </PanelBody>
              )}
              {top.kind === 'activity' && (
                <PanelBody title="Activity" onClose={pop}>
                  {state.prep.status === 'running' && (
                    <div className="space-y-1"><div className="text-sm text-text">Preparing your archive</div><Progress value={state.prep.progress} /></div>
                  )}
                  {state.requests.length === 0 && <p className="text-sm text-text-secondary">Nothing has run yet.</p>}
                  {state.requests.map((r) => (
                    <div key={r.id} className="rounded-base border border-border p-3 space-y-2">
                      <div className="flex justify-between items-center">
                        <div className="text-sm font-semibold text-text">{r.goal}</div>
                        <Badge variant={r.status === 'done' ? 'success' : r.status === 'held' ? 'warning' : 'accent'}>
                          {{ review: 'Ready', held: 'Waiting', running: 'Running', done: 'Finished' }[r.status]}
                        </Badge>
                      </div>
                      <div className="text-xs text-text-tertiary">{r.scope} · {r.scopeCount} photos</div>
                      {r.status === 'running' && <Progress value={r.progress} />}
                      {r.status === 'running' && <Button size="sm" onClick={() => dispatch({ type: 'finishRequest', id: r.id })}>(simulate finish)</Button>}
                      {r.status === 'held' && <Button size="sm" variant="primary" onClick={() => push({ kind: 'run' })}>Open request</Button>}
                      {r.status === 'done' && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => {
                            setRequestFilter(r)
                            setFilter('request')
                            setView('photos')
                          }}
                        >
                          Show its {r.changed} photos in the grid <Proposed />
                        </Button>
                      )}
                    </div>
                  ))}
                </PanelBody>
              )}
              {top.kind === 'run' && (
                <RunPanel state={state} dispatch={dispatch} onClose={pop} onFix={() => push({ kind: 'helpers' })} onStarted={() => setPanels([{ kind: 'activity' }])} />
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Status strip: background work is always visible, never a destination. */}
      {state.archive && (
        <footer className="h-9 flex-shrink-0 border-t border-border bg-surface flex items-center gap-4 px-4 text-xs text-text-secondary">
          {state.prep.status === 'running' ? (
            <span className="flex items-center gap-2 w-64">Preparing archive {state.prep.progress}% <span className="flex-1"><Progress value={state.prep.progress} /></span></span>
          ) : (
            <span>Archive ready</span>
          )}
          {running.map((r) => (
            <button key={r.id} onClick={() => push({ kind: 'activity' })} className="hover:text-text">
              {r.goal}: {r.status === 'held' ? 'waiting on a helper' : `${r.progress}%`}
            </button>
          ))}
          <span className="flex-1" />
          <span className="text-text-tertiary">{state.lastEvent}</span>
        </footer>
      )}

      {writeCount !== null && <WritebackPreview state={state} count={writeCount} dispatch={dispatch} onClose={() => setWriteCount(null)} />}
    </div>
  )
}

function panelTitle(p: Panel, state: ProtoState) {
  if (p.kind === 'photo') return state.photos.find((x) => x.key === p.key)?.filename ?? 'Photo'
  return { criteria: 'Criteria', helpers: 'AI helpers', activity: 'Activity', run: 'Request' }[p.kind]
}

function Chip({ label, active, dot, onClick }: { label: string; active: boolean; dot?: 'accent' | 'warning' | 'success'; onClick: () => void }) {
  const dotColor = { accent: 'var(--color-accent)', warning: 'var(--color-warning)', success: 'var(--color-success)' }
  return (
    <button
      onClick={onClick}
      className={`text-sm px-3 py-1 rounded-base border flex items-center gap-1.5 ${active ? 'border-accent text-accent bg-accent-light' : 'border-border text-text-secondary hover:bg-surface'}`}
    >
      {dot && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: dotColor[dot] }} />}
      {label}
    </button>
  )
}

function PanelBody({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-text">{title}</h3>
        <Button size="sm" variant="ghost" onClick={onClose}>Close</Button>
      </div>
      {children}
    </div>
  )
}

function RunPanel({
  state,
  dispatch,
  onClose,
  onFix,
  onStarted,
}: {
  state: ProtoState
  dispatch: Dispatch<Action>
  onClose: () => void
  onFix: () => void
  onStarted: () => void
}) {
  const req = state.requests.find((r) => r.status === 'held' || r.status === 'review')
  return (
    <PanelBody title="Run on these photos" onClose={onClose}>
      <dl className="text-sm space-y-2">
        <div><dt className="text-text-tertiary text-xs">Scope</dt><dd className="text-text">Street 3 · Oct 24 · 412 photos (the grid's filter)</dd></div>
        <div><dt className="text-text-tertiary text-xs">Criteria</dt><dd className="text-text">{state.profileName} v{state.profileVersion} · Forecast {state.forecastLevel}+</dd></div>
        <div><dt className="text-text-tertiary text-xs">What runs</dt><dd className="text-text">Set aside → describe → score</dd></div>
        <div><dt className="text-text-tertiary text-xs">Reused</dt><dd className="text-text">38 already checked under these criteria</dd></div>
      </dl>
      <div className="divide-y divide-border rounded-base border border-border px-3">
        {state.helpers.map((h) => <HelperRow key={h.id} helper={h} onFix={onFix} />)}
      </div>
      {!req && (
        <Button
          variant="primary"
          fullWidth
          onClick={() => dispatch({ type: 'startRequest', goal: 'Cull a new shoot', scope: 'Street 3 · Oct 24', scopeCount: 412, runs: ['Set aside', 'Describe', 'Score'] })}
        >
          Review this request
        </Button>
      )}
      {req?.status === 'held' && (
        <p className="text-sm text-warning">Waiting: set up the describing helper above. This request stays open underneath. <Proposed /></p>
      )}
      {req?.status === 'review' && (
        <Button
          variant="primary"
          fullWidth
          onClick={() => {
            dispatch({ type: 'runRequest', id: req.id })
            onStarted()
          }}
        >
          Start
        </Button>
      )}
    </PanelBody>
  )
}
