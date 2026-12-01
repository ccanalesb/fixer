// PROTOTYPE — throwaway. Model C: "Requests".
// Hierarchy: Home asks what you want to achieve and lists your work. Each
// request is a page of numbered steps (the welcome screen's step cards): which
// photos → what counts → who answers → review, then its results. Photos stays
// a place; criteria, helpers and settings sit behind "More".
// Continuity: the request is the context. A repair is one of its steps and
// finished work lands on the request's own results.
import { useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode } from 'react'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/badges/Badge'
import { Card } from '../../components/ui/Card/Card'
import { TabNav } from '../../components/ui/Tabs'
import { SettingRow } from '../../components/processing/SettingRow'
import {
  AppHeader,
  ArchiveChoice,
  CriteriaCards,
  DraftNotice,
  FilterRow,
  HelpersCard,
  PageMain,
  PageTitle,
  PhotoDetailModal,
  PhotoGrid,
  PrepCard,
  ProgressBar,
  Proposed,
  WorkCard,
  WritebackDialog,
  decisionTabs,
  filterPhotos,
  type DecisionFilter,
} from './shared'
import { counts, type Action, type ProtoState, type ScenarioId, type WorkRequest } from './state'

export const VARIANT_C_NAME = 'Requests: start from what you want'

type Step = 'scope' | 'criteria' | 'helpers' | 'review'
type Screen =
  | { s: 'home' }
  | { s: 'request'; id: string; step: Step }
  | { s: 'photos'; filter: DecisionFilter }
  | { s: 'criteria'; focus: 'profile' | 'forecast' | null }
  | { s: 'helpers' }
  | { s: 'settings' }

const GOALS = [
  { goal: 'Cull a new shoot', body: 'Set aside what isn’t worth your time; describe and score the rest.', runs: ['Set aside', 'Describe', 'Score'] },
  { goal: 'Find work worth showing', body: 'Strong photos you haven’t posted, by your perspectives.', runs: ['Score'] },
  { goal: 'Change what counts', body: 'Edit criteria, see which photos change, then decide.', runs: ['Set aside'] },
  { goal: 'Tidy bursts', body: 'Confirm near-duplicates and keep one frame per burst.', runs: ['Set aside'] },
  { goal: 'Understand my style', body: 'What recurs across your best work.', runs: ['Score'] },
]

function start(s: ScenarioId, state: ProtoState): Screen {
  if (s === 'overrule') return { s: 'photos', filter: 'set-aside' }
  if (s === 'repair' && state.requests[0]) return { s: 'request', id: state.requests[0].id, step: 'helpers' }
  return { s: 'home' }
}

export function VariantC({ state, dispatch, scenario }: { state: ProtoState; dispatch: Dispatch<Action>; scenario: ScenarioId }) {
  const [screen, setScreen] = useState<Screen>(start(scenario, state))
  const [awaiting, setAwaiting] = useState<Step | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const [writeCount, setWriteCount] = useState<number | null>(null)

  useEffect(() => {
    if (awaiting && state.requests[0]) {
      const r = state.requests[0]
      setScreen({ s: 'request', id: r.id, step: r.status === 'held' ? 'helpers' : awaiting })
      setAwaiting(null)
    }
  }, [awaiting, state.requests])

  // Scenario 5 starts inside a "Change what counts" request. The ref keeps
  // StrictMode's double effect from starting it twice.
  const started = useRef(false)
  useEffect(() => {
    if (scenario === 'criteria' && state.archive && !started.current) {
      started.current = true
      dispatch({ type: 'startRequest', goal: 'Change what counts', scope: 'Whole archive', scopeCount: state.archive.count, runs: ['Set aside'] })
      setAwaiting('criteria')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario])

  const startGoal = (g: (typeof GOALS)[number]) => {
    const shoot = g.goal === 'Cull a new shoot'
    dispatch({ type: 'startRequest', goal: g.goal, scope: shoot ? 'Street 3 · Oct 24' : 'Whole archive', scopeCount: shoot ? 412 : state.archive?.count ?? 0, runs: g.runs })
    setAwaiting(g.goal === 'Change what counts' ? 'criteria' : 'scope')
  }

  const req = screen.s === 'request' ? state.requests.find((r) => r.id === screen.id) : undefined
  const list = useMemo(() => {
    if (req?.status === 'done') return state.photos.filter((p) => req.changedKeys.includes(p.key))
    if (screen.s === 'photos') return filterPhotos(state, screen.filter)
    return state.photos
  }, [req, screen, state])
  const idx = list.findIndex((p) => p.key === openKey)
  const openPhoto = state.photos.find((p) => p.key === openKey)
  const helperIssue = state.helpers.some((h) => !h.ready)

  const nav = screen.s === 'home' || screen.s === 'request' ? 'home' : screen.s === 'photos' ? 'photos' : ''

  return (
    <div className="min-h-screen bg-bg">
      <AppHeader
        items={state.archive ? [{ id: 'home', label: 'Home' }, { id: 'photos', label: 'Photos' }] : []}
        active={nav}
        onNav={(id) => setScreen(id === 'home' ? { s: 'home' } : { s: 'photos', filter: 'all' })}
        right={
          state.archive ? (
            <div className="relative">
              <Button size="sm" onClick={() => setMenu(!menu)}>More{helperIssue ? ' · 1 to fix' : ''} ▾</Button>
              {menu && (
                <div className="absolute right-0 top-10 z-50 w-56 rounded-card border border-border bg-bg p-1.5 shadow-deep" onClick={() => setMenu(false)}>
                  {(
                    [
                      ['Criteria', { s: 'criteria', focus: null }],
                      ['AI helpers', { s: 'helpers' }],
                      ['Settings', { s: 'settings' }],
                    ] as [string, Screen][]
                  ).map(([label, sc]) => (
                    <button key={label} onClick={() => setScreen(sc)} className="w-full rounded-base px-3 py-1.5 text-left text-sm text-text hover:bg-surface">
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : undefined
        }
      />
      <PageMain>
        {!state.archive ? (
          <ArchiveChoice dispatch={dispatch} />
        ) : (
          <>
            {screen.s === 'home' && (
              <div className="space-y-10">
                <div>
                  <PageTitle title="What do you want to do?" subtitle={<>Each request shows its photos, criteria and helpers before anything runs.<Proposed /></>} />
                  {state.prep.status === 'running' && (
                    <div className="mb-6 max-w-2xl"><PrepCard state={state} /></div>
                  )}
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {GOALS.map((g) => (
                      <div key={g.goal} className="flex flex-col gap-2.5 rounded-card border border-border p-4 text-left">
                        <h4 className="text-base font-semibold text-text">{g.goal}</h4>
                        <p className="flex-1 text-sm text-text-secondary">{g.body}</p>
                        <Button variant="primary" className="w-full" onClick={() => startGoal(g)}>Start</Button>
                      </div>
                    ))}
                  </div>
                </div>
                <section>
                  <h2 className="text-card-title text-text mb-4">Your work</h2>
                  {state.requests.length === 0 && <p className="text-text-secondary">No requests yet.</p>}
                  <div className="space-y-4 max-w-3xl">
                    {state.requests.map((r) => (
                      <WorkCard key={r.id} r={r} onClick={() => setScreen({ s: 'request', id: r.id, step: r.status === 'held' ? 'helpers' : 'scope' })} />
                    ))}
                  </div>
                </section>
              </div>
            )}

            {screen.s === 'request' && req && (
              <RequestPage
                req={req}
                step={screen.step}
                state={state}
                dispatch={dispatch}
                setStep={(step) => setScreen({ s: 'request', id: req.id, step })}
                onOpen={setOpenKey}
                onWrite={setWriteCount}
              />
            )}

            {screen.s === 'photos' && <PhotosPage state={state} filter={screen.filter} setFilter={(f) => setScreen({ s: 'photos', filter: f })} onOpen={setOpenKey} />}

            {screen.s === 'criteria' && (
              <div className="max-w-3xl">
                <PageTitle title="Criteria" subtitle="Your saved criteria. To apply a change to photos, start “Change what counts” from Home." />
                <DraftNotice state={state} dispatch={dispatch} />
                <CriteriaCards state={state} dispatch={dispatch} focus={screen.focus} />
              </div>
            )}

            {screen.s === 'helpers' && (
              <div className="max-w-3xl">
                <PageTitle title="AI helpers" subtitle="Who answers each task, and whether it is ready." />
                <HelpersCard state={state} onFix={(h) => dispatch({ type: 'repairHelper', id: h.id })} />
              </div>
            )}

            {screen.s === 'settings' && (
              <div className="max-w-3xl">
                <PageTitle title="Settings" subtitle="The app and where your photos come from." />
                <Card padding="none">
                  <div className="divide-y divide-border">
                    <SettingRow name="Archive" description={`${state.archive.name} · ${state.archive.kind}`} control={<Button size="sm">Change…</Button>} />
                    <SettingRow name="Lightroom marks" description={state.writeback === 'allowed' ? 'Written after each request.' : 'Asked on each request’s results.'} control={<Button size="sm">Change</Button>} />
                    <SettingRow name="App" description="Version, updates, delete all data. Burst window (advanced)." control={null} />
                  </div>
                </Card>
              </div>
            )}
          </>
        )}
      </PageMain>

      {openPhoto && (
        <PhotoDetailModal
          state={state}
          photo={openPhoto}
          dispatch={dispatch}
          onClose={() => setOpenKey(null)}
          onPrev={idx > 0 ? () => setOpenKey(list[idx - 1].key) : undefined}
          onNext={idx >= 0 && idx < list.length - 1 ? () => setOpenKey(list[idx + 1].key) : undefined}
          onWhy={(t) => {
            setOpenKey(null)
            setScreen({ s: 'criteria', focus: t })
          }}
        />
      )}
      {writeCount !== null && <WritebackDialog state={state} count={writeCount} dispatch={dispatch} onClose={() => setWriteCount(null)} />}
    </div>
  )
}

/** FirstRunSetupScreen's step card. */
function StepCard({
  n,
  status,
  title,
  summary,
  onOpen,
  children,
}: {
  n: number
  status: 'active' | 'done' | 'locked' | 'error'
  title: string
  summary?: ReactNode
  onOpen?: () => void
  children?: ReactNode
}) {
  return (
    <div
      className={`flex gap-4 rounded-card border p-5 ${
        status === 'active'
          ? 'border-accent shadow-[0_0_0_3px_var(--color-accent-light)]'
          : status === 'error'
            ? 'border-error shadow-[0_0_0_3px_rgba(224,62,62,0.10)]'
            : status === 'locked'
              ? 'border-border opacity-50'
              : 'border-border'
      }`}
    >
      <div
        className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-sm font-bold ${
          status === 'active' ? 'bg-accent text-white' : status === 'error' ? 'bg-error text-white' : status === 'done' ? 'bg-success text-white' : 'bg-surface text-text'
        }`}
      >
        {status === 'done' ? '✓' : status === 'error' ? '!' : n}
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-semibold text-text">{title}</h3>
          {onOpen && status !== 'active' && (
            <button className="text-sm font-medium text-accent hover:underline" onClick={onOpen}>Change</button>
          )}
        </div>
        {status !== 'active' && summary && <p className="text-sm text-text-secondary">{summary}</p>}
        {status === 'active' && children}
      </div>
    </div>
  )
}

const ORDER: Step[] = ['scope', 'criteria', 'helpers', 'review']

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
  const [tab, setTab] = useState<DecisionFilter>('set-aside')
  const blocked = req.status === 'held'

  if (req.status === 'running') {
    return (
      <div className="max-w-3xl">
        <PageTitle title={req.goal} subtitle={`${req.scope} · ${req.scopeCount.toLocaleString()} photos`} />
        <Card>
          <ProgressBar value={req.progress} label="Setting aside, describing and scoring" />
          <p className="mt-3 text-sm text-text-secondary">You can leave; it stays on Home under “Your work”.</p>
          <div className="mt-3"><Button size="sm" onClick={() => dispatch({ type: 'finishRequest', id: req.id })}>(simulate finish)</Button></div>
        </Card>
      </div>
    )
  }

  if (req.status === 'done') {
    const photos = filterPhotos(state, tab, state.photos.filter((p) => req.changedKeys.includes(p.key)))
    return (
      <>
        <PageTitle
          title={req.goal}
          subtitle={<>{req.changed} photos decided under {req.criteria}<Proposed /></>}
          actions={<Button size="sm" variant="primary" onClick={() => onWrite(photos.length)}>Carry to {state.archive?.kind === 'folder' ? 'the files' : 'Lightroom'}…</Button>}
        />
        <TabNav tabs={[{ id: 'set-aside', label: 'Set aside' }, { id: 'kept', label: 'Kept' }]} activeTab={tab} onTabChange={(t) => setTab(t as DecisionFilter)} />
        <div className="mt-6"><PhotoGrid state={state} photos={photos} onOpen={onOpen} /></div>
      </>
    )
  }

  const pos = ORDER.indexOf(step)
  const statusOf = (s: Step): 'active' | 'done' | 'locked' | 'error' => {
    if (s === 'helpers' && blocked) return step === 'helpers' ? 'active' : 'error'
    if (s === step) return 'active'
    return ORDER.indexOf(s) < pos ? 'done' : 'locked'
  }
  const next = (s: Step) => <Button variant="primary" size="sm" onClick={() => setStep(s)}>Continue</Button>

  return (
    <div className="max-w-3xl">
      <PageTitle title={req.goal} subtitle="Nothing runs until you start it on the last step." />
      <div className="space-y-4">
        <StepCard n={1} status={statusOf('scope')} title="Which photos" summary={`${req.scope} · ${req.scopeCount.toLocaleString()} photos`} onOpen={() => setStep('scope')}>
          <p className="text-sm text-text-secondary">{req.scope} · {req.scopeCount.toLocaleString()} photos. 38 already checked under these criteria are reused.</p>
          <FilterRow />
          {next('criteria')}
        </StepCard>
        <StepCard n={2} status={statusOf('criteria')} title="What counts" summary={`${state.profileName} v${state.profileVersion} · Forecast ${state.forecastLevel}+`} onOpen={() => setStep('criteria')}>
          <DraftNotice state={state} dispatch={dispatch} />
          <CriteriaCards state={state} dispatch={dispatch} focus={req.goal === 'Change what counts' ? 'forecast' : null} />
          {next('helpers')}
        </StepCard>
        <StepCard
          n={3}
          status={statusOf('helpers')}
          title="Who answers"
          summary={blocked ? 'One helper is not set up.' : 'All helpers ready.'}
          onOpen={() => setStep('helpers')}
        >
          <HelpersCard state={state} onFix={(h) => dispatch({ type: 'repairHelper', id: h.id })} />
          {blocked ? (
            <p className="text-sm text-text-tertiary">Set it up here; the request waits on this step.<Proposed /></p>
          ) : (
            next('review')
          )}
        </StepCard>
        <StepCard n={4} status={statusOf('review')} title="Review and start">
          <div className="text-sm text-text-secondary space-y-1">
            <p>Runs: {req.runs.join(' → ')}</p>
            <p>{state.archive?.kind === 'folder' ? 'Files' : 'Lightroom'}: nothing is written; you decide on the results.</p>
          </div>
          <Button variant="primary" onClick={() => dispatch({ type: 'runRequest', id: req.id })}>Start</Button>
        </StepCard>
      </div>
      {blocked && step !== 'helpers' && (
        <p className="mt-4 text-sm"><Badge variant="warning">Waiting on step 3</Badge></p>
      )}
    </div>
  )
}

function PhotosPage({ state, filter, setFilter, onOpen }: { state: ProtoState; filter: DecisionFilter; setFilter: (f: DecisionFilter) => void; onOpen: (key: string) => void }) {
  const c = counts(state)
  return (
    <>
      <PageTitle title="Photos" subtitle={`${state.archive?.count.toLocaleString()} photos · ${state.archive?.kind}`} />
      <TabNav tabs={decisionTabs(state, c)} activeTab={filter} onTabChange={(t) => setFilter(t as DecisionFilter)} />
      <div className="mt-6">
        <FilterRow />
        <PhotoGrid state={state} photos={filterPhotos(state, filter)} onOpen={onOpen} />
      </div>
    </>
  )
}
