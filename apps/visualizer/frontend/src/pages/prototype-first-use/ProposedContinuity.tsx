// PROTOTYPE — throwaway. Proposed: following work across the app. A running-
// work pill in the header opens Activity (runs in words, past runs with the
// criteria they used); runs pause, wait on an online limit or stop and keep
// what is done; a finish notice appears wherever the photographer is; results
// say when they were made under older criteria; each photo shows what Fixer
// wrote to Lightroom, and a run's writes can be undone together after a
// preview. Everything is in memory; nothing is written anywhere.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/badges/Badge'
import { Card } from '../../components/ui/Card/Card'
import { TabNav } from '../../components/ui/Tabs'
import { ModalCloseButton } from '../../components/image-view/ModalCloseButton'
import {
  AppHeader,
  DecisionBadge,
  Dialog,
  PageMain,
  PageTitle,
  PhotoGrid,
  ProgressBar,
  Proposed,
  TopNotice,
  filterPhotos,
  type DecisionFilter,
} from '../prototype-navigation/shared'
import { baseState, type Decision, type ProtoPhoto, type ProtoState } from '../prototype-navigation/state'
import { PROFILE } from './data'

export type ContinuityAt = 'home' | 'activity' | 'paused' | 'waiting' | 'stopped' | 'finish' | 'old' | 'photo'

const CURRENT = 4
const MODELS = 'Set aside: laya-base (this Mac) · Describe: qwen2.5-vl (this Mac) · Score: gemini-2.5-flash (OpenRouter)'
/** One tick of the prototype clock is one second; a wait counts down ten seconds per tick. */
const TICK_MS = 1000
const WAIT_STEP = 10

type RunStatus = 'running' | 'paused' | 'waiting' | 'stopped' | 'finished'

interface Run {
  id: string
  title: string
  does: string
  scope: string
  models: string
  version: number
  total: number
  done: number
  /** Photos per tick while running. */
  step: number
  status: RunStatus
  waitLeft: number
  kept: number
  setAside: number
  when: string
  photoKeys: string[]
  wrote: boolean
  writtenWhen: string
  undone: boolean
  /** Photos whose decision changed in a re-decide and are not written yet. */
  pending: string[]
  /** A re-decide run, and the run whose result it re-decides. */
  redecideOf?: string
  log: string[]
}

type Screen =
  | { name: 'home' }
  | { name: 'activity' }
  | { name: 'result'; id: string }
  | { name: 'review'; id: string; mode: 'redecide' | 'rerun' }
  | { name: 'rediscover' }
  | { name: 'grid'; title: string; keys: string[] }

type Change = { field: string; before: string; after: string }

const NAV = [
  { id: 'insights', label: 'Insights' },
  { id: 'images', label: 'Images' },
  { id: 'rediscover', label: 'Rediscover' },
  { id: 'processing', label: 'Processing' },
]

const WORTH_REASONS = [
  'Top 5% of your Street photos',
  'One of your 10 best for Framing',
  'Strong on Light; a quieter night than you usually post',
  'Top 10% of your Street photos, from a shoot you never posted from',
  'Your best for Interpretive & Human Charge this year',
  'Top 5% for Light',
  'Strongest of its burst, and the burst was never posted',
  'One of your 20 best for Street',
]

const STYLE = [
  { title: 'Framing carries your strongest work', body: 'In 4 of your 10 best photos, Framing is the perspective that scores highest.' },
  { title: 'Night street light', body: 'Warm artificial light against deep shadow recurs across your top 5%.' },
  { title: 'People seen from behind', body: 'A figure turned away from the camera appears in a third of your strongest street photos.' },
]

const pct = (r: Run) => Math.round((r.done / r.total) * 100)
const fmt = (n: number) => n.toLocaleString('en-US')
const active = (r: Run) => r.status === 'running' || r.status === 'paused' || r.status === 'waiting'
const partial = (r: Run) => r.done < r.total
const doneKept = (r: Run) => Math.round((r.done / r.total) * r.kept)
const doneAside = (r: Run) => Math.round((r.done / r.total) * r.setAside)
const criteriaOf = (r: Run, lenses: string) => `${PROFILE.name} v${r.version} · Forecast 8+ · ${lenses}`

function phase(r: Run) {
  if (r.redecideOf) return 'Re-deciding'
  const p = r.done / r.total
  return p < 0.3 ? 'Setting aside' : p < 0.7 ? 'Describing' : 'Scoring'
}

function status(r: Run): { badge: string; variant: 'accent' | 'warning' | 'default' | 'success'; sentence: string } {
  switch (r.status) {
    case 'running':
      return { badge: 'Running', variant: 'accent', sentence: `${phase(r)} · ${fmt(r.done)} of ${fmt(r.total)} photos` }
    case 'paused':
      return { badge: 'Paused', variant: 'warning', sentence: 'Paused, the AI isn’t answering' }
    case 'waiting':
      return { badge: 'Waiting', variant: 'warning', sentence: `Waiting for OpenRouter’s limit to reset, about ${Math.max(1, Math.ceil(r.waitLeft / 60))} min` }
    case 'stopped':
      return { badge: 'Stopped', variant: 'default', sentence: `Stopped by you · ${fmt(r.done)} of ${fmt(r.total)} done` }
    case 'finished':
      return {
        badge: 'Finished',
        variant: 'success',
        sentence: r.redecideOf ? 'Finished · no AI was asked' : `Finished · ${fmt(r.kept)} kept, ${fmt(r.setAside)} set aside`,
      }
  }
}

function logFor(r: Run): string[] {
  const extra =
    r.status === 'paused'
      ? ['18:09:02  describe: connection refused (http://localhost:11434), Ollama not answering', `18:09:02  paused with checkpoint at ${r.done}/${r.total}`]
      : r.status === 'waiting'
        ? ['18:11:15  score: OpenRouter 429 Too Many Requests, retry-after 240 s', `18:11:15  waiting with checkpoint at ${r.done}/${r.total}`]
        : r.status === 'stopped'
          ? [`18:08:30  cancel requested; stopped after the current batch at ${r.done}/${r.total}`]
          : r.status === 'finished'
            ? ['done: result stored']
            : [`progress ${r.done}/${r.total}`]
  return [...r.log, ...extra]
}

function changesFor(d: Decision | undefined): Change[] {
  if (d === 'set-aside') return [{ field: 'Pick flag', before: 'None', after: 'Rejected' }]
  if (d === 'kept' || d === 'kept-by-you')
    return [
      { field: 'Rating', before: 'None', after: '★★★★' },
      { field: 'Keywords', before: '—', after: '+ Fixer › Street' },
    ]
  return []
}

function seedRuns(at: ContinuityAt, keys4: string[], keys3: string[], all: string[]): Run[] {
  const s4: RunStatus = at === 'paused' ? 'paused' : at === 'waiting' ? 'waiting' : at === 'stopped' ? 'stopped' : 'running'
  return [
    {
      id: 'street4',
      title: 'Street 4',
      does: 'Set aside, describe and score',
      scope: 'Street 4 · 412 new photos',
      models: MODELS,
      version: CURRENT,
      total: 412,
      done: at === 'paused' ? 240 : at === 'waiting' ? 268 : at === 'finish' ? 394 : 227,
      step: 9,
      status: s4,
      waitLeft: 240,
      kept: 63,
      setAside: 349,
      when: 'Started today, 18:02',
      photoKeys: keys4,
      wrote: false,
      writtenWhen: '',
      undone: false,
      pending: [],
      log: [
        '18:02:11  batch_analyze queued: 412 photos, folder Street 4',
        '18:02:12  cull: laya-base on this Mac, profile default-culling v4, forecast 8+',
        '18:05:40  cull: batch 1/3 done',
      ],
    },
    {
      id: 'street3',
      title: 'Street 3',
      does: 'Set aside, describe and score',
      scope: 'Street 3 · 412 photos',
      models: MODELS,
      version: 3,
      total: 412,
      done: 412,
      step: 0,
      status: 'finished',
      waitLeft: 0,
      kept: 61,
      setAside: 351,
      when: 'Finished 24 Oct 2026',
      photoKeys: keys3,
      wrote: true,
      writtenWhen: '24 Oct 2026, 18:51',
      undone: false,
      pending: [],
      log: ['24 Oct 18:10:02  batch_analyze queued: 412 photos, folder Street 3', '24 Oct 18:50:44  lr_writeback: 412 photos, 473 changes'],
    },
    {
      id: 'archive',
      title: 'The rest of your archive',
      does: 'Set aside, describe and score',
      scope: 'Everything not checked before · 30,823 photos',
      models: MODELS,
      version: CURRENT,
      total: 30823,
      done: 30823,
      step: 0,
      status: 'finished',
      waitLeft: 0,
      kept: 4512,
      setAside: 26311,
      when: 'Finished 1 Dec 2026',
      photoKeys: all,
      wrote: false,
      writtenWhen: '',
      undone: false,
      pending: [],
      log: ['1 Dec 09:00:12  batch_analyze queued: 30823 photos', '1 Dec 21:44:03  done'],
    },
  ]
}

function advance(r: Run): Run {
  if (r.status === 'waiting') {
    const left = r.waitLeft - WAIT_STEP
    return left <= 0 ? { ...r, waitLeft: 0, status: 'running' } : { ...r, waitLeft: left }
  }
  if (r.status !== 'running') return r
  const done = Math.min(r.total, r.done + r.step)
  return done >= r.total ? { ...r, done, status: 'finished', when: 'Finished just now' } : { ...r, done }
}

export function ProposedContinuity({
  photos,
  lenses,
  at = 'home',
}: {
  photos: ProtoPhoto[]
  lenses: { name: string; active: boolean; description: string }[]
  at?: ContinuityAt
}) {
  const half = Math.ceil(photos.length / 2)
  const keys4 = useMemo(() => photos.slice(0, half).map((p) => p.key), [photos, half])
  const keys3 = useMemo(() => photos.slice(half).map((p) => p.key), [photos, half])
  const seed = useMemo(() => baseState(photos), [photos])
  const lensText = lenses.filter((l) => l.active).map((l) => l.name).join(', ') || 'Street'

  const [runs, setRuns] = useState<Run[]>(() => seedRuns(at, keys4, keys3, photos.map((p) => p.key)))
  const [decisions, setDecisions] = useState<Record<string, Decision>>(seed.decisions)
  const [reasons, setReasons] = useState<Record<string, string>>(seed.reasons)
  const [byYou, setByYou] = useState<Set<string>>(new Set())
  const [undonePhotos, setUndonePhotos] = useState<Set<string>>(new Set())
  const [posted, setPosted] = useState<Set<string>>(new Set())
  const [screen, setScreen] = useState<Screen>(() =>
    at === 'home' ? { name: 'home' } : at === 'stopped' ? { name: 'result', id: 'street4' } : at === 'finish' ? { name: 'rediscover' } : at === 'old' || at === 'photo' ? { name: 'result', id: 'street3' } : { name: 'activity' },
  )
  const firstAside = keys3.find((k) => seed.decisions[k] === 'set-aside') ?? keys3[0]
  const [open, setOpen] = useState<{ key: string; list: string[] } | null>(at === 'photo' && firstAside ? { key: firstAside, list: keys3 } : null)
  const [tab, setTab] = useState<DecisionFilter>('all')
  const [toast, setToast] = useState<{ title: string; body: string; runId: string } | null>(null)
  const [dialog, setDialog] = useState<null | { kind: 'undo-all' | 'write' | 'write-pending'; runId: string }>(null)
  const [choices, setChoices] = useState<Record<string, { alsoScore: boolean; onlyChanged: boolean }>>({})
  const seen = useRef(new Set(runs.filter((r) => r.status === 'finished').map((r) => r.id)))

  const anyMoving = runs.some((r) => r.status === 'running' || r.status === 'waiting')
  useEffect(() => {
    if (!anyMoving) return
    const t = setInterval(() => setRuns((rs) => rs.map(advance)), TICK_MS)
    return () => clearInterval(t)
  }, [anyMoving])

  // A run that just finished: a notice wherever the photographer is; a re-decide applies to its result.
  useEffect(() => {
    for (const r of runs) {
      if (r.status !== 'finished' || seen.current.has(r.id)) continue
      seen.current.add(r.id)
      if (r.redecideOf) {
        const target = runs.find((x) => x.id === r.redecideOf)
        const changed = (target?.photoKeys ?? []).filter((k) => decisions[k] === 'set-aside').slice(0, 3)
        setDecisions((d) => ({ ...d, ...Object.fromEntries(changed.map((k) => [k, 'kept' as Decision])) }))
        setReasons((x) => ({ ...x, ...Object.fromEntries(changed.map((k) => [k, `Kept under ${PROFILE.name} v${CURRENT}: there is a point of tension`])) }))
        setRuns((rs) => rs.map((x) => (x.id === r.redecideOf ? { ...x, version: CURRENT, pending: changed, kept: x.kept + 38, setAside: x.setAside - 38, when: 'Re-decided just now' } : x)))
        setToast({ title: `${target?.title ?? 'The result'} is re-decided under v${CURRENT}`, body: '38 photos change decision. Nothing is written until you preview it.', runId: r.redecideOf })
      } else {
        setToast({ title: `${r.title} is done`, body: `${fmt(r.kept)} kept, ${fmt(r.setAside)} set aside`, runId: r.id })
      }
    }
  }, [runs, decisions])

  const update = (id: string, patch: Partial<Run>) => setRuns((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const go = (s: Screen) => {
    setTab('all')
    setScreen(s)
  }
  const photo = (k: string) => photos.find((p) => p.key === k)
  const running = runs.filter(active)

  /* ---------- Chrome ---------- */

  const pill = (() => {
    const first = running[0]
    const label = !first
      ? 'Activity'
      : first.status === 'paused'
        ? `${running.length} running · ${first.title}, paused`
        : first.status === 'waiting'
          ? `${running.length} running · ${first.title}, waiting`
          : `${running.length} running · ${first.title}, ${pct(first)}%`
    const dot = !first ? null : first.status === 'running' ? 'bg-accent animate-pulse' : 'bg-warning'
    return (
      <button
        onClick={() => go({ name: 'activity' })}
        aria-label="Activity"
        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition-all duration-150 ${screen.name === 'activity' ? 'border-accent bg-accent-light text-accent' : 'border-border bg-surface text-text hover:bg-surface-hover'}`}
      >
        {dot && <span className={`h-2 w-2 rounded-full ${dot}`} />}
        <span className="tabular-nums">{label}</span>
      </button>
    )
  })()

  const navActive = screen.name === 'home' ? 'insights' : screen.name === 'rediscover' ? 'rediscover' : screen.name === 'activity' ? '' : 'images'
  const header = (
    <AppHeader
      items={NAV.map((n) => (n.id === 'rediscover' ? { ...n, badge: <Proposed /> } : n))}
      active={navActive}
      onNav={(id) => (id === 'insights' ? go({ name: 'home' }) : id === 'rediscover' ? go({ name: 'rediscover' }) : id === 'images' ? go({ name: 'grid', title: 'Images', keys: photos.map((p) => p.key) }) : go({ name: 'activity' }))}
      right={<>{pill}<Proposed /></>}
    />
  )

  const viewState = (keys?: string[], run?: Run): ProtoState => {
    if (!run || !partial(run)) return { ...seed, decisions, reasons }
    const cut = Math.round((keys ?? []).length * (run.done / run.total))
    const d = { ...decisions }
    ;(keys ?? []).forEach((k, i) => {
      if (i >= cut) d[k] = 'unchecked'
    })
    return { ...seed, decisions: d, reasons }
  }

  /* ---------- Activity ---------- */

  const runActions = (r: Run) => (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {(r.status === 'paused' || r.status === 'stopped') && (
        <Button size="sm" variant="primary" onClick={() => update(r.id, { status: 'running' })}>Resume</Button>
      )}
      {active(r) && <Button size="sm" onClick={() => update(r.id, { status: 'stopped' })}>Stop</Button>}
      <Button size="sm" variant={r.status === 'finished' ? 'primary' : 'secondary'} onClick={() => go({ name: 'result', id: r.redecideOf ?? r.id })}>
        {r.status === 'finished' ? 'Open result' : 'Open what’s done'}
      </Button>
    </div>
  )

  const runCard = (r: Run) => {
    const st = status(r)
    return (
      <Card key={r.id}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-semibold text-text">{r.title}</h3>
            <p className="text-sm text-text-secondary">{st.sentence}<Proposed /></p>
          </div>
          <Badge variant={st.variant}>{st.badge}</Badge>
        </div>
        {active(r) && <ProgressBar value={pct(r)} />}
        {r.status === 'paused' && (
          <p className="mt-2 text-sm text-text-secondary">
            Ollama on this Mac stopped answering while describing. Open Ollama, then Resume: Fixer continues from photo {r.done + 1}. The {fmt(r.done)} photos already done are kept.
          </p>
        )}
        {r.status === 'waiting' && (
          <p className="mt-2 text-sm text-text-secondary">
            OpenRouter lets your key send a set number of photos per minute. Fixer continues on its own in{' '}
            <b className="text-text tabular-nums">{Math.floor(r.waitLeft / 60)}:{String(r.waitLeft % 60).padStart(2, '0')}</b>; nothing is lost.<Proposed />
          </p>
        )}
        {r.status === 'stopped' && (
          <p className="mt-2 text-sm text-text-secondary">
            The {fmt(r.done)} photos already done are kept. {fmt(r.total - r.done)} still to do; Resume continues with the same request.
          </p>
        )}
        <dl className="mt-3 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-text-tertiary">Photos</dt><dd className="text-text">{r.scope}</dd>
          <dt className="text-text-tertiary">Fixer will</dt><dd className="text-text">{r.does}</dd>
          <dt className="text-text-tertiary">AI</dt><dd className="text-text">{r.models}</dd>
          <dt className="text-text-tertiary">Criteria</dt>
          <dd className="text-text">
            {criteriaOf(r, lensText)}
            {r.version < CURRENT && <span className="ml-2"><Badge variant="warning">Older criteria</Badge></span>}
          </dd>
          <dt className="text-text-tertiary">So far</dt>
          <dd className="text-text">{r.redecideOf ? 'Decisions only; descriptions and scores are untouched' : `${fmt(doneKept(r))} kept · ${fmt(doneAside(r))} set aside`}</dd>
          <dt className="text-text-tertiary">When</dt><dd className="text-text">{r.when}</dd>
        </dl>
        {runActions(r)}
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-text-tertiary hover:text-text">Technical details</summary>
          <pre className="mt-2 text-xs bg-surface p-2 rounded-base max-h-60 overflow-auto whitespace-pre-wrap break-words text-text border border-border">{logFor(r).join('\n')}</pre>
        </details>
      </Card>
    )
  }

  const pastRow = (r: Run) => {
    const st = status(r)
    return (
      <div key={r.id} className="py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-text">
            {r.title} <span className="ml-1"><Badge variant={st.variant}>{st.badge}</Badge></span>
            {r.version < CURRENT && <span className="ml-1"><Badge variant="warning">Made under v{r.version}</Badge></span>}
          </div>
          <div className="text-sm text-text-tertiary">
            {r.when} · {r.scope} · {r.redecideOf ? 'decisions only, no AI' : `${fmt(doneKept(r))} kept · ${fmt(doneAside(r))} set aside`} · {PROFILE.name} v{r.version}
            {r.wrote && !r.undone ? ` · written to Lightroom ${r.writtenWhen}` : ''}
          </div>
        </div>
        <div className="flex gap-2 shrink-0">
          {r.status === 'stopped' && <Button size="sm" variant="primary" onClick={() => update(r.id, { status: 'running' })}>Resume</Button>}
          <Button size="sm" onClick={() => go({ name: 'result', id: r.redecideOf ?? r.id })}>Open result</Button>
        </div>
      </div>
    )
  }

  const activityScreen = (
    <PageMain>
      <PageTitle
        title="Activity"
        subtitle={<>What Fixer is doing and has done. Work carries on while you use the rest of Fixer, and after you close and reopen it.<Proposed /></>}
      />
      <h2 className="text-card-title text-text mb-3">Running now</h2>
      <div className="space-y-4 max-w-3xl">
        {running.length ? running.map(runCard) : <p className="text-sm text-text-secondary">Nothing is running.</p>}
      </div>
      <h2 className="text-card-title text-text mt-10 mb-1">Past runs</h2>
      <Card className="max-w-3xl">
        <div className="divide-y divide-border">{runs.filter((r) => !active(r)).map(pastRow)}</div>
      </Card>
    </PageMain>
  )

  /* ---------- Result of a run ---------- */

  const resultScreen = (r: Run) => {
    const rerun = runs.find((x) => x.id === `${r.id}-v${CURRENT}`)
    const isPartial = partial(r)
    const st = viewState(r.photoKeys, r)
    const list = r.photoKeys.map(photo).filter((p): p is ProtoPhoto => !!p)
    const visible = filterPhotos(st, tab, list)
    const Num = ({ value, to }: { value: number; to: DecisionFilter }) => (
      <button onClick={() => setTab(to)} className="font-semibold text-accent hover:underline tabular-nums">{fmt(value)}</button>
    )
    const wroteLive = r.wrote && !r.undone
    return (
      <>
        {r.undone && (
          <TopNotice>Undone: Lightroom has what it had before {r.title} wrote to it on {r.writtenWhen}. Each photo shows it.</TopNotice>
        )}
        <PageMain>
          <PageTitle
            title={r.title}
            subtitle={<>{r.when} · {r.scope} · {PROFILE.name} v{r.version}<Proposed /></>}
            actions={
              <>
                <Button size="sm" variant="ghost" onClick={() => go({ name: 'activity' })}>‹ Activity</Button>
                {wroteLive && <Button size="sm" onClick={() => setDialog({ kind: 'undo-all', runId: r.id })}>Undo everything this run wrote…</Button>}
                {!r.wrote && !isPartial && <Button size="sm" onClick={() => setDialog({ kind: 'write', runId: r.id })}>Carry to Lightroom…</Button>}
              </>
            }
          />

          {isPartial && (
            <div role="status" className={`mb-4 rounded-card border p-4 ${r.status === 'running' ? 'border-accent/25 bg-accent-light' : 'border-warning/30 bg-warning/[0.06]'}`}>
              <p className="font-semibold text-text">{status(r).sentence}<Proposed /></p>
              <p className="mt-1 text-sm text-text-secondary">
                {fmt(r.done)} of {fmt(r.total)} done; these are below.{' '}
                <b className="text-text">{fmt(r.total - r.done)} still to do</b>
                {r.status === 'running' ? ' · running now.' : ''}
              </p>
              {(r.status === 'stopped' || r.status === 'paused') && (
                <div className="mt-3"><Button size="sm" variant="primary" onClick={() => update(r.id, { status: 'running' })}>Resume</Button></div>
              )}
            </div>
          )}

          {r.version < CURRENT && (
            <div role="status" className="mb-4 rounded-card border border-accent/25 bg-accent-light p-4">
              <p className="font-semibold text-text">Made under {PROFILE.name} v{r.version}; current is v{CURRENT}.<Proposed /></p>
              <p className="mt-1 text-sm text-text-secondary">v{CURRENT} keeps photos that have a point of tension even when the frame is busy. Photos below keep their v{r.version} decision until you choose.</p>
              {rerun ? (
                <p className="mt-2 text-sm text-text">Running again with v{CURRENT}: {status(rerun).sentence}. <button className="font-medium text-accent hover:underline" onClick={() => go({ name: 'activity' })}>See Activity</button></p>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="primary" onClick={() => go({ name: 'review', id: r.id, mode: 'redecide' })}>Re-decide (no AI)…</Button>
                  <Button size="sm" onClick={() => go({ name: 'review', id: r.id, mode: 'rerun' })}>Run again with v{CURRENT}…</Button>
                </div>
              )}
            </div>
          )}

          {r.pending.length > 0 && (
            <div role="status" className="mb-4 rounded-card border border-accent/25 bg-accent-light p-4">
              <p className="font-semibold text-text">Re-decided under v{CURRENT}: 38 photos changed from set aside to kept.<Proposed /></p>
              <p className="mt-1 text-sm text-text-secondary">Lightroom still has the old marks for them. Nothing is written until you see what changes.</p>
              <div className="mt-3"><Button size="sm" variant="primary" onClick={() => setDialog({ kind: 'write-pending', runId: r.id })}>Preview and write…</Button></div>
            </div>
          )}

          <Card className="mb-6">
            <p className="text-text-secondary">
              Fixer checked <b className="text-text">{fmt(r.done)}</b>{isPartial ? ` of ${fmt(r.total)}` : ''} photos. It kept <Num value={doneKept(r)} to="kept" /> and set aside <Num value={doneAside(r)} to="set-aside" />.
              {wroteLive ? ` Written to Lightroom ${r.writtenWhen}.` : r.wrote ? '' : ' Nothing written to Lightroom yet.'}
            </p>
            <p className="mt-1 text-sm text-text-tertiary">Disagree with a decision? Open the photo and press Keep or Set aside.</p>
          </Card>

          <TabNav
            tabs={[
              { id: 'all', label: 'All' },
              { id: 'kept', label: 'Kept' },
              { id: 'set-aside', label: 'Set aside' },
              ...(isPartial ? [{ id: 'unchecked', label: 'Still to do' }] : []),
            ]}
            activeTab={tab}
            onTabChange={(t) => setTab(t as DecisionFilter)}
          />
          <div className="mt-6">
            <PhotoGrid state={st} photos={visible} onOpen={(k) => setOpen({ key: k, list: visible.map((p) => p.key) })} />
          </div>
        </PageMain>
      </>
    )
  }

  /* ---------- Review and start ---------- */

  const reviewScreen = (r: Run, mode: 'redecide' | 'rerun') => {
    const c = choices[r.id] ?? { alsoScore: true, onlyChanged: true }
    const setC = (patch: Partial<typeof c>) => setChoices((x) => ({ ...x, [r.id]: { ...c, ...patch } }))
    const start = () => {
      const base = { scope: r.scope, version: CURRENT, total: r.total, done: 0, status: 'running' as RunStatus, waitLeft: 0, when: 'Started just now', photoKeys: r.photoKeys, wrote: false, writtenWhen: '', undone: false, pending: [] }
      const next: Run =
        mode === 'redecide'
          ? { ...base, id: `${r.id}-redecide`, title: `${r.title}: re-decide under v${CURRENT}`, does: 'Re-decide from the answers Fixer already has', models: 'No AI is asked', step: r.total, kept: r.kept, setAside: r.setAside, redecideOf: r.id, log: ['batch_redecide_cull_verdicts_from_stored_answers queued: 412 photos, profile default-culling v4'] }
          : { ...base, id: `${r.id}-v${CURRENT}`, title: `${r.title} with v${CURRENT}`, does: c.alsoScore ? 'Set aside, describe and score' : 'Set aside', models: MODELS, step: 20, kept: 99, setAside: 313, log: ['batch_analyze queued: 412 photos, profile default-culling v4, force cull'] }
      setRuns((rs) => [next, ...rs.filter((x) => x.id !== next.id)])
      go({ name: 'activity' })
    }
    return (
      <PageMain>
        <PageTitle
          title="Review and start"
          subtitle={`${r.title} · ${mode === 'redecide' ? 'Re-decide with the current criteria' : `Run again with v${CURRENT}`}`}
          actions={<Button size="sm" variant="ghost" onClick={() => go({ name: 'result', id: r.id })}>‹ {r.title}</Button>}
        />
        <Card className="max-w-3xl">
          <dl className="rounded-card border border-border divide-y divide-border text-sm">
            <ReviewRow label="Photos" value={`${r.scope}`} />
            <ReviewRow
              label="Fixer will"
              value={mode === 'redecide' ? 'Re-decide each photo from the answers it already has. No AI is asked.' : c.alsoScore ? 'Set aside → Describe → Score' : 'Set aside'}
              onChange={() => go({ name: 'review', id: r.id, mode: mode === 'redecide' ? 'rerun' : 'redecide' })}
              changeLabel={mode === 'redecide' ? 'Run again instead' : 'Re-decide instead'}
            />
            {mode === 'rerun' && (
              <div className="px-4 py-3 space-y-2 text-text">
                <label className="flex items-center gap-2"><input type="checkbox" checked={c.alsoScore} onChange={(e) => setC({ alsoScore: e.target.checked })} /> Describe and score photos that become kept</label>
              </div>
            )}
            <ReviewRow label="AI" value={mode === 'redecide' ? 'None' : MODELS} />
            <ReviewRow label="Criteria" value={`${PROFILE.name} v${CURRENT} (was v${r.version}) · Forecast 8+ · ${lensText}`} changed />
            <ReviewRow label="Takes about" value={mode === 'redecide' ? 'Under a minute' : '25 minutes on this Mac'} />
            {mode === 'rerun' && <ReviewRow label="Reused" value={`Descriptions and scores of the ${r.kept} photos already kept`} />}
            <ReviewRow label="Lightroom" value="Nothing is written. You see what changed and preview it first." />
          </dl>
          {mode === 'redecide' && (
            <label className="mt-3 flex items-center gap-2 text-sm text-text">
              <input type="checkbox" checked={c.onlyChanged} onChange={(e) => setC({ onlyChanged: e.target.checked })} /> Keep my own Keep and Set aside choices as they are
            </label>
          )}
          <p className="mt-3 text-xs text-text-tertiary">Your choices here are kept if you leave this page and come back.<Proposed /></p>
          <div className="mt-4"><Button variant="primary" onClick={start}>Start</Button></div>
        </Card>
      </PageMain>
    )
  }

  /* ---------- Insights ---------- */

  const best = [...photos].sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
  const thumbs = (list: ProtoPhoto[], keys = list.map((p) => p.key)) => (
    <div className="flex gap-2 overflow-hidden">
      {list.map((p) => (
        <button key={p.key} onClick={() => setOpen({ key: p.key, list: keys })} className="h-20 w-28 flex-none overflow-hidden rounded-base bg-surface">
          {p.thumb && <img src={p.thumb} alt={p.filename} className="h-full w-full object-cover" />}
        </button>
      ))}
    </div>
  )

  const homeScreen = (
    <PageMain>
      <PageTitle title="Insights" subtitle="Lightroom catalog · 31,235 photos · prepared" />
      <div className="max-w-3xl space-y-6">
        {running.map((r) => (
          <Card key={r.id}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-card-title text-text">{r.title}</h3>
                <p className="text-sm text-text-secondary">{status(r).sentence}<Proposed /></p>
              </div>
              <Badge variant={status(r).variant}>{status(r).badge}</Badge>
            </div>
            <ProgressBar value={pct(r)} />
            <div className="mt-3 flex gap-2">
              <Button size="sm" onClick={() => go({ name: 'activity' })}>Open Activity</Button>
              <Button size="sm" variant="ghost" onClick={() => go({ name: 'result', id: r.redecideOf ?? r.id })}>See what’s done</Button>
            </div>
          </Card>
        ))}
        <Card>
          <h3 className="text-card-title text-text">Results</h3>
          <div className="mt-3 divide-y divide-border">{runs.filter((r) => !active(r) && !r.redecideOf).map(pastRow)}</div>
        </Card>
        <Card>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-card-title text-text">Worth showing</h3>
              <p className="text-sm text-text-secondary">Strong photos you haven’t posted, by your perspectives.</p>
            </div>
            <button className="text-sm font-medium text-accent hover:underline" onClick={() => go({ name: 'rediscover' })}>Rediscover</button>
          </div>
          <div className="mt-3">{thumbs(best.filter((p) => !posted.has(p.key)).slice(0, 6))}</div>
        </Card>
      </div>
    </PageMain>
  )

  /* ---------- Rediscover ---------- */

  const worth = best.filter((p) => !posted.has(p.key)).slice(0, 8)
  const rediscoverScreen = (
    <PageMain>
      <PageTitle title="Rediscover" subtitle={<>Strong work you haven’t shown, and what your best photos have in common.<Proposed /></>} />
      <Card className="mb-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-card-title text-text">Worth showing</h3>
            <p className="text-sm text-text-secondary">Strong photos you haven’t posted, ranked by your perspectives.</p>
          </div>
          <Button size="sm" onClick={() => go({ name: 'grid', title: 'Worth showing', keys: worth.map((p) => p.key) })}>Open in the grid</Button>
        </div>
        <div className="mt-4 grid gap-4 grid-cols-2 md:grid-cols-4">
          {worth.map((p, i) => (
            <div key={p.key} className="space-y-1.5">
              <button onClick={() => setOpen({ key: p.key, list: worth.map((x) => x.key) })} className="block aspect-[3/2] w-full overflow-hidden rounded-base bg-surface">
                {p.thumb && <img src={p.thumb} alt={p.filename} className="h-full w-full object-cover" />}
              </button>
              <p className="text-sm text-text">{WORTH_REASONS[i % WORTH_REASONS.length]}<Proposed /></p>
              <button className="text-xs font-medium text-accent hover:underline" onClick={() => setPosted((s) => new Set(s).add(p.key))}>Mark as posted</button>
            </div>
          ))}
        </div>
        {posted.size > 0 && (
          <p className="mt-4 text-sm text-text-secondary">
            {posted.size} marked as posted; they leave this list.{' '}
            <button className="font-medium text-accent hover:underline" onClick={() => setPosted(new Set())}>Undo</button>
          </p>
        )}
      </Card>
      <Card>
        <h3 className="text-card-title text-text">Your style</h3>
        <p className="text-sm text-text-secondary">What recurs in your strongest work.</p>
        <div className="mt-3 divide-y divide-border">
          {STYLE.map((s, i) => {
            const list = best.slice(i * 2, i * 2 + 5)
            return (
              <div key={s.title} className="py-3 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-text">{s.title}</div>
                    <div className="text-sm text-text-secondary">{s.body}</div>
                  </div>
                  <Button size="sm" onClick={() => go({ name: 'grid', title: s.title, keys: list.map((p) => p.key) })}>Open in the grid</Button>
                </div>
                {thumbs(list)}
              </div>
            )
          })}
        </div>
      </Card>
    </PageMain>
  )

  /* ---------- A plain grid of a list ---------- */

  const gridScreen = (title: string, keys: string[]) => {
    const list = keys.map(photo).filter((p): p is ProtoPhoto => !!p)
    return (
      <PageMain>
        <PageTitle title={title} subtitle={`${list.length} photos`} actions={title !== 'Images' ? <Button size="sm" variant="ghost" onClick={() => go({ name: 'rediscover' })}>‹ Rediscover</Button> : undefined} />
        <PhotoGrid state={viewState()} photos={list} onOpen={(k) => setOpen({ key: k, list: keys })} />
      </PageMain>
    )
  }

  /* ---------- Dialogs ---------- */

  const dialogRun = dialog ? runs.find((r) => r.id === dialog.runId) : undefined
  const sampleRows = (keys: string[], reverse: boolean, decisionOf: (k: string) => Decision | undefined) =>
    keys.slice(0, 4).map((k) => {
      const p = photo(k)
      const ch = changesFor(decisionOf(k))
      return (
        <li key={k} className="flex items-center gap-3">
          <div className="h-10 w-14 flex-none overflow-hidden rounded-base bg-surface">{p?.thumb && <img src={p.thumb} alt={p.filename} className="h-full w-full object-cover" />}</div>
          <span className="min-w-0 text-text">
            {p?.filename}: {ch.map((c) => `${c.field} ${reverse ? c.after : c.before} → ${reverse ? c.before : c.after}`).join(' · ')}
          </span>
        </li>
      )
    })

  const dialogEl = dialog && dialogRun && (() => {
    const close = () => setDialog(null)
    if (dialog.kind === 'undo-all') {
      const keys = dialogRun.photoKeys.filter((k) => !undonePhotos.has(k) && changesFor(seed.decisions[k]).length)
      return (
        <Dialog
          title={`Undo everything ${dialogRun.title} wrote?`}
          onClose={close}
          actions={
            <>
              <Button size="sm" variant="ghost" onClick={close}>Cancel</Button>
              <Button size="sm" variant="primary" onClick={() => { update(dialogRun.id, { undone: true }); close() }}>Undo 461 changes</Button>
            </>
          }
        >
          <p>
            Fixer wrote to {fmt(dialogRun.total)} photos on {dialogRun.writtenWhen}. Undo puts back what Lightroom had before:<Proposed />
          </p>
          <ul className="list-disc pl-5">
            <li>{fmt(dialogRun.setAside)} reject marks removed</li>
            <li>{fmt(dialogRun.kept)} star ratings back to none</li>
            <li>{fmt(dialogRun.kept)} “Fixer › Street” keywords removed</li>
          </ul>
          <p>12 photos were changed in Lightroom since; Fixer leaves those as you have them.</p>
          <ul className="space-y-1.5">{sampleRows(keys, true, (k) => seed.decisions[k])}</ul>
          <p className="text-xs text-text-tertiary">Lightroom has to be closed while Fixer writes.</p>
        </Dialog>
      )
    }
    const pending = dialog.kind === 'write-pending'
    const keys = pending ? dialogRun.pending : dialogRun.photoKeys.filter((k) => changesFor(decisions[k]).length)
    return (
      <Dialog
        title={pending ? `Write the ${dialogRun.title} changes to Lightroom?` : `Carry ${dialogRun.title} to Lightroom?`}
        onClose={close}
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={close}>Not now</Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                update(dialogRun.id, pending ? { pending: [] } : { wrote: true, writtenWhen: 'today, just now', undone: false })
                close()
              }}
            >
              {pending ? 'Write 38 changes' : `Write ${fmt(dialogRun.done)} photos`}
            </Button>
          </>
        }
      >
        <p>
          {pending
            ? '38 photos lose their reject mark and get stars from their best perspective.'
            : `${fmt(dialogRun.setAside)} photos get a reject mark; ${fmt(dialogRun.kept)} kept photos get stars and a keyword.`}{' '}
          Photos you rated or decided by hand are not touched. Each change can be undone from the photo, or all together from this result.
        </p>
        <ul className="space-y-1.5">{sampleRows(keys, false, (k) => decisions[k])}</ul>
        <p className="text-xs text-text-tertiary">Lightroom has to be closed while Fixer writes.</p>
      </Dialog>
    )
  })()

  /* ---------- Photo detail ---------- */

  const openPhoto = open ? photo(open.key) : undefined
  const detail = open && openPhoto && (() => {
    const k = open.key
    const idx = open.list.indexOf(k)
    const d = decisions[k] ?? 'unchecked'
    const kept = d === 'kept' || d === 'kept-by-you'
    const writers = runs.filter((r) => r.wrote && r.photoKeys.includes(k) && !r.redecideOf)
    const overrule = (to: 'keep' | 'aside') => {
      setDecisions((x) => ({ ...x, [k]: to === 'keep' ? 'kept-by-you' : 'set-aside' }))
      setReasons((x) => ({ ...x, [k]: to === 'keep' ? 'You kept it' : 'You set it aside' }))
      setByYou((s) => new Set(s).add(k))
    }
    return (
      <PhotoShell
        title={openPhoto.filename}
        date={openPhoto.date}
        onClose={() => setOpen(null)}
        onPrev={idx > 0 ? () => setOpen({ ...open, key: open.list[idx - 1] }) : undefined}
        onNext={idx >= 0 && idx < open.list.length - 1 ? () => setOpen({ ...open, key: open.list[idx + 1] }) : undefined}
        photo={
          <>
            <div className="overflow-hidden rounded-base bg-surface h-[34dvh] md:h-auto md:min-h-0 md:flex-1">
              {openPhoto.thumb && <img src={openPhoto.thumb} alt={openPhoto.filename} className="h-full w-full object-contain" />}
            </div>
            <div className="flex flex-none flex-wrap items-center gap-2"><DecisionBadge decision={d} /></div>
          </>
        }
      >
        <section>
          <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary mb-1">Why</div>
          <p className="text-text">{reasons[k] ?? 'Fixer has not checked this photo yet.'}</p>
          <div className="mt-3 flex items-center gap-2">
            <Button size="sm" variant={kept ? 'secondary' : 'primary'} disabled={d === 'kept-by-you'} onClick={() => overrule('keep')}>Keep</Button>
            <Button size="sm" disabled={byYou.has(k) && d === 'set-aside'} onClick={() => overrule('aside')}>Set aside<Proposed /></Button>
          </div>
          {byYou.has(k) && (
            <p className="mt-2 text-sm">
              Your decision overrules Fixer’s. Fixer records this; it doesn’t learn from it yet.<Proposed />
            </p>
          )}
          {!byYou.has(k) && <p className="mt-2 text-xs text-text-tertiary">Keep or Set aside overrules Fixer. Fixer records this; it doesn’t learn from it yet.<Proposed /></p>}
        </section>

        <section>
          <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary mb-1">Written to Lightroom</div>
          {writers.length === 0 && <p>Fixer has written nothing to this photo. Nothing is written without a preview.</p>}
          {writers.map((r) => {
            const ch = changesFor(seed.decisions[k])
            const undone = r.undone || undonePhotos.has(k)
            return (
              <div key={r.id} className="rounded-base border border-border p-3 space-y-2">
                <div className="text-text">
                  {r.writtenWhen} · by the <button className="font-medium text-accent hover:underline" onClick={() => { setOpen(null); go({ name: 'result', id: r.id }) }}>{r.title}</button> run
                  <Proposed />
                </div>
                {ch.length === 0 ? (
                  <p>Nothing changed on this photo.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-text-tertiary"><th className="font-normal">Field</th><th className="font-normal">Before</th><th className="font-normal">After</th></tr></thead>
                    <tbody>
                      {ch.map((c) => (
                        <tr key={c.field} className={undone ? 'line-through opacity-60' : ''}>
                          <td className="py-0.5 text-text-secondary">{c.field}</td>
                          <td className="py-0.5 text-text">{c.before}</td>
                          <td className="py-0.5 text-text">{c.after}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {undone ? (
                  <p className="text-text">{r.undone ? `Undone with everything ${r.title} wrote.` : 'Undone just now: Lightroom has what it had before.'}</p>
                ) : ch.length > 0 ? (
                  <Button size="sm" onClick={() => setUndonePhotos((s) => new Set(s).add(k))}>Undo</Button>
                ) : null}
              </div>
            )
          })}
          {byYou.has(k) && writers.some((r) => !r.undone) && (
            <p className="mt-2">Your change is not in Lightroom yet; it goes with the next write you preview.<Proposed /></p>
          )}
        </section>

        <section>
          <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary mb-1">File</div>
          <p>{openPhoto.filename} · {openPhoto.folder} · {openPhoto.date}</p>
          <label className="mt-2 flex items-center gap-2 text-text">
            <input type="checkbox" checked={posted.has(k)} onChange={(e) => setPosted((s) => { const n = new Set(s); if (e.target.checked) n.add(k); else n.delete(k); return n })} /> Posted to Instagram
          </label>
        </section>
      </PhotoShell>
    )
  })()

  /* ---------- Toast ---------- */

  const toastEl = toast && (
    <div className="fixed bottom-28 right-6 z-[70] w-[22rem]" role="status" aria-live="polite">
      <Card className="shadow-deep">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold text-text">{toast.title}<Proposed /></p>
            <p className="text-sm text-text-secondary">{toast.body}</p>
          </div>
          <ModalCloseButton onClick={() => setToast(null)} ariaLabel="Dismiss" />
        </div>
        <div className="mt-3 flex gap-2">
          <Button size="sm" variant="primary" onClick={() => { go({ name: 'result', id: toast.runId }); setToast(null) }}>Open result</Button>
          <Button size="sm" variant="ghost" onClick={() => setToast(null)}>Later</Button>
        </div>
        <p className="mt-2 text-xs text-text-tertiary">It stays in Activity.</p>
      </Card>
    </div>
  )

  const resultRun = screen.name === 'result' || screen.name === 'review' ? runs.find((r) => r.id === screen.id) : undefined

  return (
    <div className="min-h-screen bg-bg">
      {header}
      {screen.name === 'home' && homeScreen}
      {screen.name === 'activity' && activityScreen}
      {screen.name === 'result' && resultRun && resultScreen(resultRun)}
      {screen.name === 'review' && resultRun && reviewScreen(resultRun, screen.mode)}
      {screen.name === 'rediscover' && rediscoverScreen}
      {screen.name === 'grid' && gridScreen(screen.title, screen.keys)}
      {detail}
      {dialogEl}
      {toastEl}
    </div>
  )
}

function ReviewRow({ label, value, onChange, changeLabel = 'Change', changed }: { label: string; value: string; onChange?: () => void; changeLabel?: string; changed?: boolean }) {
  return (
    <div className="flex items-start gap-3 px-4 py-2.5">
      <dt className="w-28 shrink-0 text-text-tertiary">{label}</dt>
      <dd className="flex-1 text-text">
        {value}
        {changed && <span className="ml-2"><Badge variant="accent">Changed</Badge></span>}
      </dd>
      {onChange && <button className="shrink-0 text-sm font-medium text-accent hover:underline" onClick={onChange}>{changeLabel}</button>}
    </div>
  )
}

/** The ImageDetailModal shell, with the panel content passed in. */
function PhotoShell({
  title,
  date,
  photo,
  children,
  onClose,
  onPrev,
  onNext,
}: {
  title: string
  date: string
  photo: ReactNode
  children: ReactNode
  onClose: () => void
  onPrev?: () => void
  onNext?: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="fixed inset-0 z-50 backdrop-blur-sm md:flex md:items-center md:justify-center md:p-4" style={{ backgroundColor: 'rgba(0, 0, 0, 0.75)' }} onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-bg shadow-deep md:h-[92vh] md:w-[min(1400px,94vw)] md:rounded-card"
        style={{ backgroundColor: 'var(--color-background)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-none items-center justify-between gap-3 border-b border-border px-4 py-3 md:px-6 md:py-4">
          <h2 className="text-card-title text-text truncate">
            {title}
            <span className="ml-2 text-xs font-normal text-text-tertiary">{date}</span>
          </h2>
          <div className="flex items-center gap-2 shrink-0">
            <Button type="button" variant="secondary" size="sm" disabled={!onPrev} onClick={onPrev}>‹ Prev</Button>
            <Button type="button" variant="secondary" size="sm" disabled={!onNext} onClick={onNext}>Next ›</Button>
            <ModalCloseButton onClick={onClose} />
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[3fr_2fr] md:grid-rows-[minmax(0,1fr)] md:gap-6 md:p-6">
          <div className="flex flex-none flex-col gap-3 px-4 pb-3 pt-4 md:min-h-0 md:p-0">{photo}</div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col px-4 pb-4 md:p-0">
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto text-sm text-text-secondary">{children}</div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
