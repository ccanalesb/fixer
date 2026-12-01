// PROTOTYPE — throwaway. Model A: "Places".
// Hierarchy: the header's pills become the six goals (Photos, Criteria, AI
// helpers, Activity, Rediscover, Settings), each a full page. Entry point: the
// place you pick. Continuity: a notice under the header carries a request
// across a repair detour; finished work opens Photos already filtered to it.
import { useMemo, useState, type Dispatch } from 'react'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/badges/Badge'
import { Card } from '../../components/ui/Card/Card'
import { TabNav } from '../../components/ui/Tabs'
import { SettingRow } from '../../components/processing/SettingRow'
import {
  AppHeader,
  ArchiveChoice,
  CriteriaCards,
  Dialog,
  DraftNotice,
  FilterRow,
  HelpersCard,
  PageMain,
  PageTitle,
  PhotoDetailModal,
  PhotoGrid,
  PrepCard,
  Proposed,
  TopNotice,
  WorkCard,
  WritebackDialog,
  decisionTabs,
  filterPhotos,
  type DecisionFilter,
} from './shared'
import { counts, type Action, type ProtoState, type ScenarioId, type WorkRequest } from './state'

export const VARIANT_A_NAME = 'Places: one page per goal'

type Place = 'photos' | 'criteria' | 'helpers' | 'activity' | 'rediscover' | 'settings'

function start(s: ScenarioId): { place: Place; filter: DecisionFilter } {
  if (s === 'overrule') return { place: 'photos', filter: 'set-aside' }
  if (s === 'criteria') return { place: 'criteria', filter: 'all' }
  if (s === 'repair' || s === 'returning') return { place: 'activity', filter: 'all' }
  return { place: 'photos', filter: 'all' }
}

export function VariantA({ state, dispatch, scenario }: { state: ProtoState; dispatch: Dispatch<Action>; scenario: ScenarioId }) {
  const [place, setPlace] = useState<Place>(start(scenario).place)
  const [filter, setFilter] = useState<DecisionFilter>(start(scenario).filter)
  const [fromRequest, setFromRequest] = useState<WorkRequest | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [criteriaTab, setCriteriaTab] = useState<'profile' | 'forecast' | 'lenses'>(scenario === 'criteria' ? 'forecast' : 'profile')
  const [returnTo, setReturnTo] = useState<{ id: string; from: Place; reopenSheet: boolean } | null>(null)
  const [runOpen, setRunOpen] = useState(false)
  const [writeCount, setWriteCount] = useState<number | null>(null)
  const [pendingNav, setPendingNav] = useState<Place | null>(null)
  const [rediscoverTab, setRediscoverTab] = useState('worth')

  const go = (p: string) => {
    if (place === 'criteria' && state.draft && p !== 'criteria') return setPendingNav(p as Place)
    setPlace(p as Place)
  }

  const c = counts(state)
  const active = state.requests.filter((r) => r.status === 'running' || r.status === 'held').length
  const finished = state.requests.filter((r) => r.status === 'done').length

  const visible = useMemo(() => {
    const base = fromRequest ? state.photos.filter((p) => fromRequest.changedKeys.includes(p.key)) : state.photos
    return filterPhotos(state, filter, base)
  }, [state, filter, fromRequest])
  const idx = visible.findIndex((p) => p.key === openKey)
  const openPhoto = state.photos.find((p) => p.key === openKey)

  const pill = (n: number, tone: 'accent' | 'success' | 'warning') => <Badge variant={tone} className="!px-1.5 !py-0">{n}</Badge>
  const items = [
    { id: 'photos', label: 'Photos' },
    { id: 'criteria', label: 'Criteria', badge: state.draft ? pill(1, 'accent') : undefined },
    { id: 'helpers', label: 'AI helpers', badge: state.helpers.some((h) => !h.ready) ? pill(1, 'warning') : undefined },
    { id: 'activity', label: 'Activity', badge: active || finished ? pill(active || finished, active ? 'accent' : 'success') : undefined },
    { id: 'rediscover', label: 'Rediscover' },
    { id: 'settings', label: 'Settings' },
  ]

  return (
    <div className="min-h-screen bg-bg">
      <AppHeader items={state.archive ? items : []} active={place} onNav={go} />
      {returnTo && (
        <TopNotice
          action={
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setPlace(returnTo.from)
                setRunOpen(returnTo.reopenSheet)
                setReturnTo(null)
              }}
            >
              ← Back to your request
            </Button>
          }
        >
          Your request “{state.requests.find((r) => r.id === returnTo.id)?.goal}” is kept while you fix this.<Proposed />
        </TopNotice>
      )}
      <PageMain>
        {!state.archive ? (
          <ArchiveChoice dispatch={dispatch} />
        ) : (
          <>
            {place === 'photos' && (
              <>
                <PageTitle
                  title="Photos"
                  subtitle={
                    fromRequest
                      ? `${fromRequest.changed} photos decided by “${fromRequest.goal}” · ${fromRequest.scope}`
                      : `${state.archive.count.toLocaleString()} photos · ${state.archive.kind}`
                  }
                  actions={
                    <>
                      <Button size="sm" onClick={() => setWriteCount(c.setAside)}>Write marks…</Button>
                      <Button size="sm" variant="primary" onClick={() => setRunOpen(true)}>Run on these photos…</Button>
                    </>
                  }
                />
                {fromRequest && (
                  <p className="mb-4 text-sm">
                    <button className="font-medium text-accent hover:underline" onClick={() => setFromRequest(null)}>
                      ✕ Show all photos
                    </button>
                  </p>
                )}
                {state.prep.status === 'running' && (
                  <p className="mb-4 text-xs text-text-tertiary">
                    Fixer is still preparing your archive.{' '}
                    <button className="font-medium text-accent hover:underline" onClick={() => setPlace('activity')}>See progress</button>
                  </p>
                )}
                <TabNav tabs={[...decisionTabs(state, c), { id: 'bursts', label: 'Bursts' }]} activeTab={filter} onTabChange={(t) => setFilter(t as DecisionFilter)} />
                <div className="mt-6">
                  <FilterRow />
                  <PhotoGrid state={state} photos={visible} onOpen={setOpenKey} />
                </div>
              </>
            )}

            {place === 'criteria' && (
              <div className="max-w-3xl">
                <PageTitle title="Criteria" subtitle="What counts, in one place. Saving and applying to the archive are separate steps." />
                <DraftNotice state={state} dispatch={dispatch} />
                <TabNav
                  tabs={[
                    { id: 'profile', label: 'Culling profile' },
                    { id: 'forecast', label: 'Forecast' },
                    { id: 'lenses', label: 'Perspectives' },
                  ]}
                  activeTab={criteriaTab}
                  onTabChange={(t) => setCriteriaTab(t as typeof criteriaTab)}
                />
                <div className="mt-6">
                  <CriteriaCards state={state} dispatch={dispatch} only={criteriaTab} focus={criteriaTab === 'lenses' ? null : criteriaTab} />
                </div>
              </div>
            )}

            {place === 'helpers' && (
              <div className="max-w-3xl">
                <PageTitle title="AI helpers" subtitle="Who answers each task, and whether it is ready." />
                <HelpersCard state={state} onFix={(h) => dispatch({ type: 'repairHelper', id: h.id })} />
                <p className="mt-4 text-sm text-text-tertiary">Connections, models on this computer and fallback order: advanced.</p>
              </div>
            )}

            {place === 'activity' && (
              <div className="max-w-3xl">
                <PageTitle title="Activity" subtitle="What is running or finished, and what it produced." />
                <div className="space-y-4">
                  <PrepCard state={state} />
                  {state.requests.length === 0 && state.prep.status !== 'running' && <p className="text-text-secondary">Nothing has run yet.</p>}
                  {state.requests.map((r) => (
                    <WorkCard
                      key={r.id}
                      r={r}
                      actions={
                        <>
                          {r.status === 'held' && (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => {
                                setReturnTo({ id: r.id, from: 'activity', reopenSheet: false })
                                setPlace('helpers')
                              }}
                            >
                              Set up the missing helper
                            </Button>
                          )}
                          {r.status === 'review' && <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'runRequest', id: r.id })}>Start</Button>}
                          {r.status === 'running' && <Button size="sm" onClick={() => dispatch({ type: 'finishRequest', id: r.id })}>(simulate finish)</Button>}
                          {r.status === 'done' && (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => {
                                setFromRequest(r)
                                setFilter('all')
                                setPlace('photos')
                              }}
                            >
                              See the {r.changed} photos it decided →
                            </Button>
                          )}
                          {r.status === 'done' && <Proposed />}
                        </>
                      }
                    />
                  ))}
                </div>
              </div>
            )}

            {place === 'rediscover' && (
              <>
                <PageTitle title="Rediscover" subtitle="Strong work you've overlooked, by your own perspectives." />
                <TabNav tabs={[{ id: 'worth', label: 'Worth showing' }, { id: 'style', label: 'Your style' }]} activeTab={rediscoverTab} onTabChange={setRediscoverTab} />
                <div className="mt-6">
                  <PhotoGrid state={state} photos={[...state.photos].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 8)} onOpen={setOpenKey} />
                </div>
              </>
            )}

            {place === 'settings' && (
              <div className="max-w-3xl">
                <PageTitle title="Settings" subtitle="The app and where your photos come from." />
                <Card padding="none">
                  <div className="divide-y divide-border">
                    <SettingRow name="Archive" description={`${state.archive.name} · ${state.archive.kind}`} control={<Button size="sm">Change…</Button>} />
                    <SettingRow
                      name={state.archive.kind === 'folder' ? 'Marks in the files' : 'Lightroom marks'}
                      description={state.writeback === 'allowed' ? 'Fixer may write stars and reject marks.' : 'Fixer asks before the first write.'}
                      control={<Button size="sm">Change</Button>}
                    />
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
          onPrev={idx > 0 ? () => setOpenKey(visible[idx - 1].key) : undefined}
          onNext={idx >= 0 && idx < visible.length - 1 ? () => setOpenKey(visible[idx + 1].key) : undefined}
          onWhy={(t) => {
            setOpenKey(null)
            setCriteriaTab(t)
            setPlace('criteria')
          }}
        />
      )}

      {runOpen && (
        <RunDialog
          state={state}
          dispatch={dispatch}
          onClose={() => setRunOpen(false)}
          onFix={(id) => {
            setRunOpen(false)
            setReturnTo({ id, from: place, reopenSheet: true })
            setPlace('helpers')
          }}
          onStarted={() => {
            setRunOpen(false)
            setPlace('activity')
          }}
        />
      )}

      {writeCount !== null && <WritebackDialog state={state} count={writeCount} dispatch={dispatch} onClose={() => setWriteCount(null)} />}

      {pendingNav && (
        <Dialog
          title="You have an unsaved criteria change"
          onClose={() => setPendingNav(null)}
          actions={
            <>
              <Button size="sm" variant="ghost" onClick={() => setPendingNav(null)}>Stay</Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  setPlace(pendingNav)
                  setPendingNav(null)
                }}
              >
                Keep it as a draft and leave
              </Button>
            </>
          }
        >
          <p>It stays here as a draft until you save or discard it.</p>
        </Dialog>
      )}
    </div>
  )
}

function RunDialog({
  state,
  dispatch,
  onClose,
  onFix,
  onStarted,
}: {
  state: ProtoState
  dispatch: Dispatch<Action>
  onClose: () => void
  onFix: (id: string) => void
  onStarted: () => void
}) {
  const req = state.requests.find((r) => r.status === 'held' || r.status === 'review')
  const missing = state.helpers.find((h) => !h.ready)
  return (
    <Dialog
      title="Run on these photos"
      onClose={onClose}
      actions={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
          {!req && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => dispatch({ type: 'startRequest', goal: 'Cull a new shoot', scope: 'Street 3 · Oct 24', scopeCount: 412, runs: ['Set aside', 'Describe', 'Score'] })}
            >
              Continue
            </Button>
          )}
          {req?.status === 'held' && <Button size="sm" variant="primary" onClick={() => onFix(req.id)}>Set up {missing?.task.toLowerCase()} →</Button>}
          {req?.status === 'review' && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                dispatch({ type: 'runRequest', id: req.id })
                onStarted()
              }}
            >
              Start
            </Button>
          )}
        </>
      }
    >
      <p><span className="text-text-tertiary">Photos:</span> <span className="text-text">Street 3 · Oct 24 · 412</span></p>
      <p><span className="text-text-tertiary">Criteria:</span> <span className="text-text">{state.profileName} v{state.profileVersion} · Forecast {state.forecastLevel}+</span></p>
      <p><span className="text-text-tertiary">Runs:</span> <span className="text-text">set aside → describe → score · 38 already checked are reused</span></p>
      {req?.status === 'held' && <p className="text-warning">One helper isn't set up. Your request is kept while you fix it.<Proposed /></p>}
      {req?.status === 'review' && <p className="text-success">All helpers ready.</p>}
    </Dialog>
  )
}
