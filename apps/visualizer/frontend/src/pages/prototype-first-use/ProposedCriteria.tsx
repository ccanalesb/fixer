// PROTOTYPE — throwaway. Proposed Criteria page: culling profiles, Forecast and
// perspective rubrics on one page, all saved the same way. Every save makes a
// version and applies from the next run; photos already checked keep the
// decision they were made under until the photographer applies the change,
// through a Review and start that states the cost. Answers, scores and counts
// are synthetic and deterministic, recomputed from the edited values; nothing
// is written anywhere.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/badges/Badge'
import { Card } from '../../components/ui/Card/Card'
import { TabNav } from '../../components/ui/Tabs'
import { ModalCloseButton } from '../../components/image-view/ModalCloseButton'
import { AppHeader, Dialog, PageMain, PageTitle, ProgressBar, Proposed, SidePanel, TopNotice } from '../prototype-navigation/shared'
import type { ProtoPhoto } from '../prototype-navigation/state'
import { PROFILE } from './data'

const NAV = [
  { id: 'insights', label: 'Insights' },
  { id: 'images', label: 'Images' },
  { id: 'identity', label: 'Identity' },
  { id: 'processing', label: 'Processing' },
]

const STARTING_CRITERIA = 'Starting criteria from Fixer, not learned from you. Edit them anytime; changes apply from the next run.'
const TODAY = '2 Dec 2026'
const LEVELS = 7

/* ---------- Model ---------- */

type Join = 'all' | 'any'
interface Question {
  slug: string
  name: string
  question: string
  levels: string[]
}
interface ProfileValue {
  questions: Question[]
  rule: { dims: string[]; join: Join; atMost: number }
}
interface ForecastQ {
  lens: string
  text: string
  /** Linked questions follow their perspective's rubric; unlinked ones were written by hand. */
  linked: boolean
}
interface ForecastValue {
  threshold: number
  questions: ForecastQ[]
}
interface Version<T> {
  n: number
  date: string
  change: string
  by: 'fixer' | 'you'
  value: T
}
interface Profile {
  id: string
  name: string
  active: boolean
  removed: boolean
  versions: Version<ProfileValue>[]
  /** Fixer's own version, when Fixer shipped this profile. */
  fixer: ProfileValue | null
}
interface Rubric {
  lens: string
  versions: Version<string>[]
  fixer: string
}

/** Which version of each criterion a set of photos was decided and scored under. */
interface Snapshot {
  date: string
  profiles: { id: string; n: number }[]
  combine: Join
  forecastN: number
  rubricN: Record<string, number>
}
interface Resolved {
  profiles: { id: string; name: string; n: number; value: ProfileValue }[]
  combine: Join
  forecast: ForecastValue
  forecastN: number
  rubrics: Record<string, { n: number; text: string }>
  lenses: string[]
}

type ScopeId = 'street4' | 'street3'
const SCOPES: { id: ScopeId; label: string; count: number; seed: number }[] = [
  { id: 'street4', label: 'Street 4', count: 412, seed: 0 },
  { id: 'street3', label: 'Street 3', count: 412, seed: 1 },
]

const GENERIC_LEVELS = ['not there at all', 'barely there', 'hinted at', 'present but ordinary', 'clear', 'strong', 'decisive; the reason the photo works']

function last<T>(xs: T[]) {
  return xs[xs.length - 1]
}
const latest = <T,>(v: Version<T>[]) => last(v)
const at = <T,>(v: Version<T>[], n: number) => v.find((x) => x.n === n) ?? last(v)

const qKey = (q: Question) => `${q.slug}|${q.question}|${q.levels.join('/')}`
const fKey = (f: ForecastQ) => `forecast|${f.lens}|${f.text}`

function firstSentence(t: string) {
  const s = t.replace(/\s+/g, ' ').trim()
  const m = s.match(/^.*?[.!?](\s|$)/)
  return (m ? m[0] : s).trim().slice(0, 160)
}
/** The forecast question Fixer writes from a rubric. */
function forecastFrom(lens: string, rubric: string) {
  return `Is this photo likely to score well on ${lens}? ${firstSentence(rubric)}`
}

/* ---------- Synthetic answers ---------- */

const rnd = (s: number) => {
  const x = Math.sin(s * 12.9898 + 78.233) * 43758.5453
  return x - Math.floor(x)
}
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)
/** The level (1–7) the culling model gave photo i on a question. */
function answer(seed: number, i: number, slug: string) {
  const q = rnd(seed * 1000 + i + 1)
  const n = rnd((Math.abs(hash(slug)) % 997) + i * 7.1 + seed * 3.3)
  return Math.max(1, Math.min(LEVELS, Math.round(1 + 6 * (0.6 * q ** 4 + 0.4 * n ** 3))))
}
/** The score (1–10) the forecast predicts for photo i on a perspective. */
function forecastScore(seed: number, i: number, lens: string) {
  const q = rnd(seed * 1000 + i + 1)
  return Math.max(1, Math.min(10, Math.round(1 + 9 * (0.75 * q + 0.25 * rnd((Math.abs(hash(lens)) % 991) + i)))))
}

function profileSetsAside(v: ProfileValue, a: (slug: string) => number) {
  if (v.rule.dims.length === 0) return false
  const hits = v.rule.dims.map((d) => a(d) <= v.rule.atMost)
  return v.rule.join === 'all' ? hits.every(Boolean) : hits.some(Boolean)
}

type Outcome = 'kept' | 'aside-profile' | 'aside-forecast'

/** Decides every photo in a scope from stored answers. Null when a rule needs answers that do not exist yet. */
function decide(scope: (typeof SCOPES)[number], r: Resolved, answered: Set<string>): Outcome[] | null {
  for (const p of r.profiles) {
    for (const d of p.value.rule.dims) {
      const q = p.value.questions.find((x) => x.slug === d)
      if (!q || !answered.has(qKey(q))) return null
    }
  }
  const fqs = r.forecast.questions.filter((f) => r.lenses.includes(f.lens))
  if (fqs.some((f) => !answered.has(fKey(f)))) return null
  const out: Outcome[] = []
  for (let i = 0; i < scope.count; i++) {
    const votes = r.profiles.map((p) => profileSetsAside(p.value, (slug) => answer(scope.seed, i, slug)))
    const aside = votes.length > 0 && (r.combine === 'any' ? votes.some(Boolean) : votes.every(Boolean))
    if (aside) out.push('aside-profile')
    else if (fqs.length && !fqs.some((f) => forecastScore(scope.seed, i, f.lens) >= r.forecast.threshold)) out.push('aside-forecast')
    else out.push('kept')
  }
  return out
}

function diff(before: Outcome[], after: Outcome[]) {
  let toKept = 0
  let toAside = 0
  before.forEach((b, i) => {
    const wasKept = b === 'kept'
    const isKept = after[i] === 'kept'
    if (!wasKept && isKept) toKept++
    if (wasKept && !isKept) toAside++
  })
  return { toKept, toAside }
}

/** What the AI would have to do: labels of the questions and rubrics with no stored answers or scores. */
interface AiWork {
  culling: string[]
  forecast: string[]
  scores: string[]
  reusedQuestions: number
  reusedForecast: number
  reusedScores: number
}
function aiWork(r: Resolved, answered: Set<string>, scored: Record<string, string>): AiWork {
  const culling: string[] = []
  let reusedQuestions = 0
  const seen = new Set<string>()
  for (const p of r.profiles) {
    for (const q of p.value.questions) {
      const k = qKey(q)
      if (seen.has(k)) continue
      seen.add(k)
      if (answered.has(k)) reusedQuestions++
      else culling.push(r.profiles.length > 1 ? `${q.name || 'New question'} (${p.name})` : q.name || 'New question')
    }
  }
  const fqs = r.forecast.questions.filter((f) => r.lenses.includes(f.lens))
  const forecast = fqs.filter((f) => !answered.has(fKey(f))).map((f) => f.lens)
  const scores = r.lenses.filter((l) => r.rubrics[l] && scored[l] !== r.rubrics[l].text)
  return { culling, forecast, scores, reusedQuestions, reusedForecast: fqs.length - forecast.length, reusedScores: r.lenses.length - scores.length }
}

function aiMinutes(w: Pick<AiWork, 'culling' | 'forecast' | 'scores'>, count: number, kept: number) {
  // Illustrative pace on this Mac: culling answers ~1.5 s a photo, forecast ~2 s a kept photo, a score ~3.3 s.
  return (w.culling.length ? (count * 1.5) / 60 : 0) + (w.forecast.length ? (kept * 2) / 60 : 0) + (w.scores.length * kept * 3.3) / 60
}
const mins = (m: number) => `about ${Math.max(1, Math.round(m))} minute${Math.round(m) > 1 ? 's' : ''}`

/* ---------- Seed data ---------- */

function levelsFor(slug: string) {
  return [...(PROFILE.levelText[slug] ?? GENERIC_LEVELS)]
}
const V3: ProfileValue = {
  questions: PROFILE.dimensions.map((d) => ({ slug: d.slug, name: d.name, question: d.question, levels: levelsFor(d.slug) })),
  rule: { dims: [...PROFILE.filterDimensions], join: 'all', atMost: PROFILE.failsAtMost },
}
const OLD_CONNOTATION = 'Does the image suggest anything beyond what it literally shows?'
const V1: ProfileValue = {
  questions: V3.questions.map((q) => (q.slug === 'connotation' ? { ...q, question: OLD_CONNOTATION } : q)),
  rule: { ...V3.rule, atMost: 2 },
}
const V2: ProfileValue = { questions: V3.questions, rule: { ...V3.rule, atMost: 2 } }

const FALLBACK_LENSES = [
  { name: 'Street', active: true, description: 'A street photography critic in the lineage of Magnum and the post-war humanists. Evaluates photos for moment, geometry and surprise.' },
  { name: 'Documentary', active: true, description: 'A documentary photography critic in the Magnum tradition. Evaluates photos for their power as human witness.' },
  { name: 'Framing', active: false, description: 'Evaluates the use of a natural framing device, such as doorways, windows or shadows, arranged to enclose the primary subject.' },
]

function ruleText(v: ProfileValue) {
  const names = v.rule.dims.map((d) => v.questions.find((q) => q.slug === d)?.name ?? d)
  if (names.length === 0) return 'never sets a photo aside'
  const list = names.length === 1 ? names[0] : `${v.rule.join === 'all' ? 'all of' : 'any of'} ${names.join(', ')}`
  return `${list} ${v.rule.atMost} or lower`
}

function describeProfileChange(old: ProfileValue, next: ProfileValue) {
  const parts: string[] = []
  if (JSON.stringify(old.rule) !== JSON.stringify(next.rule)) parts.push(`Set aside when ${ruleText(next)} (was ${ruleText(old)})`)
  for (const q of next.questions) {
    const o = old.questions.find((x) => x.slug === q.slug)
    if (!o) parts.push(`Added ${q.name || 'a question'}`)
    else if (o.question !== q.question) parts.push(`Reworded ${q.name}`)
    else if (o.levels.join() !== q.levels.join()) parts.push(`Changed the levels of ${q.name}`)
  }
  for (const o of old.questions) if (!next.questions.some((q) => q.slug === o.slug)) parts.push(`Removed ${o.name}`)
  return parts.join(' · ') || 'No change'
}
function describeForecastChange(old: ForecastValue, next: ForecastValue) {
  const parts: string[] = []
  if (old.threshold !== next.threshold) parts.push(`Keep photos likely to reach ${next.threshold}+ (was ${old.threshold}+)`)
  for (const f of next.questions) {
    const o = old.questions.find((x) => x.lens === f.lens)
    if (!o || o.text !== f.text) parts.push(f.linked ? `Updated the ${f.lens} question from its rubric` : `Rewrote the ${f.lens} question`)
    else if (o.linked !== f.linked) parts.push(f.linked ? `Linked the ${f.lens} question to its rubric` : `Unlinked the ${f.lens} question`)
  }
  return parts.join(' · ') || 'No change'
}

/* ---------- Editing ---------- */

type Editing =
  | { kind: 'profile'; id: string; name: string; draft: ProfileValue; note?: string }
  | { kind: 'setup'; active: Record<string, boolean>; combine: Join }
  | { kind: 'forecast'; draft: ForecastValue; note?: string }
  | { kind: 'rubric'; lens: string; draft: string; note?: string; forecastChoice: 'update' | 'keep' | null }

type HistoryOf = { kind: 'profile'; id: string } | { kind: 'forecast' } | { kind: 'rubric'; lens: string }
type Screen = 'page' | 'review' | 'running' | 'done'

interface RunRecord {
  label: string
  snap: Snapshot
}
interface ApplyResult {
  scopes: ScopeId[]
  toKept: number
  toAside: number
  newAnswers: number
  newScores: number
  under: string
  before: string
  changed: { scope: ScopeId; i: number; before: Outcome; after: Outcome }[]
}

export function ProposedCriteria({
  photos,
  lenses: lensesIn,
  onBack,
}: {
  photos: ProtoPhoto[]
  lenses: { name: string; active: boolean; description: string }[]
  onBack?: () => void
}) {
  const lenses = lensesIn.length ? lensesIn : FALLBACK_LENSES
  const activeLenses = lenses.filter((l) => l.active).map((l) => l.name)

  const [profiles, setProfiles] = useState<Profile[]>(() => [
    {
      id: 'default',
      name: PROFILE.name,
      active: true,
      removed: false,
      fixer: V1,
      versions: [
        { n: 1, date: '20 Oct 2026', change: 'Fixer’s starting version', by: 'fixer', value: V1 },
        { n: 2, date: '28 Oct 2026', change: 'Reworded Connotation', by: 'you', value: V2 },
        { n: 3, date: '18 Nov 2026', change: `Set aside when ${ruleText(V3)} (was ${ruleText(V2)})`, by: 'you', value: V3 },
      ],
    },
  ])
  const [combine, setCombine] = useState<Join>('any')
  const fixerForecast: ForecastValue = useMemo(
    () => ({ threshold: 8, questions: lenses.map((l) => ({ lens: l.name, text: forecastFrom(l.name, l.description), linked: true })) }),
    [lenses],
  )
  const [forecast, setForecast] = useState<Version<ForecastValue>[]>(() => [
    { n: 1, date: '20 Oct 2026', change: 'Fixer’s starting version, written from its perspectives', by: 'fixer', value: fixerForecast },
  ])
  const [rubrics, setRubrics] = useState<Rubric[]>(() =>
    lenses.map((l) => ({ lens: l.name, fixer: l.description, versions: [{ n: 1, date: '20 Oct 2026', change: 'Fixer’s starting version', by: 'fixer', value: l.description }] })),
  )

  const firstSnap = (profileN: number, date: string): Snapshot => ({
    date,
    profiles: [{ id: 'default', n: profileN }],
    combine: 'any',
    forecastN: 1,
    rubricN: Object.fromEntries(lenses.map((l) => [l.name, 1])),
  })
  const [snap, setSnap] = useState<Record<ScopeId, Snapshot>>(() => ({ street4: firstSnap(3, '1 Dec 2026'), street3: firstSnap(1, '24 Oct 2026') }))
  const [prevSnap, setPrevSnap] = useState<Partial<Record<ScopeId, Snapshot>>>({})
  const [runs, setRuns] = useState<RunRecord[]>(() => [
    { label: 'Street 3 · 24 Oct', snap: firstSnap(1, '24 Oct 2026') },
    { label: 'Street 4 · 1 Dec', snap: firstSnap(3, '1 Dec 2026') },
  ])
  const [answered, setAnswered] = useState<Record<ScopeId, Set<string>>>(() => {
    const f = fixerForecast.questions.map(fKey)
    return { street4: new Set([...V3.questions.map(qKey), ...f]), street3: new Set([...V1.questions.map(qKey), ...f]) }
  })
  const [scored, setScored] = useState<Record<ScopeId, Record<string, string>>>(() => {
    const s = Object.fromEntries(lenses.map((l) => [l.name, l.description]))
    return { street4: { ...s }, street3: { ...s } }
  })

  const [editing, setEditing] = useState<Editing | null>(null)
  const [history, setHistory] = useState<HistoryOf | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [screen, setScreen] = useState<Screen>('page')
  const [openPhoto, setOpenPhoto] = useState<{ scope: ScopeId; i: number } | null>(null)

  /* ----- resolving criteria ----- */

  const live = profiles.filter((p) => !p.removed)
  const resolveFrom = (s: Snapshot): Resolved => ({
    profiles: s.profiles.map((x) => {
      const p = profiles.find((pp) => pp.id === x.id)!
      return { id: p.id, name: p.name, n: x.n, value: at(p.versions, x.n).value }
    }),
    combine: s.combine,
    forecast: at(forecast, s.forecastN).value,
    forecastN: s.forecastN,
    rubrics: Object.fromEntries(rubrics.map((r) => [r.lens, { n: s.rubricN[r.lens] ?? 1, text: at(r.versions, s.rubricN[r.lens] ?? 1).value }])),
    lenses: activeLenses,
  })
  const current = (ids?: string[], comb: Join = combine): Resolved => ({
    profiles: live
      .filter((p) => (ids ? ids.includes(p.id) : p.active))
      .map((p) => ({ id: p.id, name: p.name, n: latest(p.versions).n, value: latest(p.versions).value })),
    combine: comb,
    forecast: latest(forecast).value,
    forecastN: latest(forecast).n,
    rubrics: Object.fromEntries(rubrics.map((r) => [r.lens, { n: latest(r.versions).n, text: latest(r.versions).value }])),
    lenses: activeLenses,
  })
  const toSnap = (r: Resolved): Snapshot => ({
    date: TODAY,
    profiles: r.profiles.map((p) => ({ id: p.id, n: p.n })),
    combine: r.combine,
    forecastN: r.forecastN,
    rubricN: Object.fromEntries(Object.entries(r.rubrics).map(([k, v]) => [k, v.n])),
  })
  const underLabel = (s: Snapshot) => {
    const r = resolveFrom(s)
    return [...r.profiles.map((p) => `${p.name} v${p.n}`), `Forecast v${r.forecastN}`].join(' · ')
  }
  const isStale = (id: ScopeId) => JSON.stringify({ ...toSnap(current()), date: '' }) !== JSON.stringify({ ...snap[id], date: '' })

  /** The criteria as they would be with the draft saved. */
  const withDraft = (e: Editing): Resolved => {
    const base = current()
    if (e.kind === 'profile') {
      const exists = base.profiles.some((p) => p.id === e.id)
      return {
        ...base,
        profiles: exists ? base.profiles.map((p) => (p.id === e.id ? { ...p, name: e.name, value: e.draft } : p)) : base.profiles,
      }
    }
    if (e.kind === 'setup') return current(live.filter((p) => e.active[p.id]).map((p) => p.id), e.combine)
    if (e.kind === 'forecast') return { ...base, forecast: e.draft }
    const next = { ...base, rubrics: { ...base.rubrics, [e.lens]: { n: base.rubrics[e.lens].n + 1, text: e.draft } } }
    if (e.forecastChoice === 'update') next.forecast = withForecastFromRubric(base.forecast, e.lens, e.draft)
    return next
  }

  /** The effect of the draft on photos already checked in Street 4, against the saved criteria. */
  const impact = editing ? impactOf(editing) : null
  function impactOf(e: Editing) {
    const scope = SCOPES[0]
    const a = answered[scope.id]
    const before = current()
    const after = withDraft(e)
    const db = decide(scope, before, a)
    const da = decide(scope, after, a)
    const keptNow = (db ?? decide(scope, resolveFrom(snap[scope.id]), a) ?? []).filter((o) => o === 'kept').length
    const wb = aiWork(before, a, scored[scope.id])
    const wa = aiWork(after, a, scored[scope.id])
    const only = (x: string[], y: string[]) => x.filter((v) => !y.includes(v))
    const ai = { culling: only(wa.culling, wb.culling), forecast: only(wa.forecast, wb.forecast), scores: only(wa.scores, wb.scores) }
    return {
      scope,
      instant: db && da ? diff(db, da) : null,
      ai,
      kept: keptNow,
      minutes: aiMinutes(ai, scope.count, keptNow),
    }
  }

  /* ----- saving ----- */

  const save = () => {
    if (!editing) return
    const e = editing
    if (e.kind === 'profile') {
      const p = profiles.find((x) => x.id === e.id)!
      const old = latest(p.versions)
      const n = old.n + 1
      setProfiles(profiles.map((x) => (x.id === e.id ? { ...x, name: e.name, versions: [...x.versions, { n, date: TODAY, by: 'you', change: e.note ?? describeProfileChange(old.value, e.draft), value: e.draft }] } : x)))
      setSaved(`${e.name} saved as v${n}.`)
    } else if (e.kind === 'setup') {
      setProfiles(profiles.map((p) => ({ ...p, active: !!e.active[p.id] })))
      setCombine(e.combine)
      setSaved('Active culling profiles saved.')
    } else if (e.kind === 'forecast') {
      const old = latest(forecast)
      setForecast([...forecast, { n: old.n + 1, date: TODAY, by: 'you', change: e.note ?? describeForecastChange(old.value, e.draft), value: e.draft }])
      setSaved(`Forecast saved as v${old.n + 1}.`)
    } else {
      const r = rubrics.find((x) => x.lens === e.lens)!
      const n = latest(r.versions).n + 1
      setRubrics(rubrics.map((x) => (x.lens === e.lens ? { ...x, versions: [...x.versions, { n, date: TODAY, by: 'you', change: e.note ?? 'Edited the rubric', value: e.draft }] } : x)))
      let msg = `${e.lens} rubric saved as v${n}.`
      if (e.forecastChoice === 'update') {
        const old = latest(forecast)
        setForecast([...forecast, { n: old.n + 1, date: TODAY, by: 'you', change: `Updated the ${e.lens} question from its rubric`, value: withForecastFromRubric(old.value, e.lens, e.draft) }])
        msg += ` Forecast saved as v${old.n + 1}.`
      }
      setSaved(msg)
    }
    setEditing(null)
  }

  const duplicate = (src: Profile) => {
    const v = latest(src.versions)
    const id = `p${Date.now()}`
    setProfiles([...profiles, { id, name: `${src.name} (copy)`, active: false, removed: false, fixer: null, versions: [{ n: 1, date: TODAY, by: 'you', change: `Duplicated from ${src.name} v${v.n}`, value: v.value }] }])
  }
  const blank = () => {
    const id = `p${Date.now()}`
    const value: ProfileValue = { questions: [{ slug: `${id}-q1`, name: '', question: '', levels: [...GENERIC_LEVELS] }], rule: { dims: [], join: 'all', atMost: 3 } }
    setProfiles([...profiles, { id, name: 'New culling profile', active: false, removed: false, fixer: null, versions: [{ n: 1, date: TODAY, by: 'you', change: 'Started blank', value }] }])
    setEditing({ kind: 'profile', id, name: 'New culling profile', draft: value })
  }
  const remove = (id: string) => setProfiles(profiles.map((p) => (p.id === id ? { ...p, removed: true, active: false } : p)))
  const restoreRemoved = (id: string) =>
    setProfiles(
      profiles.map((p) =>
        p.id === id && p.fixer ? { ...p, removed: false, versions: [...p.versions, { n: latest(p.versions).n + 1, date: TODAY, by: 'you', change: 'Restored Fixer’s version', value: p.fixer }] } : p,
      ),
    )

  /* ----- apply to photos already checked ----- */

  const [runScopes, setRunScopes] = useState<ScopeId[]>(['street4'])
  const [runProfiles, setRunProfiles] = useState<string[]>([])
  const [runCombine, setRunCombine] = useState<Join>('any')
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState<ApplyResult | null>(null)
  const [lrPreview, setLrPreview] = useState(false)
  const [lrWritten, setLrWritten] = useState(false)

  const openReview = () => {
    setRunProfiles(live.filter((p) => p.active).map((p) => p.id))
    setRunCombine(combine)
    const stale = SCOPES.filter((s) => isStale(s.id)).map((s) => s.id)
    setRunScopes(stale.includes('street4') || stale.length === 0 ? ['street4'] : [stale[0]])
    setEditing(null)
    setHistory(null)
    setOpenPhoto(null)
    setScreen('review')
  }

  const plan = useMemo(() => {
    const r = current(runProfiles, runCombine)
    const rows = runScopes.map((id) => {
      const scope = SCOPES.find((s) => s.id === id)!
      const before = decide(scope, resolveFrom(snap[id]), answered[id])!
      const after = decide(scope, r, answered[id])
      const kept = before.filter((o) => o === 'kept').length
      const w = aiWork(r, answered[id], scored[id])
      return { scope, before, after, kept, w, minutes: aiMinutes(w, scope.count, kept) }
    })
    return { r, rows }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runScopes, runProfiles, runCombine, profiles, forecast, rubrics, snap, answered, scored, screen])

  const planNeedsAi = plan.rows.some((x) => x.w.culling.length || x.w.forecast.length || x.w.scores.length)

  useEffect(() => {
    if (screen !== 'running') return
    if (progress >= 100) {
      finishApply()
      return
    }
    const t = setTimeout(() => setProgress((p) => Math.min(100, p + (planNeedsAi ? 10 : 34))), planNeedsAi ? 400 : 200)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, progress])

  function finishApply() {
    const r = plan.r
    const nextAnswered = { ...answered }
    const nextScored = { ...scored }
    const nextSnap = { ...snap }
    const nextPrev = { ...prevSnap }
    let toKept = 0
    let toAside = 0
    let newAnswers = 0
    let newScores = 0
    const changed: ApplyResult['changed'] = []
    const newKeys = [...r.profiles.flatMap((p) => p.value.questions.map(qKey)), ...r.forecast.questions.map(fKey)]
    for (const row of plan.rows) {
      const id = row.scope.id
      nextAnswered[id] = new Set([...answered[id], ...newKeys])
      const after = decide(row.scope, r, nextAnswered[id])!
      const d = diff(row.before, after)
      toKept += d.toKept
      toAside += d.toAside
      if (row.w.culling.length) newAnswers += row.scope.count
      const keptAfter = after.filter((o) => o === 'kept').length
      newScores += row.w.scores.length * keptAfter
      row.before.forEach((b, i) => {
        if ((b === 'kept') !== (after[i] === 'kept')) changed.push({ scope: id, i, before: b, after: after[i] })
      })
      nextScored[id] = Object.fromEntries(Object.entries(r.rubrics).map(([k, v]) => [k, v.text]))
      nextPrev[id] = snap[id]
      nextSnap[id] = toSnap(r)
    }
    setResult({
      scopes: plan.rows.map((x) => x.scope.id),
      toKept,
      toAside,
      newAnswers,
      newScores,
      under: underLabel(toSnap(r)),
      before: plan.rows.map((x) => `${x.scope.label}: ${underLabel(snap[x.scope.id])}`).join('; '),
      changed,
    })
    setAnswered(nextAnswered)
    setScored(nextScored)
    setPrevSnap(nextPrev)
    setSnap(nextSnap)
    setRuns([...runs, ...plan.rows.map((x) => ({ label: `${x.scope.label} · re-decided ${TODAY.slice(0, 5)}`, snap: toSnap(r) }))])
    setLrWritten(false)
    setScreen('done')
  }

  /* ----- photo detail ----- */

  const photoFor = (scope: ScopeId, i: number) => photos[(i + (scope === 'street3' ? 6 : 0)) % Math.max(1, photos.length)]
  const outcomeOf = (scope: ScopeId, s: Snapshot, i: number) => decide(SCOPES.find((x) => x.id === scope)!, resolveFrom(s), answered[scope])?.[i] ?? 'kept'

  const header = (
    <AppHeader
      items={NAV}
      active="insights"
      onNav={() => {
        if (onBack) onBack()
      }}
    />
  )

  /* ---------- Review and start ---------- */

  if (screen === 'review' || screen === 'running') {
    const changes = changesSince(plan.rows.map((x) => snap[x.scope.id]))
    const instantRows = plan.rows.filter((x) => x.after)
    const toKept = instantRows.reduce((s, x) => s + diff(x.before, x.after!).toKept, 0)
    const toAside = instantRows.reduce((s, x) => s + diff(x.before, x.after!).toAside, 0)
    const total = plan.rows.reduce((s, x) => s + x.minutes, 0)
    const cullRows = plan.rows.filter((x) => x.w.culling.length)
    const fcRows = plan.rows.filter((x) => x.w.forecast.length)
    const scRows = plan.rows.filter((x) => x.w.scores.length)
    return (
      <div className="min-h-screen bg-bg">
        {header}
        <PageMain>
          <PageTitle
            title="Review and start"
            subtitle="Apply your saved criteria to photos Fixer has already checked. Until you start, they keep the decision they have."
            actions={screen === 'review' ? <Button size="sm" onClick={() => setScreen('page')}>‹ Back to Criteria</Button> : undefined}
          />
          <div className="mx-auto max-w-3xl space-y-4">
            <Card>
              <h3 className="font-semibold text-text">Which photos</h3>
              <div className="mt-3 rounded-card border border-border divide-y divide-border">
                {SCOPES.map((s) => (
                  <label key={s.id} className="flex items-center gap-3 p-3.5 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={screen === 'running'}
                      checked={runScopes.includes(s.id)}
                      onChange={(e) => setRunScopes(e.target.checked ? [...runScopes, s.id] : runScopes.filter((x) => x !== s.id))}
                    />
                    <div className="flex-1">
                      <div className="text-sm font-medium text-text">{s.label}</div>
                      <div className="text-xs text-text-tertiary">Decided under {underLabel(snap[s.id])} · {snap[s.id].date}</div>
                    </div>
                    {isStale(s.id) ? <Badge variant="accent">Newer criteria saved</Badge> : <Badge>Up to date</Badge>}
                    <span className="text-sm text-text-secondary tabular-nums">{s.count} photos</span>
                  </label>
                ))}
              </div>
              <h3 className="mt-5 font-semibold text-text">Culling profiles for this run<Proposed /></h3>
              <p className="text-sm text-text-tertiary">Starts with your active profiles; choosing here changes only this run.</p>
              <div className="mt-2 space-y-1.5">
                {live.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm text-text">
                    <input
                      type="checkbox"
                      disabled={screen === 'running'}
                      checked={runProfiles.includes(p.id)}
                      onChange={(e) => setRunProfiles(e.target.checked ? [...runProfiles, p.id] : runProfiles.filter((x) => x !== p.id))}
                    />
                    {p.name} <span className="text-text-tertiary">v{latest(p.versions).n}</span>
                  </label>
                ))}
              </div>
              {runProfiles.length > 1 && <CombineChoice value={runCombine} onChange={setRunCombine} disabled={screen === 'running'} />}
            </Card>

            <dl className="rounded-card border border-border divide-y divide-border text-sm bg-bg">
              <ReviewRow label="Photos" value={plan.rows.length ? plan.rows.map((x) => `${x.scope.label} · ${x.scope.count}`).join(', ') : 'None chosen'} />
              <ReviewRow label="Changed since" value={changes.length ? changes.join(' · ') : 'Nothing changed in the saved criteria; only the choices for this run.'} />
              <ReviewRow
                label="No AI needed"
                value={
                  instantRows.length
                    ? `Re-deciding from stored answers: ${toKept} set aside would be kept, ${toAside} kept would be set aside. Instant.`
                    : 'The new count is known once the AI has given the new answers below.'
                }
                tag={<Badge variant="success">No AI · instant</Badge>}
              />
              <ReviewRow
                label="Reused"
                value={plan.rows
                  .map(
                    (x) =>
                      `${x.scope.label}: answers to ${x.w.reusedQuestions} unchanged question${x.w.reusedQuestions === 1 ? '' : 's'} are reused` +
                      (x.w.reusedForecast ? `, forecast answers on ${x.w.reusedForecast} perspective${x.w.reusedForecast === 1 ? '' : 's'}` : '') +
                      (x.w.reusedScores ? `, scores on ${x.w.reusedScores} unchanged perspective${x.w.reusedScores === 1 ? '' : 's'}` : ''),
                  )
                  .join(' · ')}
              />
              <ReviewRow
                label="New from the AI"
                value={
                  planNeedsAi
                    ? [
                        ...cullRows.map((x) => `${x.scope.label}: new answers for ${x.scope.count} photos (${x.w.culling.join(', ')})`),
                        ...fcRows.map((x) => `${x.scope.label}: new forecast answers for ${x.kept} kept photos (${x.w.forecast.join(', ')})`),
                        ...scRows.map((x) => `${x.scope.label}: new scores for ${x.kept} kept photos (${x.w.scores.join(', ')})`),
                      ].join(' · ')
                    : 'Nothing. Every answer and score this run needs is already stored.'
                }
                tag={planNeedsAi ? <Badge variant="warning">Needs AI</Badge> : undefined}
              />
              {planNeedsAi && (
                <ReviewRow
                  label="AI"
                  value={[cullRows.length && 'laya-base on this Mac (culling answers)', (fcRows.length || scRows.length) && 'qwen2.5vl:7b on this Mac (forecast and scores)'].filter(Boolean).join(' · ')}
                />
              )}
              <ReviewRow label="Takes about" value={planNeedsAi ? `${mins(total)} on this Mac` : 'A few seconds. No AI needed.'} />
              <ReviewRow label="Lightroom" value="Nothing is written. You decide on the result." />
            </dl>

            {screen === 'running' ? (
              <Card>
                <ProgressBar value={progress} label={planNeedsAi ? 'Asking the AI for the new answers, then re-deciding' : 'Re-deciding from stored answers (no AI)'} />
                <p className="mt-2 text-xs text-text-tertiary">The prototype speeds this up.</p>
              </Card>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  disabled={plan.rows.length === 0}
                  onClick={() => {
                    setProgress(0)
                    setScreen('running')
                  }}
                >
                  Start
                </Button>
                <Button onClick={() => setScreen('page')}>Not now</Button>
                <span className="text-xs text-text-tertiary">The numbers here are illustrative.</span>
              </div>
            )}
          </div>
        </PageMain>
      </div>
    )
  }

  /* ---------- Result ---------- */

  if (screen === 'done' && result) {
    return (
      <div className="min-h-screen bg-bg">
        {header}
        {lrWritten && <TopNotice>Written to Lightroom (in this prototype, nothing is). Each photo shows what Fixer wrote, with Undo.</TopNotice>}
        <PageMain>
          <PageTitle
            title={`${result.scopes.map((s) => SCOPES.find((x) => x.id === s)!.label).join(' and ')}: re-decided`}
            subtitle={`Now decided under ${result.under}. Before: ${result.before}.`}
            actions={<Button size="sm" onClick={() => setScreen('page')}>‹ Back to Criteria</Button>}
          />
          <div className="mx-auto max-w-3xl space-y-4">
            <Card>
              <dl className="divide-y divide-border text-sm">
                <ReviewRow label="Now kept" value={`${result.toKept} photos that were set aside`} />
                <ReviewRow label="Now set aside" value={`${result.toAside} photos that were kept`} />
                <ReviewRow label="From the AI" value={result.newAnswers || result.newScores ? [result.newAnswers && `new answers for ${result.newAnswers} photos`, result.newScores && `${result.newScores} new scores`].filter(Boolean).join(' · ') : 'Nothing; re-decided from stored answers.'} />
                <ReviewRow label="Lightroom" value={lrWritten ? 'Written, after your preview.' : 'Nothing is written. You decide on the result.'} />
              </dl>
              {!lrWritten && (
                <div className="mt-4">
                  <Button size="sm" variant="primary" disabled={result.changed.length === 0} onClick={() => setLrPreview(true)}>Preview what Lightroom would get…</Button>
                </div>
              )}
            </Card>
            <Card>
              <h3 className="font-semibold text-text">Photos whose decision changed</h3>
              {result.changed.length === 0 ? (
                <p className="mt-1 text-sm text-text-secondary">No photo changed decision.</p>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  {result.changed.slice(0, 12).map((c) => (
                    <Thumb key={`${c.scope}-${c.i}`} photo={photoFor(c.scope, c.i)} label={c.after === 'kept' ? 'Now kept' : 'Now set aside'} onClick={() => setOpenPhoto({ scope: c.scope, i: c.i })} />
                  ))}
                </div>
              )}
            </Card>
          </div>
        </PageMain>
        {lrPreview && (
          <Dialog
            title="What Lightroom would get"
            onClose={() => setLrPreview(false)}
            actions={
              <>
                <Button size="sm" variant="ghost" onClick={() => setLrPreview(false)}>Not now</Button>
                <Button size="sm" variant="primary" onClick={() => { setLrWritten(true); setLrPreview(false) }}>Write these {result.toKept + result.toAside} changes</Button>
              </>
            }
          >
            <p>{result.toKept} photos: the Rejected flag Fixer set is removed.</p>
            <p>{result.toAside} photos: flagged Rejected.</p>
            <p className="text-xs text-text-tertiary">Photos you kept by hand are left as they are. Every change can be undone from the photo.</p>
          </Dialog>
        )}
        {openPhoto && renderPhoto()}
      </div>
    )
  }

  /* ---------- The Criteria page ---------- */

  function renderPhoto() {
    if (!openPhoto) return null
    const { scope, i } = openPhoto
    const s = snap[scope]
    const outcome = outcomeOf(scope, s, i)
    const prev = prevSnap[scope]
    const prevOutcome = prev ? outcomeOf(scope, prev, i) : null
    return (
      <CheckedPhotoModal
        photo={photoFor(scope, i)}
        outcome={outcome}
        reason={reasonFor(scope, i, resolveFrom(s))}
        under={`${underLabel(s)} · ${s.date}`}
        before={prev && prevOutcome ? `${prevOutcome === 'kept' ? 'Kept' : 'Set aside'} under ${underLabel(prev)}` : null}
        newer={isStale(scope) ? newerLabel(s) : null}
        onApply={openReview}
        onClose={() => setOpenPhoto(null)}
      />
    )
  }

  function reasonFor(scope: ScopeId, i: number, r: Resolved) {
    const seed = SCOPES.find((x) => x.id === scope)!.seed
    const o = decide(SCOPES.find((x) => x.id === scope)!, r, answered[scope])?.[i]
    if (o === 'aside-profile') {
      const p = r.profiles.find((pp) => profileSetsAside(pp.value, (slug) => answer(seed, i, slug))) ?? r.profiles[0]
      const dims = p.value.rule.dims.map((d) => `${p.value.questions.find((q) => q.slug === d)?.name} ${answer(seed, i, d)}/${LEVELS}`).join(', ')
      return `${p.name}: ${dims}. Its rule sets aside photos with ${ruleText(p.value)}.`
    }
    if (o === 'aside-forecast') return `Forecast: not likely to reach ${r.forecast.threshold}+ on any active perspective.`
    return 'Kept: passes the culling profile and the Forecast.'
  }

  function newerLabel(s: Snapshot) {
    const parts: string[] = []
    for (const x of s.profiles) {
      const p = profiles.find((pp) => pp.id === x.id)!
      const l = latest(p.versions)
      if (l.n !== x.n) parts.push(`${p.name} v${l.n} (saved ${l.date}: ${l.change})`)
    }
    const f = latest(forecast)
    if (f.n !== s.forecastN) parts.push(`Forecast v${f.n} (saved ${f.date})`)
    for (const r of rubrics) if (latest(r.versions).n !== (s.rubricN[r.lens] ?? 1)) parts.push(`${r.lens} rubric v${latest(r.versions).n}`)
    if (!parts.length) parts.push('a different choice of active profiles')
    return parts.join(' · ')
  }

  function changesSince(snaps: Snapshot[]) {
    const out = new Set<string>()
    for (const s of snaps) {
      for (const x of s.profiles) {
        const p = profiles.find((pp) => pp.id === x.id)!
        p.versions.filter((v) => v.n > x.n).forEach((v) => out.add(`${p.name} v${v.n}: ${v.change}`))
      }
      forecast.filter((v) => v.n > s.forecastN).forEach((v) => out.add(`Forecast v${v.n}: ${v.change}`))
      for (const r of rubrics) r.versions.filter((v) => v.n > (s.rubricN[r.lens] ?? 1)).forEach((v) => out.add(`${r.lens} rubric v${v.n}: ${v.change}`))
    }
    return [...out]
  }

  const anyStale = SCOPES.some((s) => isStale(s.id))
  const fc = latest(forecast)
  const activeLive = live.filter((p) => p.active)
  const removedDefault = profiles.find((p) => p.removed && p.fixer)

  const impactBox = impact && (
    <ImpactBox
      scopeLabel={impact.scope.label}
      count={impact.scope.count}
      kept={impact.kept}
      instant={impact.instant}
      ai={impact.ai}
      minutes={impact.minutes}
    />
  )
  const saveBar = (extra?: ReactNode) => (
    <div className="mt-4 space-y-3 border-t border-border pt-4">
      {impactBox}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" onClick={save}>Save</Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
        {extra}
      </div>
      <p className="text-xs text-text-tertiary">Saving makes a new version and applies from the next run. Photos already checked keep their decision until you apply it to them.<Proposed /></p>
    </div>
  )

  return (
    <div className="min-h-screen bg-bg">
      {header}
      {saved && (
        <TopNotice
          action={
            <div className="flex gap-2">
              <Button size="sm" variant="primary" onClick={openReview}>Apply to photos already checked…</Button>
              <Button size="sm" variant="ghost" onClick={() => setSaved(null)}>Close</Button>
            </div>
          }
        >
          {saved} It applies from the next run; photos already checked keep their decision.<Proposed />
        </TopNotice>
      )}
      <PageMain>
        <PageTitle
          title="Criteria"
          subtitle={STARTING_CRITERIA}
          actions={onBack ? <Button size="sm" onClick={onBack}>‹ Insights</Button> : undefined}
        />
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <div className="space-y-6">
            {/* Culling profiles */}
            <Card>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-card-title text-text">Culling profiles</h3>
                  <p className="text-sm text-text-tertiary">Questions the culling model answers for every photo on a {LEVELS}-level scale, and the rule that sets photos aside.</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" onClick={blank}>New blank profile<Proposed /></Button>
                </div>
              </div>

              <div className="mt-4 divide-y divide-border rounded-card border border-border">
                {live.map((p) => {
                  const v = latest(p.versions)
                  const isEditing = editing?.kind === 'profile' && editing.id === p.id
                  const setupDraft = editing?.kind === 'setup' ? editing : null
                  const activeNow = setupDraft ? !!setupDraft.active[p.id] : p.active
                  return (
                    <div key={p.id} className="p-4">
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="flex items-center gap-2 text-sm cursor-pointer" title="Active profiles are used by every run unless a run chooses otherwise">
                          <input
                            type="checkbox"
                            aria-label={`${p.name} active`}
                            checked={activeNow}
                            onChange={(e) => {
                              const base = setupDraft ?? { kind: 'setup' as const, active: Object.fromEntries(live.map((x) => [x.id, x.active])), combine }
                              setEditing({ ...base, active: { ...base.active, [p.id]: e.target.checked } })
                            }}
                          />
                        </label>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-text">
                            {p.name} <span className="font-normal text-text-tertiary">v{v.n}</span>
                          </div>
                          <div className="text-xs text-text-tertiary">Sets aside when {ruleText(v.value)} · {v.value.questions.length} questions · saved {v.date}</div>
                        </div>
                        {activeNow ? <Badge variant="success">Active</Badge> : <Badge>Off</Badge>}
                        <div className="flex gap-3 text-sm font-medium text-accent">
                          <button className="hover:underline" onClick={() => setEditing({ kind: 'profile', id: p.id, name: p.name, draft: v.value })}>Edit</button>
                          <button className="hover:underline" onClick={() => duplicate(p)}>Duplicate</button>
                          <button className="hover:underline" onClick={() => setHistory({ kind: 'profile', id: p.id })}>History</button>
                          {live.length > 1 && <button className="hover:underline" onClick={() => remove(p.id)}>Remove</button>}
                        </div>
                      </div>
                      {isEditing && editing.kind === 'profile' && (
                        <ProfileEditor
                          e={editing}
                          onChange={setEditing}
                          footer={saveBar(
                            p.fixer && (
                              <Button size="sm" variant="ghost" onClick={() => setEditing({ ...editing, draft: p.fixer!, note: 'Restored Fixer’s version' })}>
                                Restore Fixer’s version<Proposed />
                              </Button>
                            ),
                          )}
                        />
                      )}
                    </div>
                  )
                })}
              </div>
              {removedDefault && (
                <p className="mt-2 text-sm text-text-secondary">
                  Fixer’s {removedDefault.name} was removed; its history is kept.{' '}
                  <button className="font-medium text-accent hover:underline" onClick={() => restoreRemoved(removedDefault.id)}>Restore Fixer’s version</button>
                  <Proposed />
                </p>
              )}

              {(editing?.kind === 'setup' ? Object.values(editing.active).filter(Boolean).length : activeLive.length) > 1 && (
                <CombineChoice
                  value={editing?.kind === 'setup' ? editing.combine : combine}
                  onChange={(c) => {
                    const base = editing?.kind === 'setup' ? editing : { kind: 'setup' as const, active: Object.fromEntries(live.map((x) => [x.id, x.active])), combine }
                    setEditing({ ...base, combine: c })
                  }}
                />
              )}
              {editing?.kind === 'setup' && saveBar()}
              <p className="mt-3 text-xs text-text-tertiary">Duplicate a profile to try a variation; several can be active at once.</p>
            </Card>

            {/* Forecast */}
            <Card>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-card-title text-text">Forecast <span className="text-sm font-normal text-text-tertiary">v{fc.n}</span></h3>
                  <p className="text-sm text-text-tertiary">A pre-check on photos the culling profile keeps. Photos not likely to reach this score on any active perspective are set aside before they are described.</p>
                </div>
                <div className="flex shrink-0 gap-3 text-sm font-medium text-accent">
                  {editing?.kind !== 'forecast' && <button className="hover:underline" onClick={() => setEditing({ kind: 'forecast', draft: fc.value })}>Edit</button>}
                  <button className="hover:underline" onClick={() => setHistory({ kind: 'forecast' })}>History</button>
                </div>
              </div>
              {editing?.kind === 'forecast' ? (
                <ForecastEditor
                  e={editing}
                  onChange={setEditing}
                  rubricOf={(lens) => latest(rubrics.find((r) => r.lens === lens)!.versions).value}
                  activeLenses={activeLenses}
                  footer={saveBar(
                    <Button size="sm" variant="ghost" onClick={() => setEditing({ ...editing, draft: fixerForecast, note: 'Restored Fixer’s version' })}>
                      Restore Fixer’s version<Proposed />
                    </Button>,
                  )}
                />
              ) : (
                <>
                  <p className="mt-3 text-sm text-text">Keep photos likely to reach <b>{fc.value.threshold}+</b> on at least one active perspective.</p>
                  <div className="mt-3 divide-y divide-border">
                    {fc.value.questions.filter((q) => activeLenses.includes(q.lens)).map((q) => (
                      <div key={q.lens} className="py-2">
                        <div className="flex items-center gap-2 text-sm font-medium text-text">
                          {q.lens} {q.linked ? <Badge>From its rubric</Badge> : <Badge variant="accent">Written by you</Badge>}
                        </div>
                        <p className="text-sm text-text-secondary">{q.text}</p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-text-tertiary">Fixer writes these from its perspectives and offers to update them when you edit a rubric.<Proposed /></p>
                </>
              )}
            </Card>

            {/* Perspectives */}
            <Card padding="none">
              <div className="p-4 pb-2">
                <h3 className="text-card-title text-text">Perspectives</h3>
                <p className="text-sm text-text-tertiary">The lenses each kept photo is scored through, 1 to 10. Each one has a rubric.</p>
              </div>
              <div className="divide-y divide-border">
                {rubrics.map((r) => {
                  const v = latest(r.versions)
                  const lens = lenses.find((l) => l.name === r.lens)
                  const isEditing = editing?.kind === 'rubric' && editing.lens === r.lens
                  return (
                    <div key={r.lens} className="px-4 py-3">
                      <div className="flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-text">
                            {r.lens} <span className="font-normal text-text-tertiary">v{v.n}</span> {!lens?.active && <Badge>Off</Badge>}
                          </div>
                          {!isEditing && <div className="text-xs text-text-tertiary line-clamp-2">{v.value}</div>}
                        </div>
                        <div className="flex shrink-0 gap-3 text-sm font-medium text-accent">
                          {!isEditing && <button className="hover:underline" onClick={() => setEditing({ kind: 'rubric', lens: r.lens, draft: v.value, forecastChoice: null })}>Edit rubric</button>}
                          <button className="hover:underline" onClick={() => setHistory({ kind: 'rubric', lens: r.lens })}>History</button>
                        </div>
                      </div>
                      {isEditing && editing.kind === 'rubric' && (
                        <RubricEditor
                          e={editing}
                          onChange={setEditing}
                          saved={v.value}
                          forecastQ={fc.value.questions.find((q) => q.lens === r.lens) ?? null}
                          footer={saveBar(
                            <Button size="sm" variant="ghost" onClick={() => setEditing({ ...editing, draft: r.fixer, note: 'Restored Fixer’s version' })}>
                              Restore Fixer’s version<Proposed />
                            </Button>,
                          )}
                        />
                      )}
                    </div>
                  )
                })}
              </div>
            </Card>
          </div>

          {/* Right column */}
          <div className="space-y-6">
            <Card>
              <h3 className="font-semibold text-text">Photos already checked<Proposed /></h3>
              <p className="mt-1 text-sm text-text-tertiary">Each keeps the decision it was made under. Open one to see which version that was.</p>
              <div className="mt-3 divide-y divide-border">
                {SCOPES.map((s) => (
                  <div key={s.id} className="py-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-text">{s.label} · {s.count} photos</span>
                      {isStale(s.id) ? <Badge variant="accent">Newer criteria saved</Badge> : <Badge>Up to date</Badge>}
                    </div>
                    <p className="text-xs text-text-secondary">Decided under {underLabel(snap[s.id])} · {snap[s.id].date}</p>
                    <div className="flex gap-2">
                      {[0, 1, 2, 3].map((i) => (
                        <Thumb key={i} photo={photoFor(s.id, i)} onClick={() => setOpenPhoto({ scope: s.id, i })} small />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3">
                <Button size="sm" variant={anyStale ? 'primary' : 'secondary'} onClick={openReview}>Apply to photos already checked…</Button>
              </div>
            </Card>
            <Card>
              <h3 className="font-semibold text-text">What a change costs</h3>
              <div className="mt-2 space-y-2 text-sm text-text-secondary">
                <p><Badge variant="success">No AI · instant</Badge> Changing a rule, the Forecast score or which profiles are active re-decides from answers Fixer already has.</p>
                <p><Badge variant="warning">Needs AI</Badge> Changing a question, its levels or a rubric needs new answers or scores from the AI.</p>
                <p>Either way, Lightroom gets nothing until you have seen a preview.</p>
              </div>
            </Card>
            <Card>
              <h3 className="font-semibold text-text">Runs</h3>
              <div className="mt-2 divide-y divide-border text-sm">
                {runs.map((r, i) => (
                  <div key={i} className="py-2">
                    <div className="font-medium text-text">{r.label}</div>
                    <div className="text-xs text-text-tertiary">{underLabel(r.snap)}</div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      </PageMain>

      {history && (
        <HistoryPanel
          of={history}
          profiles={profiles}
          forecast={forecast}
          rubrics={rubrics}
          runs={runs}
          onClose={() => setHistory(null)}
          onGoBack={(n) => {
            if (history.kind === 'profile') {
              const p = profiles.find((x) => x.id === history.id)!
              setEditing({ kind: 'profile', id: p.id, name: p.name, draft: at(p.versions, n).value, note: `Went back to v${n}` })
            } else if (history.kind === 'forecast') {
              setEditing({ kind: 'forecast', draft: at(forecast, n).value, note: `Went back to v${n}` })
            } else {
              const r = rubrics.find((x) => x.lens === history.lens)!
              setEditing({ kind: 'rubric', lens: r.lens, draft: at(r.versions, n).value, note: `Went back to v${n}`, forecastChoice: null })
            }
            setHistory(null)
          }}
        />
      )}
      {openPhoto && renderPhoto()}
    </div>
  )
}

function withForecastFromRubric(f: ForecastValue, lens: string, rubric: string): ForecastValue {
  return { ...f, questions: f.questions.map((q) => (q.lens === lens ? { ...q, text: forecastFrom(lens, rubric), linked: true } : q)) }
}

/* ---------- Pieces ---------- */

function ReviewRow({ label, value, tag }: { label: string; value: string; tag?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 px-4 py-2.5">
      <dt className="w-32 shrink-0 text-text-tertiary">{label}</dt>
      <dd className="flex-1 text-text">{value}</dd>
      {tag && <span className="shrink-0">{tag}</span>}
    </div>
  )
}

function CombineChoice({ value, onChange, disabled }: { value: Join; onChange: (j: Join) => void; disabled?: boolean }) {
  return (
    <div className="mt-3 rounded-base border border-border bg-surface px-3.5 py-2.5 text-sm text-text space-y-1">
      <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">With several profiles active<Proposed /></div>
      <label className="flex items-center gap-2">
        <input type="radio" disabled={disabled} checked={value === 'any'} onChange={() => onChange('any')} /> Set aside if any active profile says so
      </label>
      <label className="flex items-center gap-2">
        <input type="radio" disabled={disabled} checked={value === 'all'} onChange={() => onChange('all')} /> Set aside only if all active profiles say so
      </label>
    </div>
  )
}

function ImpactBox({
  scopeLabel,
  count,
  kept,
  instant,
  ai,
  minutes,
}: {
  scopeLabel: string
  count: number
  kept: number
  instant: { toKept: number; toAside: number } | null
  ai: { culling: string[]; forecast: string[]; scores: string[] }
  minutes: number
}) {
  const needsAi = ai.culling.length + ai.forecast.length + ai.scores.length > 0
  return (
    <div className="rounded-base border border-border bg-surface px-3.5 py-2.5 text-sm space-y-2" data-testid="impact">
      <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">If you apply this to {scopeLabel} ({count} photos already checked)<Proposed /></div>
      {instant ? (
        <p className="text-text">
          <Badge variant="success">No AI · instant</Badge>{' '}
          {instant.toKept === 0 && instant.toAside === 0
            ? 'No photo would change decision.'
            : `In ${scopeLabel}: ${instant.toKept} set aside would be kept, ${instant.toAside} kept would be set aside. No AI needed; instant.`}
        </p>
      ) : (
        <p className="text-text-secondary">How many photos change decision is known once the AI has answered the changed questions.</p>
      )}
      {needsAi && (
        <div className="space-y-1 text-text">
          {ai.culling.length > 0 && (
            <p><Badge variant="warning">Needs AI</Badge> Needs new answers from the AI: {count} photos ({ai.culling.join(', ')}).</p>
          )}
          {ai.forecast.length > 0 && (
            <p><Badge variant="warning">Needs AI</Badge> Needs new forecast answers from the AI: {kept} kept photos ({ai.forecast.join(', ')}).</p>
          )}
          {ai.scores.length > 0 && (
            <p><Badge variant="warning">Needs AI</Badge> Needs new scores from the AI: {kept} kept photos ({ai.scores.join(', ')}).</p>
          )}
          <p className="text-text-secondary">Together {mins(minutes)} on this Mac, only when you apply it.</p>
        </div>
      )}
    </div>
  )
}

function ProfileEditor({
  e,
  onChange,
  footer,
}: {
  e: Extract<Editing, { kind: 'profile' }>
  onChange: (e: Editing) => void
  footer: ReactNode
}) {
  const [open, setOpen] = useState<string | null>(null)
  const d = e.draft
  const set = (draft: ProfileValue) => onChange({ ...e, draft, note: undefined })
  const setQ = (slug: string, patch: Partial<Question>) => set({ ...d, questions: d.questions.map((q) => (q.slug === slug ? { ...q, ...patch } : q)) })
  return (
    <div className="mt-4 space-y-3">
      {e.note && <p className="rounded-base bg-accent-light px-3 py-2 text-sm text-text">{e.note}: loaded into the editor. Save to keep it as a new version; nothing is deleted.</p>}
      <label className="block text-sm text-text-secondary">
        Name
        <input value={e.name} onChange={(ev) => onChange({ ...e, name: ev.target.value })} className="mt-1 block w-full rounded-base border border-border bg-bg px-3 py-1.5 text-text" />
      </label>
      <div className="rounded-base border border-border bg-surface px-3.5 py-2.5 text-sm text-text">
        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-tertiary">Set-aside rule</div>
        Set aside a photo when{' '}
        <select aria-label="Rule join" value={d.rule.join} onChange={(ev) => set({ ...d, rule: { ...d.rule, join: ev.target.value as Join } })} className="rounded border border-border bg-bg px-1.5 py-0.5">
          <option value="all">all</option>
          <option value="any">any</option>
        </select>{' '}
        of the ticked questions are{' '}
        <select aria-label="Rule level" value={d.rule.atMost} onChange={(ev) => set({ ...d, rule: { ...d.rule, atMost: Number(ev.target.value) } })} className="rounded border border-border bg-bg px-1.5 py-0.5">
          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>{' '}
        or lower.
        <div className="mt-2 flex flex-wrap gap-3">
          {d.questions.map((q) => (
            <label key={q.slug} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                aria-label={`Rule uses ${q.name || 'new question'}`}
                checked={d.rule.dims.includes(q.slug)}
                onChange={(ev) => set({ ...d, rule: { ...d.rule, dims: ev.target.checked ? [...d.rule.dims, q.slug] : d.rule.dims.filter((x) => x !== q.slug) } })}
              />
              {q.name || 'New question'}
            </label>
          ))}
        </div>
      </div>
      <div className="divide-y divide-border">
        {d.questions.map((q) => (
          <div key={q.slug} className="py-2.5 space-y-1.5">
            <div className="flex items-center gap-2">
              <input
                value={q.name}
                placeholder="Question name"
                onChange={(ev) => setQ(q.slug, { name: ev.target.value })}
                className="flex-1 rounded-base border border-transparent bg-transparent px-1 text-sm font-medium text-text hover:border-border"
              />
              <button className="text-xs text-accent" onClick={() => setOpen(open === q.slug ? null : q.slug)}>{open === q.slug ? 'Hide levels' : 'Levels'}</button>
            </div>
            <textarea
              aria-label={`Question ${q.name || 'new'}`}
              value={q.question}
              rows={2}
              placeholder="What should the culling model ask about each photo?"
              onChange={(ev) => setQ(q.slug, { question: ev.target.value })}
              className="w-full rounded-base border border-border bg-bg px-3 py-1.5 text-sm text-text"
            />
            {open === q.slug && (
              <ol className="space-y-1">
                {q.levels.map((t, i) => {
                  const lvl = i + 1
                  const fails = d.rule.dims.includes(q.slug) && lvl <= d.rule.atMost
                  return (
                    <li key={i} className={`flex items-center gap-2 rounded-base px-2 py-1 text-xs ${fails ? 'bg-error/[0.06]' : ''}`}>
                      <span className="w-4 shrink-0 font-semibold tabular-nums">{lvl}</span>
                      <input
                        value={t}
                        onChange={(ev) => setQ(q.slug, { levels: q.levels.map((x, j) => (j === i ? ev.target.value : x)) })}
                        className="flex-1 rounded border border-border bg-bg px-1.5 py-0.5 text-text"
                      />
                      {fails && <span className="shrink-0 font-medium">fails</span>}
                    </li>
                  )
                })}
              </ol>
            )}
          </div>
        ))}
      </div>
      <button
        className="text-sm font-medium text-accent hover:underline"
        onClick={() => set({ ...d, questions: [...d.questions, { slug: `q${Date.now()}`, name: '', question: '', levels: [...GENERIC_LEVELS] }] })}
      >
        + Add a question
      </button>
      {footer}
    </div>
  )
}

function ForecastEditor({
  e,
  onChange,
  rubricOf,
  activeLenses,
  footer,
}: {
  e: Extract<Editing, { kind: 'forecast' }>
  onChange: (e: Editing) => void
  rubricOf: (lens: string) => string
  activeLenses: string[]
  footer: ReactNode
}) {
  const d = e.draft
  const setQ = (lens: string, patch: Partial<ForecastQ>) => onChange({ ...e, note: undefined, draft: { ...d, questions: d.questions.map((q) => (q.lens === lens ? { ...q, ...patch } : q)) } })
  return (
    <div className="mt-3 space-y-3">
      {e.note && <p className="rounded-base bg-accent-light px-3 py-2 text-sm text-text">{e.note}: loaded into the editor. Save to keep it as a new version; nothing is deleted.</p>}
      <div className="flex items-center gap-3 text-sm text-text-secondary">
        Keep photos likely to reach
        <select aria-label="Forecast threshold" value={d.threshold} onChange={(ev) => onChange({ ...e, note: undefined, draft: { ...d, threshold: Number(ev.target.value) } })} className="rounded-base border border-border bg-bg px-3 py-1.5 text-text">
          {[5, 6, 7, 8, 9].map((n) => <option key={n} value={n}>{n}+</option>)}
        </select>
        on at least one active perspective
      </div>
      <div className="divide-y divide-border">
        {d.questions.filter((q) => activeLenses.includes(q.lens)).map((q) => (
          <div key={q.lens} className="py-2.5 space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-medium text-text">
              {q.lens} {q.linked ? <Badge>From its rubric</Badge> : <Badge variant="accent">Written by you</Badge>}
              {!q.linked && (
                <button className="ml-auto text-xs font-medium text-accent hover:underline" onClick={() => setQ(q.lens, { linked: true, text: forecastFrom(q.lens, rubricOf(q.lens)) })}>
                  Write it from the rubric again
                </button>
              )}
            </div>
            <textarea
              aria-label={`Forecast question ${q.lens}`}
              value={q.text}
              rows={2}
              onChange={(ev) => setQ(q.lens, { text: ev.target.value, linked: false })}
              className="w-full rounded-base border border-border bg-bg px-3 py-1.5 text-sm text-text"
            />
          </div>
        ))}
      </div>
      <p className="text-xs text-text-tertiary">Editing a question by hand unlinks it: Fixer then no longer offers to update it from the rubric.</p>
      {footer}
    </div>
  )
}

function RubricEditor({
  e,
  onChange,
  saved,
  forecastQ,
  footer,
}: {
  e: Extract<Editing, { kind: 'rubric' }>
  onChange: (e: Editing) => void
  saved: string
  forecastQ: ForecastQ | null
  footer: ReactNode
}) {
  const changed = e.draft !== saved
  return (
    <div className="mt-3 space-y-3">
      {e.note && <p className="rounded-base bg-accent-light px-3 py-2 text-sm text-text">{e.note}: loaded into the editor. Save to keep it as a new version; nothing is deleted.</p>}
      <textarea
        aria-label={`Rubric ${e.lens}`}
        value={e.draft}
        rows={6}
        onChange={(ev) => onChange({ ...e, draft: ev.target.value, note: undefined })}
        className="w-full rounded-base border border-border bg-bg px-3 py-2 text-sm text-text"
      />
      {changed && forecastQ && (
        <div className="rounded-base border border-border bg-surface px-3.5 py-2.5 text-sm space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">Its forecast question<Proposed /></div>
          {forecastQ.linked ? (
            <>
              <p className="text-text">Update the {e.lens} forecast question to match the new rubric?</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <div className="text-xs text-text-tertiary">Before</div>
                  <p className="text-text-secondary">{forecastQ.text}</p>
                </div>
                <div>
                  <div className="text-xs text-text-tertiary">After</div>
                  <p className="text-text">{forecastFrom(e.lens, e.draft)}</p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant={e.forecastChoice === 'update' ? 'primary' : 'secondary'} onClick={() => onChange({ ...e, forecastChoice: 'update' })}>Update it too</Button>
                <Button size="sm" variant={e.forecastChoice === 'keep' ? 'primary' : 'secondary'} onClick={() => onChange({ ...e, forecastChoice: 'keep' })}>Keep the current question</Button>
              </div>
            </>
          ) : (
            <p className="text-text-secondary">You wrote the {e.lens} forecast question by hand, so Fixer leaves it as it is. Edit it under Forecast.</p>
          )}
        </div>
      )}
      {footer}
    </div>
  )
}

function HistoryPanel({
  of,
  profiles,
  forecast,
  rubrics,
  runs,
  onClose,
  onGoBack,
}: {
  of: HistoryOf
  profiles: Profile[]
  forecast: Version<ForecastValue>[]
  rubrics: Rubric[]
  runs: RunRecord[]
  onClose: () => void
  onGoBack: (n: number) => void
}) {
  let title: string
  let versions: { n: number; date: string; change: string; by: 'fixer' | 'you'; body: ReactNode }[]
  let usedBy: (n: number) => string[]
  if (of.kind === 'profile') {
    const p = profiles.find((x) => x.id === of.id)!
    title = p.name
    versions = p.versions.map((v) => ({
      ...v,
      body: (
        <>
          <p>Sets aside when {ruleText(v.value)}.</p>
          {v.value.questions.map((q) => (
            <p key={q.slug}><b className="text-text">{q.name || 'New question'}</b>: {q.question || '—'}</p>
          ))}
        </>
      ),
    }))
    usedBy = (n) => runs.filter((r) => r.snap.profiles.some((x) => x.id === of.id && x.n === n)).map((r) => r.label)
  } else if (of.kind === 'forecast') {
    title = 'Forecast'
    versions = forecast.map((v) => ({
      ...v,
      body: (
        <>
          <p>Keep photos likely to reach {v.value.threshold}+.</p>
          {v.value.questions.map((q) => (
            <p key={q.lens}><b className="text-text">{q.lens}</b>{q.linked ? '' : ' (written by you)'}: {q.text}</p>
          ))}
        </>
      ),
    }))
    usedBy = (n) => runs.filter((r) => r.snap.forecastN === n).map((r) => r.label)
  } else {
    const r = rubrics.find((x) => x.lens === of.lens)!
    title = `${r.lens} rubric`
    versions = r.versions.map((v) => ({ ...v, body: <p className="whitespace-pre-wrap">{v.value}</p> }))
    usedBy = (n) => runs.filter((x) => (x.snap.rubricN[of.lens] ?? 1) === n).map((x) => x.label)
  }
  const top = versions[versions.length - 1].n
  return (
    <SidePanel title={title} crumbs={<>History · every save is a version; going back makes a new one<Proposed /></>} onClose={onClose}>
      {[...versions].reverse().map((v) => {
        const used = usedBy(v.n)
        return (
          <div key={v.n} className="rounded-card border border-border p-3 text-sm" data-testid={`version-${v.n}`}>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-text">v{v.n}</span>
              <span className="text-text-tertiary">{v.date}</span>
              {v.by === 'fixer' && <Badge>Fixer’s version</Badge>}
              {v.n === top && <Badge variant="success">Current</Badge>}
            </div>
            <p className="mt-1 text-text">{v.change}</p>
            <p className="mt-1 text-xs text-text-tertiary">{used.length ? `Used by ${used.join(', ')}` : 'Not used by any run yet'}</p>
            <details className="mt-2 text-xs text-text-secondary">
              <summary className="cursor-pointer text-accent">Full text</summary>
              <div className="mt-1 space-y-1">{v.body}</div>
            </details>
            {v.n !== top && (
              <div className="mt-2">
                <Button size="sm" onClick={() => onGoBack(v.n)}>Go back to v{v.n}…</Button>
              </div>
            )}
          </div>
        )
      })}
    </SidePanel>
  )
}

function Thumb({ photo, onClick, label, small }: { photo: ProtoPhoto | undefined; onClick: () => void; label?: string; small?: boolean }) {
  return (
    <button onClick={onClick} className={`relative flex-none overflow-hidden rounded-base bg-surface ${small ? 'h-14 w-20' : 'h-20 w-28'}`} aria-label={`Open ${photo?.filename ?? 'photo'}`}>
      {photo?.thumb && <img src={photo.thumb} alt={photo.filename} className="h-full w-full object-cover" />}
      {label && <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[10px] text-white">{label}</span>}
    </button>
  )
}

/** A photo already checked, in the ImageDetailModal shell, showing the version it was decided under. */
function CheckedPhotoModal({
  photo,
  outcome,
  reason,
  under,
  before,
  newer,
  onApply,
  onClose,
}: {
  photo: ProtoPhoto | undefined
  outcome: Outcome
  reason: string
  under: string
  before: string | null
  newer: string | null
  onApply: () => void
  onClose: () => void
}) {
  const [tab, setTab] = useState('culling')
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="fixed inset-0 z-50 backdrop-blur-sm md:flex md:items-center md:justify-center md:p-4" style={{ backgroundColor: 'rgba(0, 0, 0, 0.75)' }} onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-bg shadow-deep md:h-[80vh] md:w-[min(1200px,94vw)] md:rounded-card"
        style={{ backgroundColor: 'var(--color-background)' }}
        onClick={(ev) => ev.stopPropagation()}
      >
        <div className="flex flex-none items-center justify-between gap-3 border-b border-border px-4 py-3 md:px-6 md:py-4">
          <h2 className="text-card-title text-text truncate">
            {photo?.filename ?? 'Photo'}
            <span className="ml-2 text-xs font-normal text-text-tertiary">{photo?.date}</span>
          </h2>
          <ModalCloseButton onClick={onClose} />
        </div>
        <div className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[3fr_2fr] md:gap-6 md:p-6">
          <div className="flex flex-col gap-3 px-4 pt-4 md:p-0">
            <div className="h-[34dvh] overflow-hidden rounded-base bg-surface md:h-auto md:flex-1">
              {photo?.thumb && <img src={photo.thumb} alt={photo.filename} className="h-full w-full object-contain" />}
            </div>
            <div>{outcome === 'kept' ? <Badge variant="success">Kept</Badge> : <Badge variant="warning">Set aside</Badge>}</div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col px-4 pb-4 md:p-0">
            <TabNav tabs={[{ id: 'culling', label: 'Decision' }, { id: 'ai', label: 'AI' }]} activeTab={tab} onTabChange={setTab} />
            <div className="mt-4 space-y-4 text-sm text-text-secondary">
              {tab === 'culling' ? (
                <>
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary mb-1">Why</div>
                    <p className="text-text">{reason}</p>
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary mb-1">Decided under<Proposed /></div>
                    <p className="text-text">{under}</p>
                    {before && <p className="mt-1">Before: {before}.</p>}
                  </div>
                  {newer && (
                    <div className="rounded-base border border-accent bg-accent-light px-3 py-2 text-text space-y-2">
                      <p>A newer version exists: {newer}. This decision stays as it is until you apply the newer criteria to these photos.</p>
                      <Button size="sm" onClick={onApply}>Apply to photos already checked…</Button>
                    </div>
                  )}
                </>
              ) : (
                <p>Answers and scores are kept with the version of the question or rubric they answer.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
