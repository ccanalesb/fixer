// PROTOTYPE — throwaway. Model B: "Photos stay on screen".
// Hierarchy: one main page — Photos (Rediscover is a second view of the same
// grid). Criteria, AI helpers, Activity and the photo itself open in a panel
// docked beside the grid, never in another page. Continuity: panels stack, so a
// repair opens on top of the request and closing it reveals the request; a
// criteria edit highlights the photos it would change in the grid behind it.
import { useMemo, useState, type Dispatch } from 'react'
import { Button } from '../../components/ui/Button'
import { TabNav } from '../../components/ui/Tabs'
import {
  AppHeader,
  ArchiveChoice,
  CriteriaCards,
  DraftNotice,
  FilterRow,
  HelpersCard,
  PageMain,
  PageTitle,
  PhotoDetailPanel,
  PhotoGrid,
  PrepCard,
  ProgressBar,
  Proposed,
  SidePanel,
  WorkCard,
  WritebackDialog,
  decisionTabs,
  filterPhotos,
  type DecisionFilter,
} from './shared'
import { counts, type Action, type ProtoState, type ScenarioId, type WorkRequest } from './state'

export const VARIANT_B_NAME = 'Photos stay: everything else opens beside them'

type Panel =
  | { kind: 'photo'; key: string }
  | { kind: 'criteria'; focus: 'profile' | 'forecast' | null }
  | { kind: 'helpers' }
  | { kind: 'activity' }
  | { kind: 'run' }

function start(s: ScenarioId): { panels: Panel[]; filter: DecisionFilter } {
  if (s === 'overrule') return { panels: [], filter: 'set-aside' }
  if (s === 'criteria') return { panels: [{ kind: 'criteria', focus: 'forecast' }], filter: 'set-aside' }
  if (s === 'repair') return { panels: [{ kind: 'run' }], filter: 'all' }
  if (s === 'returning') return { panels: [{ kind: 'activity' }], filter: 'all' }
  return { panels: [], filter: 'all' }
}

function title(p: Panel, state: ProtoState) {
  if (p.kind === 'photo') return state.photos.find((x) => x.key === p.key)?.filename ?? 'Photo'
  return { criteria: 'Criteria', helpers: 'AI helpers', activity: 'Activity', run: 'Run on these photos' }[p.kind]
}

export function VariantB({ state, dispatch, scenario }: { state: ProtoState; dispatch: Dispatch<Action>; scenario: ScenarioId }) {
  const [panels, setPanels] = useState<Panel[]>(start(scenario).panels)
  const [filter, setFilter] = useState<DecisionFilter>(start(scenario).filter)
  const [view, setView] = useState<'photos' | 'rediscover'>('photos')
  const [fromRequest, setFromRequest] = useState<WorkRequest | null>(null)
  const [writeCount, setWriteCount] = useState<number | null>(null)

  const open = (p: Panel, onTop = false) =>
    setPanels((ps) => (onTop ? [...ps.filter((x) => x.kind !== p.kind), p] : [p]))
  const pop = () => setPanels((ps) => ps.slice(0, -1))
  const top = panels[panels.length - 1]

  const c = counts(state)
  const active = state.requests.filter((r) => r.status === 'running' || r.status === 'held')
  const helperIssue = state.helpers.some((h) => !h.ready)

  const visible = useMemo(() => {
    let base = fromRequest ? state.photos.filter((p) => fromRequest.changedKeys.includes(p.key)) : state.photos
    if (view === 'rediscover') base = [...base].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 12)
    return filterPhotos(state, filter, base)
  }, [state, filter, view, fromRequest])

  // A criteria edit shows, in the grid, the set-aside photos it would keep.
  const flips = useMemo(() => {
    if (!state.draft) return undefined
    const setAside = state.photos.filter((p) => state.decisions[p.key] === 'set-aside')
    const share = Math.min(1, state.draft.affected / Math.max(1, c.setAside))
    return new Set(setAside.slice(0, Math.ceil(setAside.length * share)).map((p) => p.key))
  }, [state.draft, state.photos, state.decisions, c.setAside])

  const photoPanel = top?.kind === 'photo' ? top : undefined
  const idx = photoPanel ? visible.findIndex((p) => p.key === photoPanel.key) : -1
  const openPhoto = photoPanel ? state.photos.find((p) => p.key === photoPanel.key) : undefined
  const replacePhoto = (key: string) => setPanels((ps) => [...ps.slice(0, -1), { kind: 'photo', key }])

  const headerButtons = state.archive ? (
    <>
      <Button size="sm" variant={top?.kind === 'criteria' ? 'primary' : 'secondary'} onClick={() => open({ kind: 'criteria', focus: null })}>
        Criteria{state.draft ? ' · edited' : ''}
      </Button>
      <Button size="sm" variant={top?.kind === 'helpers' ? 'primary' : 'secondary'} onClick={() => open({ kind: 'helpers' })}>
        AI helpers{helperIssue ? ' · 1 missing' : ''}
      </Button>
      <Button size="sm" variant={top?.kind === 'activity' ? 'primary' : 'secondary'} onClick={() => open({ kind: 'activity' })}>
        Activity{active.length ? ` · ${active.length}` : ''}
      </Button>
    </>
  ) : null

  return (
    <div className="min-h-screen bg-bg">
      <AppHeader
        items={state.archive ? [{ id: 'photos', label: 'Photos' }, { id: 'rediscover', label: 'Rediscover' }] : []}
        active={view}
        onNav={(id) => setView(id as 'photos' | 'rediscover')}
        right={headerButtons}
      />
      <div className={top ? 'pr-[440px]' : ''}>
        <PageMain>
          {!state.archive ? (
            <ArchiveChoice dispatch={dispatch} />
          ) : (
            <>
              <PageTitle
                title={view === 'photos' ? 'Photos' : 'Rediscover'}
                subtitle={
                  fromRequest
                    ? `${fromRequest.changed} photos decided by “${fromRequest.goal}”`
                    : view === 'photos'
                      ? `${state.archive.count.toLocaleString()} photos · ${state.archive.kind}`
                      : 'Strong work you have not posted, ranked by your perspectives'
                }
                actions={
                  view === 'photos' ? (
                    <>
                      <Button size="sm" onClick={() => setWriteCount(c.setAside)}>Write marks…</Button>
                      <Button size="sm" variant="primary" onClick={() => open({ kind: 'run' })}>Run on these photos…</Button>
                    </>
                  ) : undefined
                }
              />
              {/* Background work is a line on the page, not a place to go. */}
              {(state.prep.status === 'running' || active.length > 0) && (
                <button onClick={() => open({ kind: 'activity' })} className="mb-6 block w-full max-w-md text-left">
                  {state.prep.status === 'running' && <ProgressBar value={state.prep.progress} label="Preparing your archive" />}
                  {active.map((r) => (
                    <p key={r.id} className="mt-1 text-sm text-text-secondary">
                      {r.goal}: {r.status === 'held' ? <span className="text-warning">waiting on a helper</span> : `${r.progress}%`}
                    </p>
                  ))}
                </button>
              )}
              {fromRequest && (
                <p className="mb-4 text-sm">
                  <button className="font-medium text-accent hover:underline" onClick={() => setFromRequest(null)}>✕ Show all photos</button>
                </p>
              )}
              {view === 'rediscover' ? (
                <TabNav tabs={[{ id: 'all', label: 'Worth showing' }, { id: 'style', label: 'Your style' }]} activeTab="all" onTabChange={() => {}} />
              ) : (
                <TabNav tabs={[...decisionTabs(state, c), { id: 'bursts', label: 'Bursts' }]} activeTab={filter} onTabChange={(t) => setFilter(t as DecisionFilter)} />
              )}
              <div className="mt-6">
                {view === 'photos' && <FilterRow />}
                {flips && <p className="mb-4 text-sm text-accent">Outlined: photos this change would keep.<Proposed /></p>}
                <PhotoGrid state={state} photos={visible} highlight={flips ?? (photoPanel ? new Set([photoPanel.key]) : undefined)} onOpen={(key) => open({ kind: 'photo', key })} />
              </div>
            </>
          )}
        </PageMain>
      </div>

      {top && (
        <SidePanel
          title={title(top, state)}
          crumbs={
            panels.length > 1 ? (
              <>
                {panels.slice(0, -1).map((p, i) => (
                  <span key={i}>
                    <button className="hover:text-text hover:underline" onClick={() => setPanels(panels.slice(0, i + 1))}>{title(p, state)}</button>
                    {' › '}
                  </span>
                ))}
                <Proposed />
              </>
            ) : undefined
          }
          onClose={pop}
        >
          {top.kind === 'photo' && openPhoto && (
            <PhotoDetailPanel
              state={state}
              photo={openPhoto}
              dispatch={dispatch}
              onPrev={idx > 0 ? () => replacePhoto(visible[idx - 1].key) : undefined}
              onNext={idx >= 0 && idx < visible.length - 1 ? () => replacePhoto(visible[idx + 1].key) : undefined}
              onWhy={(t) => open({ kind: 'criteria', focus: t }, true)}
            />
          )}
          {top.kind === 'criteria' && (
            <>
              <DraftNotice state={state} dispatch={dispatch} />
              <CriteriaCards state={state} dispatch={dispatch} focus={top.focus} />
            </>
          )}
          {top.kind === 'helpers' && (
            <>
              <HelpersCard
                state={state}
                onFix={(h) => {
                  dispatch({ type: 'repairHelper', id: h.id })
                  if (panels.length > 1) pop()
                }}
              />
              <p className="text-sm text-text-tertiary">Connections, models on this computer and fallback order: advanced.</p>
            </>
          )}
          {top.kind === 'activity' && (
            <>
              <PrepCard state={state} />
              {state.requests.length === 0 && state.prep.status !== 'running' && <p className="text-text-secondary">Nothing has run yet.</p>}
              {state.requests.map((r) => (
                <WorkCard
                  key={r.id}
                  r={r}
                  actions={
                    <>
                      {r.status === 'held' && <Button size="sm" variant="primary" onClick={() => open({ kind: 'run' })}>Open request</Button>}
                      {r.status === 'running' && <Button size="sm" onClick={() => dispatch({ type: 'finishRequest', id: r.id })}>(simulate finish)</Button>}
                      {r.status === 'done' && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => {
                            setFromRequest(r)
                            setView('photos')
                            setFilter('all')
                          }}
                        >
                          Show its {r.changed} photos in the grid
                        </Button>
                      )}
                      {r.status === 'done' && <Proposed />}
                    </>
                  }
                />
              ))}
            </>
          )}
          {top.kind === 'run' && <RunPanel state={state} dispatch={dispatch} onFix={() => open({ kind: 'helpers' }, true)} onStarted={() => setPanels([{ kind: 'activity' }])} />}
        </SidePanel>
      )}

      {writeCount !== null && <WritebackDialog state={state} count={writeCount} dispatch={dispatch} onClose={() => setWriteCount(null)} />}
    </div>
  )
}

function RunPanel({ state, dispatch, onFix, onStarted }: { state: ProtoState; dispatch: Dispatch<Action>; onFix: () => void; onStarted: () => void }) {
  const req = state.requests.find((r) => r.status === 'held' || r.status === 'review')
  return (
    <div className="space-y-3 text-sm text-text-secondary">
      <p><span className="text-text-tertiary">Photos:</span> <span className="text-text">the grid's filter · Street 3 · 412</span></p>
      <p><span className="text-text-tertiary">Criteria:</span> <span className="text-text">{state.profileName} v{state.profileVersion} · Forecast {state.forecastLevel}+</span></p>
      <p><span className="text-text-tertiary">Runs:</span> <span className="text-text">set aside → describe → score · 38 already checked are reused</span></p>
      {!req && (
        <Button
          variant="primary"
          size="sm"
          onClick={() => dispatch({ type: 'startRequest', goal: 'Cull a new shoot', scope: 'Street 3 · Oct 24', scopeCount: 412, runs: ['Set aside', 'Describe', 'Score'] })}
        >
          Continue
        </Button>
      )}
      {req?.status === 'held' && (
        <>
          <p className="text-warning">One helper isn't set up. It opens on top of this request; closing it brings you back here.<Proposed /></p>
          <Button variant="primary" size="sm" onClick={onFix}>Set up the helper</Button>
        </>
      )}
      {req?.status === 'review' && (
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            dispatch({ type: 'runRequest', id: req.id })
            onStarted()
          }}
        >
          Start
        </Button>
      )}
    </div>
  )
}
