// PROTOTYPE — throwaway. Model C: "Requests".
// Hierarchy: Home asks what you want to achieve; each request is its own page
// that walks scope → criteria → helpers → review → results. The library,
// criteria, helpers and settings are secondary places behind a menu.
// Continuity: the request IS the context — a repair is a step inside it, and
// its results page is where finished work lands.
import { useEffect, useMemo, useRef, useState, type Dispatch } from 'react'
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

export const VARIANT_C_NAME = 'Requests — start from what you want'

type Step = 'scope' | 'criteria' | 'helpers' | 'review'
type Screen =
  | { s: 'home' }
  | { s: 'request'; id: string; step: Step }
  | { s: 'photos'; filter: Decision | 'all' }
  | { s: 'library'; focus: 'profile' | 'forecast' | null }
  | { s: 'helpers' }
  | { s: 'settings' }

const GOALS = [
  { goal: 'Cull a new shoot', blurb: 'Set aside what isn\'t worth your time, describe and score the rest.', runs: ['Set aside', 'Describe', 'Score'] },
  { goal: 'Find work worth showing', blurb: 'Strong photos you haven\'t posted, by your perspectives.', runs: ['Score'] },
  { goal: 'Change what counts', blurb: 'Edit criteria, see which photos change, then decide.', runs: ['Set aside'] },
  { goal: 'Tidy bursts', blurb: 'Confirm near-duplicates and pick one frame per burst.', runs: ['Set aside'] },
  { goal: 'Understand my style', blurb: 'What recurs across your best work.', runs: ['Score'] },
]

function startFor(s: ScenarioId, state: ProtoState): Screen {
  if (s === 'overrule') return { s: 'photos', filter: 'set-aside' }
  if (s === 'repair' && state.requests[0]) return { s: 'request', id: state.requests[0].id, step: 'helpers' }
  return { s: 'home' }
}

export function VariantC({ state, dispatch, scenario }: { state: ProtoState; dispatch: Dispatch<Action>; scenario: ScenarioId }) {
  const [screen, setScreen] = useState<Screen>(startFor(scenario, state))
  const [awaitingNew, setAwaitingNew] = useState<Step | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const [writeCount, setWriteCount] = useState<number | null>(null)

  useEffect(() => {
    if (awaitingNew && state.requests[0]) {
      setScreen({ s: 'request', id: state.requests[0].id, step: state.requests[0].status === 'held' ? 'helpers' : awaitingNew })
      setAwaitingNew(null)
    }
  }, [awaitingNew, state.requests])

  // Scenario 5 starts inside a "Change what counts" request. The ref keeps
  // StrictMode's double effect from starting it twice.
  const started = useRef(false)
  useEffect(() => {
    if (scenario === 'criteria' && state.archive && !started.current) {
      started.current = true
      dispatch({ type: 'startRequest', goal: 'Change what counts', scope: 'Whole archive', scopeCount: state.archive.count, runs: ['Set aside'] })
      setAwaitingNew('criteria')
    }
  }, [scenario])

  const startGoal = (g: (typeof GOALS)[number]) => {
    const scope = g.goal === 'Cull a new shoot' ? 'Street 3 · Oct 24' : 'Whole archive'
    const n = g.goal === 'Cull a new shoot' ? 412 : state.archive?.count ?? 0
    dispatch({ type: 'startRequest', goal: g.goal, scope, scopeCount: n, runs: g.runs })
    setAwaitingNew(g.goal === 'Change what counts' ? 'criteria' : 'scope')
  }

  const req = screen.s === 'request' ? state.requests.find((r) => r.id === screen.id) : undefined
  const listForSheet = useMemo(() => {
    if (req?.status === 'done') return state.photos.filter((p) => req.changedKeys.includes(p.key))
    if (screen.s === 'photos') {
      const f = screen.filter
      return f === 'all' ? state.photos : state.photos.filter((p) => (f === 'kept' ? ['kept', 'kept-by-you'].includes(state.decisions[p.key]) : state.decisions[p.key] === f))
    }
    return state.photos
  }, [req, screen, state.photos, state.decisions])
  const openIdx = listForSheet.findIndex((p) => p.key === openKey)
  const openPhoto = state.photos.find((p) => p.key === openKey)

  return (
    <div className="min-h-screen bg-bg">
      <header className="sticky top-0 z-30 bg-bg border-b border-border">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center gap-4">
          <button onClick={() => setScreen({ s: 'home' })} className="font-semibold text-text">Fixer</button>
          {req && (
            <span className="text-sm text-text-tertiary">
              › <span className="text-text">{req.goal}</span> · {req.scope}
            </span>
          )}
          <div className="flex-1" />
          {state.archive && (
            <>
              <Button size="sm" variant="ghost" onClick={() => setScreen({ s: 'photos', filter: 'all' })}>All photos</Button>
              <div className="relative">
                <Button size="sm" variant="ghost" onClick={() => setMenu(!menu)}>
                  More ▾ {state.helpers.some((h) => !h.ready) && <span className="ml-1 inline-block w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--color-warning)' }} />}
                </Button>
                {menu && (
                  <div className="absolute right-0 top-9 w-56 bg-bg border border-border rounded-card shadow-deep p-1.5 text-sm" onClick={() => setMenu(false)}>
                    <MenuItem onClick={() => setScreen({ s: 'library', focus: null })}>Criteria library</MenuItem>
                    <MenuItem onClick={() => setScreen({ s: 'helpers' })}>AI helpers</MenuItem>
                    <MenuItem onClick={() => setScreen({ s: 'settings' })}>Settings</MenuItem>
                  </div>
                )}
              </div>
            </>
          )}
          <ThemeToggle />
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">
        {screen.s === 'home' && (
          !state.archive ? (
            <ArchiveChoice dispatch={dispatch} />
          ) : (
            <div className="space-y-8">
              {state.prep.status === 'running' && (
                <div className="rounded-card border border-border p-4 space-y-2 max-w-2xl">
                  <div className="text-sm font-semibold text-text">Bringing in your archive · {state.prep.progress}%</div>
                  <Progress value={state.prep.progress} />
                  <p className="text-xs text-text-tertiary">You can start a request now; it runs on photos as they become ready.</p>
                </div>
              )}
              <section>
                <h1 className="text-subsection text-text mb-1">What do you want to do?</h1>
                <p className="text-sm text-text-tertiary mb-4">Each request shows its scope, criteria and helpers before anything runs. <Proposed /></p>
                <div className="grid md:grid-cols-3 gap-3">
                  {GOALS.map((g) => (
                    <button key={g.goal} onClick={() => startGoal(g)} className="text-left rounded-card border border-border p-4 hover:border-accent hover:shadow-card">
                      <div className="font-semibold text-text">{g.goal}</div>
                      <div className="text-xs text-text-tertiary mt-1">{g.blurb}</div>
                    </button>
                  ))}
                </div>
              </section>
              <section>
                <h2 className="text-base font-semibold text-text mb-2">Your work</h2>
                {state.requests.length === 0 && <p className="text-sm text-text-secondary">No requests yet.</p>}
                <div className="divide-y divide-border rounded-card border border-border">
                  {state.requests.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => setScreen({ s: 'request', id: r.id, step: r.status === 'held' ? 'helpers' : 'scope' })}
                      className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface"
                    >
                      <div>
                        <div className="text-sm font-semibold text-text">{r.goal}</div>
                        <div className="text-xs text-text-tertiary">{r.scope} · {r.scopeCount.toLocaleString()} photos</div>
                      </div>
                      <div className="flex items-center gap-3 w-56 justify-end">
                        {r.status === 'running' && <span className="w-24"><Progress value={r.progress} /></span>}
                        <Badge variant={r.status === 'done' ? 'success' : r.status === 'held' ? 'warning' : 'accent'}>
                          {{ review: 'Draft', held: 'Needs a helper', running: 'Running', done: `${r.changed} photos decided` }[r.status]}
                        </Badge>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )
        )}

        {screen.s === 'request' && req && (
          <RequestPage
            req={req}
            step={screen.step}
            state={state}
            dispatch={dispatch}
            setStep={(step) => setScreen({ s: 'request', id: req.id, step })}
            onOpen={setOpenKey}
            onWrite={(n) => setWriteCount(n)}
          />
        )}

        {screen.s === 'photos' && (
          <PhotosPage state={state} filter={screen.filter} setFilter={(f) => setScreen({ s: 'photos', filter: f })} onOpen={setOpenKey} />
        )}

        {screen.s === 'library' && (
          <div className="max-w-2xl space-y-4">
            <h1 className="text-subsection text-text">Criteria library</h1>
            <p className="text-sm text-text-tertiary">Saved criteria. To apply a change to photos, start a “Change what counts” request.</p>
            <DraftBar state={state} dispatch={dispatch} />
            <CriteriaFields state={state} dispatch={dispatch} focus={screen.focus} />
          </div>
        )}

        {screen.s === 'helpers' && (
          <div className="max-w-2xl space-y-4">
            <h1 className="text-subsection text-text">AI helpers</h1>
            <div className="divide-y divide-border rounded-card border border-border px-4">
              {state.helpers.map((h) => <HelperRow key={h.id} helper={h} onFix={() => dispatch({ type: 'repairHelper', id: h.id })} />)}
            </div>
            <p className="text-xs text-text-tertiary">Advanced: connections, models on this computer, fallback order.</p>
          </div>
        )}

        {screen.s === 'settings' && (
          <div className="max-w-2xl space-y-3 text-sm text-text-secondary">
            <h1 className="text-subsection text-text">Settings</h1>
            <div className="rounded-card border border-border p-4">Archive: {state.archive?.name} · {state.archive?.kind}</div>
            <div className="rounded-card border border-border p-4">Lightroom marks: {state.writeback === 'allowed' ? 'allowed' : 'ask in each request'}</div>
            <div className="rounded-card border border-border p-4">App, updates, delete data. Advanced: burst window.</div>
          </div>
        )}
      </main>

      {openPhoto && (
        <PhotoSheet
          state={state}
          photo={openPhoto}
          dispatch={dispatch}
          onClose={() => setOpenKey(null)}
          onPrev={openIdx > 0 ? () => setOpenKey(listForSheet[openIdx - 1].key) : undefined}
          onNext={openIdx >= 0 && openIdx < listForSheet.length - 1 ? () => setOpenKey(listForSheet[openIdx + 1].key) : undefined}
          onWhy={(t) => {
            setOpenKey(null)
            setScreen({ s: 'library', focus: t })
          }}
        />
      )}
      {writeCount !== null && <WritebackPreview state={state} count={writeCount} dispatch={dispatch} onClose={() => setWriteCount(null)} />}
    </div>
  )
}

function MenuItem({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="w-full text-left px-2.5 py-1.5 rounded hover:bg-surface text-text">
      {children}
    </button>
  )
}

const STEPS: { id: Step; label: string }[] = [
  { id: 'scope', label: 'Which photos' },
  { id: 'criteria', label: 'What counts' },
  { id: 'helpers', label: 'Who answers' },
  { id: 'review', label: 'Review' },
]

function RequestPage({
  req,
  step,
  state,
  dispatch,
  setStep,
  onOpen,
  onWrite,
}: {
  req: WorkRequest
  step: Step
  state: ProtoState
  dispatch: Dispatch<Action>
  setStep: (s: Step) => void
  onOpen: (key: string) => void
  onWrite: (n: number) => void
}) {
  const [tab, setTab] = useState<'kept' | 'set-aside'>('set-aside')

  if (req.status === 'running') {
    return (
      <div className="max-w-2xl space-y-4">
        <h1 className="text-subsection text-text">{req.goal}</h1>
        <p className="text-sm text-text-tertiary">{req.scope} · {req.scopeCount.toLocaleString()} photos · {req.criteria}</p>
        <Progress value={req.progress} />
        <p className="text-sm text-text-secondary">You can leave; this request stays on Home under “Your work”.</p>
        <Button size="sm" onClick={() => dispatch({ type: 'finishRequest', id: req.id })}>(simulate finish)</Button>
      </div>
    )
  }

  if (req.status === 'done') {
    const photos = state.photos.filter((p) => req.changedKeys.includes(p.key))
    const shown = photos.filter((p) => {
      const d = state.decisions[p.key]
      return tab === 'kept' ? d === 'kept' || d === 'kept-by-you' : d !== 'kept' && d !== 'kept-by-you'
    })
    return (
      <div className="space-y-4">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-subsection text-text">{req.goal} · results</h1>
            <p className="text-sm text-text-tertiary">{req.changed} photos decided under {req.criteria}. <Proposed /></p>
          </div>
          <Button size="sm" variant="primary" onClick={() => onWrite(shown.length)}>Carry to {state.archive?.kind === 'folder' ? 'the files' : 'Lightroom'}…</Button>
        </div>
        <div className="flex gap-1.5 text-sm">
          {(['set-aside', 'kept'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`px-3 py-1 rounded-full border ${tab === t ? 'border-accent text-accent bg-accent-light' : 'border-border text-text-secondary'}`}>
              {t === 'kept' ? 'Kept' : 'Set aside'}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {shown.map((p) => <PhotoTile key={p.key} photo={p} decision={state.decisions[p.key]} onOpen={() => onOpen(p.key)} />)}
        </div>
      </div>
    )
  }

  const blocked = req.status === 'held'
  return (
    <div className="grid grid-cols-[200px_1fr] gap-8">
      <ol className="space-y-1 text-sm">
        {STEPS.map((s, i) => (
          <li key={s.id}>
            <button
              onClick={() => setStep(s.id)}
              className={`w-full text-left px-3 py-2 rounded-base flex items-center gap-2 ${step === s.id ? 'bg-surface text-text font-semibold' : 'text-text-secondary hover:bg-surface'}`}
            >
              <span className="w-5 h-5 rounded-full border border-border text-[11px] flex items-center justify-center">{i + 1}</span>
              {s.label}
              {s.id === 'helpers' && blocked && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--color-warning)' }} />}
              {s.id === 'criteria' && state.draft && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--color-accent)' }} />}
            </button>
          </li>
        ))}
      </ol>
      <div className="max-w-2xl space-y-4">
        <h1 className="text-subsection text-text">{req.goal}</h1>
        {step === 'scope' && (
          <>
            <p className="text-sm text-text-secondary">Which photos should this request look at?</p>
            <div className="rounded-card border border-border p-4 text-sm space-y-1">
              <div className="text-text font-semibold">{req.scope}</div>
              <div className="text-text-tertiary">{req.scopeCount.toLocaleString()} photos · 38 already checked under these criteria will be reused</div>
              <div className="text-text-tertiary text-xs">Change: folder, date range, rating, keyword…</div>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {state.photos.slice(0, 12).map((p) => <PhotoTile key={p.key} photo={p} compact onOpen={() => onOpen(p.key)} />)}
            </div>
            <Button variant="primary" onClick={() => setStep('criteria')}>Next: what counts</Button>
          </>
        )}
        {step === 'criteria' && (
          <>
            <p className="text-sm text-text-secondary">These criteria decide this request. Edits here can also be saved for next time.</p>
            <DraftBar state={state} dispatch={dispatch} />
            <CriteriaFields state={state} dispatch={dispatch} focus={req.goal === 'Change what counts' ? 'forecast' : null} />
            <Button variant="primary" onClick={() => setStep('helpers')}>Next: who answers</Button>
          </>
        )}
        {step === 'helpers' && (
          <>
            <p className="text-sm text-text-secondary">The helpers this request needs. {blocked && 'Set up the missing one here; the request waits for you.'}</p>
            <div className="divide-y divide-border rounded-card border border-border px-4">
              {state.helpers.map((h) => <HelperRow key={h.id} helper={h} onFix={() => dispatch({ type: 'repairHelper', id: h.id })} />)}
            </div>
            {blocked ? (
              <p className="text-xs text-text-tertiary">The repair is a step of the request, not a trip elsewhere. <Proposed /></p>
            ) : (
              <Button variant="primary" onClick={() => setStep('review')}>Next: review</Button>
            )}
          </>
        )}
        {step === 'review' && (
          <>
            <div className="rounded-card border border-border p-4 text-sm space-y-1.5">
              <div><span className="text-text-tertiary">Photos:</span> <span className="text-text">{req.scope} · {req.scopeCount.toLocaleString()}</span></div>
              <div><span className="text-text-tertiary">Criteria:</span> <span className="text-text">{req.criteria}</span></div>
              <div><span className="text-text-tertiary">Runs:</span> <span className="text-text">{req.runs.join(' → ')}</span></div>
              <div><span className="text-text-tertiary">Helpers:</span> <span className="text-text">{state.helpers.every((h) => h.ready) ? 'all ready' : 'one missing'}</span></div>
              <div>
                <span className="text-text-tertiary">{state.archive?.kind === 'folder' ? 'Files' : 'Lightroom'}:</span>{' '}
                <span className="text-text">{state.writeback === 'allowed' ? 'marks written after the run' : 'nothing written; you decide on the results page'}</span>
              </div>
            </div>
            <Button variant="primary" onClick={() => dispatch({ type: 'runRequest', id: req.id })}>Start</Button>
          </>
        )}
      </div>
    </div>
  )
}

function PhotosPage({
  state,
  filter,
  setFilter,
  onOpen,
}: {
  state: ProtoState
  filter: Decision | 'all'
  setFilter: (f: Decision | 'all') => void
  onOpen: (key: string) => void
}) {
  const c = counts(state)
  const list = filter === 'all' ? state.photos : state.photos.filter((p) => (filter === 'kept' ? ['kept', 'kept-by-you'].includes(state.decisions[p.key]) : state.decisions[p.key] === filter))
  return (
    <div className="space-y-4">
      <h1 className="text-subsection text-text">All photos</h1>
      <div className="flex gap-1.5 text-sm">
        {(
          [
            ['all', 'All'],
            ['kept', `Kept · ${c.kept.toLocaleString()}`],
            ['set-aside', `Set aside · ${c.setAside.toLocaleString()}`],
            ['unchecked', `Not checked yet · ${c.unchecked.toLocaleString()}`],
          ] as [Decision | 'all', string][]
        ).map(([f, label]) => (
          <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1 rounded-full border ${filter === f ? 'border-accent text-accent bg-accent-light' : 'border-border text-text-secondary'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
        {list.map((p) => <PhotoTile key={p.key} photo={p} decision={state.decisions[p.key]} onOpen={() => onOpen(p.key)} />)}
      </div>
    </div>
  )
}
