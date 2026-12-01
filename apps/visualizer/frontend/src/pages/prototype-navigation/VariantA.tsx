// PROTOTYPE — throwaway. Model A: "Places".
// Hierarchy: six goal places in a persistent sidebar, each a full page.
// Entry points: the place you pick. Continuity: a return bar carries a request
// across a detour, and finished work links back into Photos with a filter.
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

export const VARIANT_A_NAME = 'Places — sidebar of goals'

type Place = 'photos' | 'criteria' | 'helpers' | 'activity' | 'rediscover' | 'settings'
type Filter = 'all' | Decision | 'request'

const PLACES: { id: Place; label: string }[] = [
  { id: 'photos', label: 'Photos' },
  { id: 'criteria', label: 'Criteria' },
  { id: 'helpers', label: 'AI helpers' },
  { id: 'activity', label: 'Activity' },
  { id: 'rediscover', label: 'Rediscover' },
  { id: 'settings', label: 'Settings' },
]

function startPlace(s: ScenarioId): { place: Place; filter: Filter } {
  if (s === 'overrule') return { place: 'photos', filter: 'set-aside' }
  if (s === 'criteria') return { place: 'criteria', filter: 'all' }
  if (s === 'repair') return { place: 'activity', filter: 'all' }
  if (s === 'returning') return { place: 'activity', filter: 'all' }
  return { place: 'photos', filter: 'all' }
}

export function VariantA({ state, dispatch, scenario }: { state: ProtoState; dispatch: Dispatch<Action>; scenario: ScenarioId }) {
  const [place, setPlace] = useState<Place>(startPlace(scenario).place)
  const [filter, setFilter] = useState<Filter>(startPlace(scenario).filter)
  const [requestFilter, setRequestFilter] = useState<WorkRequest | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [criteriaFocus, setCriteriaFocus] = useState<'profile' | 'forecast' | null>(null)
  const [returnTo, setReturnTo] = useState<{ requestId: string; from: Place } | null>(null)
  const [runSheet, setRunSheet] = useState(false)
  const [writeCount, setWriteCount] = useState<number | null>(null)
  const [pendingNav, setPendingNav] = useState<Place | null>(null)

  const go = (p: Place) => {
    // Continuity 5: unsaved criteria warn before being lost.
    if (place === 'criteria' && state.draft && p !== 'criteria') return setPendingNav(p)
    setPlace(p)
  }

  const c = counts(state)
  const running = state.requests.filter((r) => r.status === 'running' || r.status === 'held').length
  const unseenDone = state.requests.filter((r) => r.status === 'done').length

  const visible = useMemo(() => {
    if (filter === 'request' && requestFilter) return state.photos.filter((p) => requestFilter.changedKeys.includes(p.key))
    if (filter === 'all') return state.photos
    return state.photos.filter((p) => {
      const d = state.decisions[p.key]
      return filter === 'kept' ? d === 'kept' || d === 'kept-by-you' : d === filter
    })
  }, [filter, requestFilter, state.photos, state.decisions])

  const openIdx = visible.findIndex((p) => p.key === openKey)
  const openPhoto = openIdx >= 0 ? visible[openIdx] : state.photos.find((p) => p.key === openKey)

  const showRequestPhotos = (r: WorkRequest) => {
    setRequestFilter(r)
    setFilter('request')
    setPlace('photos')
  }

  return (
    <div className="min-h-screen flex bg-bg">
      <aside className="w-56 flex-shrink-0 border-r border-border bg-surface flex flex-col">
        <div className="px-4 h-16 flex items-center font-semibold text-text">Fixer</div>
        {state.archive && (
          <div className="px-4 pb-3 text-xs text-text-tertiary">
            <div className="text-text-secondary font-medium">{state.archive.name}</div>
            {state.archive.kind} · {state.archive.count.toLocaleString()} photos
            {state.prep.status === 'running' && (
              <div className="mt-2 space-y-1">
                <Progress value={state.prep.progress} />
                <div>Preparing · {state.prep.progress}%</div>
              </div>
            )}
          </div>
        )}
        <nav className="px-2 space-y-0.5 flex-1">
          {PLACES.map((p) => (
            <button
              key={p.id}
              onClick={() => go(p.id)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-base text-sm ${
                place === p.id ? 'bg-bg text-text font-semibold shadow-card' : 'text-text-secondary hover:bg-surface-hover'
              }`}
            >
              {p.label}
              {p.id === 'activity' && (running > 0 || unseenDone > 0) && (
                <Badge variant={running ? 'accent' : 'success'}>{running || unseenDone}</Badge>
              )}
              {p.id === 'helpers' && state.helpers.some((h) => !h.ready) && <Badge variant="warning">!</Badge>}
              {p.id === 'criteria' && state.draft && <Badge variant="accent">edited</Badge>}
            </button>
          ))}
        </nav>
        <div className="p-3 border-t border-border"><ThemeToggle /></div>
      </aside>

      <main className="flex-1 min-w-0">
        {returnTo && (
          <div className="sticky top-0 z-30 bg-accent-light border-b border-accent px-6 py-2 flex items-center justify-between text-sm">
            <span className="text-text">
              Your request <b>{state.requests.find((r) => r.id === returnTo.requestId)?.goal}</b> is kept while you fix this. <Proposed />
            </span>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setPlace(returnTo.from)
                setRunSheet(returnTo.from !== 'activity')
                setReturnTo(null)
              }}
            >
              ← Back to your request
            </Button>
          </div>
        )}

        <div className="px-8 py-6 max-w-6xl">
          {place === 'photos' && (
            <>
              {!state.archive ? (
                <ArchiveChoice dispatch={dispatch} />
              ) : (
                <>
                  <div className="flex items-end justify-between mb-4">
                    <div>
                      <h1 className="text-subsection text-text">Photos</h1>
                      <p className="text-sm text-text-tertiary">
                        {filter === 'request' && requestFilter
                          ? `${requestFilter.changed} photos decided by “${requestFilter.goal}” · ${requestFilter.scope}`
                          : `${state.archive.count.toLocaleString()} in your archive`}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => setWriteCount(c.setAside)}>Write marks…</Button>
                      <Button size="sm" variant="primary" onClick={() => setRunSheet(true)}>Run on these photos…</Button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mb-4 text-sm">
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
                    <button className="px-3 py-1 rounded-full border border-border text-text-secondary">Bursts</button>
                    <button className="px-3 py-1 rounded-full border border-border text-text-tertiary">+ Date, rating, keyword…</button>
                    {filter === 'request' && <Badge variant="accent">From Activity ✕</Badge>}
                  </div>
                  {state.prep.status === 'running' && (
                    <p className="mb-3 text-xs text-text-tertiary">Browsing while Fixer prepares your archive. Decisions appear as photos are checked.</p>
                  )}
                  <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
                    {visible.map((p) => (
                      <PhotoTile
                        key={p.key}
                        photo={p}
                        decision={state.prep.status === 'done' ? state.decisions[p.key] : 'unchecked'}
                        onOpen={() => setOpenKey(p.key)}
                      />
                    ))}
                  </div>
                </>
              )}
            </>
          )}

          {place === 'criteria' && (
            <div className="max-w-2xl space-y-4">
              <h1 className="text-subsection text-text">Criteria</h1>
              <p className="text-sm text-text-tertiary">What counts, in one place. Saving and applying to the archive are separate.</p>
              <DraftBar state={state} dispatch={dispatch} />
              <CriteriaFields state={state} dispatch={dispatch} focus={criteriaFocus} />
            </div>
          )}

          {place === 'helpers' && (
            <div className="max-w-2xl space-y-4">
              <h1 className="text-subsection text-text">AI helpers</h1>
              <p className="text-sm text-text-tertiary">Who answers each task, and whether it is ready.</p>
              <div className="divide-y divide-border rounded-card border border-border px-4">
                {state.helpers.map((h) => (
                  <HelperRow key={h.id} helper={h} onFix={() => dispatch({ type: 'repairHelper', id: h.id })} />
                ))}
              </div>
              <p className="text-xs text-text-tertiary">
                Advanced: connections (OpenAI-compatible, System One), models on this computer, fallback order.
              </p>
            </div>
          )}

          {place === 'activity' && (
            <div className="max-w-3xl space-y-4">
              <h1 className="text-subsection text-text">Activity</h1>
              <p className="text-sm text-text-tertiary">What is running or finished, and what it produced.</p>
              {state.prep.status === 'running' && (
                <div className="rounded-card border border-border p-4 space-y-2">
                  <div className="text-sm font-semibold text-text">Preparing your archive</div>
                  <Progress value={state.prep.progress} />
                </div>
              )}
              {state.requests.length === 0 && <p className="text-sm text-text-secondary">Nothing has run yet.</p>}
              {state.requests.map((r) => (
                <RequestCard
                  key={r.id}
                  r={r}
                  dispatch={dispatch}
                  onFix={() => {
                    setReturnTo({ requestId: r.id, from: 'activity' })
                    setPlace('helpers')
                  }}
                  onPhotos={() => showRequestPhotos(r)}
                />
              ))}
            </div>
          )}

          {place === 'rediscover' && (
            <div className="space-y-4">
              <h1 className="text-subsection text-text">Rediscover</h1>
              <div className="flex gap-2 text-sm">
                <Badge variant="accent">Worth showing</Badge>
                <Badge>Your style</Badge>
              </div>
              <p className="text-sm text-text-tertiary">Strong photos you haven't posted, ranked by their best perspective.</p>
              <div className="grid grid-cols-3 lg:grid-cols-4 gap-3">
                {state.photos.slice(0, 8).map((p) => (
                  <PhotoTile key={p.key} photo={p} onOpen={() => setOpenKey(p.key)} />
                ))}
              </div>
            </div>
          )}

          {place === 'settings' && (
            <div className="max-w-2xl space-y-4">
              <h1 className="text-subsection text-text">Settings</h1>
              <div className="rounded-card border border-border p-4 text-sm text-text-secondary space-y-1">
                <div className="font-semibold text-text">Archive</div>
                <div>{state.archive ? `${state.archive.name} · ${state.archive.kind}` : 'None chosen'}</div>
              </div>
              <div className="rounded-card border border-border p-4 text-sm text-text-secondary space-y-1">
                <div className="font-semibold text-text">Lightroom marks</div>
                <div>{state.writeback === 'allowed' ? 'Fixer may write stars and reject marks.' : 'Fixer asks before the first write.'}</div>
              </div>
              <div className="rounded-card border border-border p-4 text-sm text-text-secondary">App: version, updates, delete all data. Advanced: burst window.</div>
            </div>
          )}
        </div>
      </main>

      {openPhoto && (
        <PhotoSheet
          state={state}
          photo={openPhoto}
          dispatch={dispatch}
          onClose={() => setOpenKey(null)}
          onPrev={openIdx > 0 ? () => setOpenKey(visible[openIdx - 1].key) : undefined}
          onNext={openIdx >= 0 && openIdx < visible.length - 1 ? () => setOpenKey(visible[openIdx + 1].key) : undefined}
          onWhy={(t) => {
            setOpenKey(null)
            setCriteriaFocus(t)
            setPlace('criteria')
          }}
        />
      )}

      {runSheet && (
        <RunSheet
          state={state}
          dispatch={dispatch}
          onClose={() => setRunSheet(false)}
          onFix={(id) => {
            setRunSheet(false)
            setReturnTo({ requestId: id, from: place })
            setPlace('helpers')
          }}
          onStarted={() => {
            setRunSheet(false)
            setPlace('activity')
          }}
        />
      )}

      {writeCount !== null && (
        <WritebackPreview state={state} count={writeCount} dispatch={dispatch} onClose={() => setWriteCount(null)} />
      )}

      {pendingNav && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-bg rounded-card shadow-deep p-5 max-w-sm space-y-3">
            <p className="text-sm text-text">You have an unsaved criteria change.</p>
            <div className="flex justify-end gap-2">
              <Button size="sm" onClick={() => setPendingNav(null)}>Stay</Button>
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
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function RequestCard({
  r,
  dispatch,
  onFix,
  onPhotos,
}: {
  r: WorkRequest
  dispatch: Dispatch<Action>
  onFix: () => void
  onPhotos: () => void
}) {
  return (
    <div className="rounded-card border border-border p-4 space-y-2">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-sm font-semibold text-text">{r.goal}</div>
          <div className="text-xs text-text-tertiary">{r.scope} · {r.scopeCount} photos · {r.criteria}</div>
        </div>
        <Badge variant={r.status === 'done' ? 'success' : r.status === 'held' ? 'warning' : 'accent'}>
          {{ review: 'Ready to start', held: 'Waiting on a helper', running: 'Running', done: 'Finished' }[r.status]}
        </Badge>
      </div>
      {r.status === 'running' && <Progress value={r.progress} />}
      <div className="flex gap-2">
        {r.status === 'held' && <Button size="sm" variant="primary" onClick={onFix}>Set up the helper</Button>}
        {r.status === 'review' && <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'runRequest', id: r.id })}>Start</Button>}
        {r.status === 'running' && <Button size="sm" onClick={() => dispatch({ type: 'finishRequest', id: r.id })}>(simulate finish)</Button>}
        {r.status === 'done' && (
          <Button size="sm" variant="primary" onClick={onPhotos}>
            See the {r.changed} photos it decided →
          </Button>
        )}
        {r.status === 'done' && <Proposed />}
      </div>
    </div>
  )
}

function RunSheet({
  state,
  dispatch,
  onClose,
  onFix,
  onStarted,
}: {
  state: ProtoState
  dispatch: Dispatch<Action>
  onClose: () => void
  onFix: (requestId: string) => void
  onStarted: () => void
}) {
  const draft = state.requests.find((r) => r.status === 'held' || r.status === 'review')
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <div className="w-full max-w-md h-full bg-bg shadow-deep p-5 space-y-4 overflow-auto" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-card-title text-text">Run on these photos</h3>
        <dl className="text-sm space-y-2">
          <div><dt className="text-text-tertiary text-xs">Scope</dt><dd className="text-text">Street 3 · Oct 24 · 412 photos</dd></div>
          <div><dt className="text-text-tertiary text-xs">Criteria</dt><dd className="text-text">{state.profileName} v{state.profileVersion} · Forecast {state.forecastLevel}+</dd></div>
          <div><dt className="text-text-tertiary text-xs">What runs</dt><dd className="text-text">Set aside → describe → score</dd></div>
          <div><dt className="text-text-tertiary text-xs">Reused</dt><dd className="text-text">38 photos already checked under these criteria</dd></div>
        </dl>
        <div className="divide-y divide-border rounded-base border border-border px-3">
          {state.helpers.map((h) => <HelperRow key={h.id} helper={h} />)}
        </div>
        {!draft && (
          <Button
            variant="primary"
            fullWidth
            onClick={() => {
              dispatch({ type: 'startRequest', goal: 'Cull a new shoot', scope: 'Street 3 · Oct 24', scopeCount: 412, runs: ['Set aside', 'Describe', 'Score'] })
            }}
          >
            Review this request
          </Button>
        )}
        {draft?.status === 'held' && (
          <div className="rounded-base border border-warning p-3 text-sm space-y-2">
            <p className="text-text">Describing needs a helper that isn't set up. Your request is kept.</p>
            <Button size="sm" variant="primary" onClick={() => onFix(draft.id)}>Set it up in AI helpers →</Button>
          </div>
        )}
        {draft?.status === 'review' && (
          <Button
            variant="primary"
            fullWidth
            onClick={() => {
              dispatch({ type: 'runRequest', id: draft.id })
              onStarted()
            }}
          >
            Start · follow it in Activity
          </Button>
        )}
      </div>
    </div>
  )
}
