// PROTOTYPE — throwaway. Shared in-memory state for the three navigation models.
// Every variant reads the same state and dispatches the same actions, so the
// comparison is about structure, not behaviour. Nothing here calls a mutation.
import type { ImageView } from '../../services/api'

export type Decision = 'kept' | 'set-aside' | 'unchecked' | 'kept-by-you'

export interface ProtoPhoto {
  key: string
  filename: string
  date: string
  thumb: string | null
  folder: string
  score: number | null
  bestLens: string | null
  burst: number
  /** The real list row, so tiles render with the app's own ImageTile. */
  view: ImageView
}

export interface Lens {
  name: string
  active: boolean
}

export type HelperId = 'culling' | 'describe'

export interface Helper {
  id: HelperId
  task: string
  who: string
  ready: boolean
}

export interface Draft {
  kind: 'profile' | 'lens' | 'forecast'
  label: string
  before: string
  after: string
  affected: number
}

export type RequestStatus = 'review' | 'held' | 'running' | 'done'

export interface WorkRequest {
  id: string
  goal: string
  scope: string
  scopeCount: number
  criteria: string
  runs: string[]
  status: RequestStatus
  heldBy?: HelperId
  progress: number
  changed: number
  /** Photos this request decided, so finished work can lead back to them. */
  changedKeys: string[]
}

export interface ProtoState {
  archive: { name: string; kind: 'Lightroom catalog' | 'folder'; count: number } | null
  prep: { status: 'none' | 'running' | 'done'; progress: number }
  helpers: Helper[]
  profileName: string
  profileVersion: number
  profileQuestion: string
  lenses: Lens[]
  forecastLevel: number
  draft: Draft | null
  requests: WorkRequest[]
  decisions: Record<string, Decision>
  reasons: Record<string, string>
  writeback: 'ask' | 'allowed'
  photos: ProtoPhoto[]
  lastEvent: string
}

export type Action =
  | { type: 'chooseArchive'; kind: 'Lightroom catalog' | 'folder' }
  | { type: 'prepTick' }
  | { type: 'startRequest'; goal: string; scope: string; scopeCount: number; runs: string[] }
  | { type: 'runRequest'; id: string }
  | { type: 'repairHelper'; id: HelperId }
  | { type: 'finishRequest'; id: string }
  | { type: 'keep'; key: string }
  | { type: 'editDraft'; draft: Draft }
  | { type: 'discardDraft' }
  | { type: 'saveDraft'; apply: boolean }
  | { type: 'allowWriteback' }
  | { type: 'reset'; state: ProtoState }

export const CULL_REASONS = [
  'Forecast: not likely to reach 8 on any perspective',
  'Culling profile: subject is not sharp',
  'Culling profile: frame is nearly empty',
  'Forecast: not likely to reach 8 on any perspective',
  'Forecast: not likely to reach 8 on any perspective',
]

function seededDecision(i: number): Decision {
  // Mirrors the live library: almost everything set aside by the Forecast.
  if (i % 11 === 3) return 'kept'
  if (i % 7 === 5) return 'unchecked'
  if (i === 9) return 'kept-by-you'
  return 'set-aside'
}

export function seedDecisions(photos: ProtoPhoto[]) {
  const decisions: Record<string, Decision> = {}
  const reasons: Record<string, string> = {}
  photos.forEach((p, i) => {
    decisions[p.key] = seededDecision(i)
    if (decisions[p.key] === 'set-aside') reasons[p.key] = CULL_REASONS[i % CULL_REASONS.length]
    if (decisions[p.key] === 'kept') reasons[p.key] = 'Forecast: likely to reach 8+ on Street'
    if (decisions[p.key] === 'kept-by-you') reasons[p.key] = 'You kept it'
  })
  return { decisions, reasons }
}

export function baseState(photos: ProtoPhoto[]): ProtoState {
  const { decisions, reasons } = seedDecisions(photos)
  return {
    archive: { name: 'Lightroom Server', kind: 'Lightroom catalog', count: 31235 },
    prep: { status: 'done', progress: 100 },
    helpers: [
      { id: 'culling', task: 'Set aside frames not worth your time', who: 'Built into Fixer', ready: true },
      { id: 'describe', task: 'Describe and score through your perspectives', who: 'Kimi (online)', ready: true },
    ],
    profileName: 'Street default',
    profileVersion: 3,
    profileQuestion: 'Is the main subject sharp?',
    lenses: [
      { name: 'Street', active: true },
      { name: 'Compositional Cleanliness', active: true },
      { name: 'Color Theory', active: false },
      { name: 'Light', active: true },
    ],
    forecastLevel: 8,
    draft: null,
    requests: [],
    decisions,
    reasons,
    writeback: 'ask',
    photos,
    lastEvent: 'Ready',
  }
}

export type ScenarioId = 'first-use' | 'cull-shoot' | 'overrule' | 'criteria' | 'repair' | 'returning'

export interface Scenario {
  id: ScenarioId
  label: string
  task: string
  /** Where each variant should open so the scenario starts in the same moment. */
  start: 'empty' | 'photos' | 'setaside' | 'criteria' | 'request' | 'home'
}

export const SCENARIOS: Scenario[] = [
  { id: 'first-use', label: '1 · First use', task: 'Choose your archive, understand what Fixer will do, reach a first useful result.', start: 'empty' },
  { id: 'cull-shoot', label: '2 · Cull a new shoot', task: 'Decide which photos from "Street 3" are worth keeping, then carry it to Lightroom.', start: 'home' },
  { id: 'overrule', label: '4 · Overrule a decision', task: 'Find why a photo was set aside and keep it anyway.', start: 'setaside' },
  { id: 'criteria', label: '5 · Change criteria', task: 'Make the Forecast less strict, see which photos change, decide whether to apply.', start: 'criteria' },
  { id: 'repair', label: '6 · Repair AI', task: 'A request is waiting on a missing helper. Fix it and get back to the request.', start: 'request' },
  { id: 'returning', label: '7 · Return after time away', task: 'See what happened since you left and open what it produced.', start: 'home' },
]

export function scenarioState(id: ScenarioId, photos: ProtoPhoto[]): ProtoState {
  const s = baseState(photos)
  const someKeys = photos.filter((_, i) => i % 3 === 0).map((p) => p.key)
  switch (id) {
    case 'first-use':
      return { ...s, archive: null, prep: { status: 'none', progress: 0 }, requests: [], lastEvent: 'Fresh install' }
    case 'repair':
      return {
        ...s,
        helpers: s.helpers.map((h) => (h.id === 'describe' ? { ...h, ready: false, who: 'Not set up' } : h)),
        requests: [
          {
            id: 'r1',
            goal: 'Cull a new shoot',
            scope: 'Street 3 · Oct 24',
            scopeCount: 412,
            criteria: 'Street default v3 · Forecast 8+ · Street, Light',
            runs: ['Set aside', 'Describe', 'Score'],
            status: 'held',
            heldBy: 'describe',
            progress: 0,
            changed: 0,
            changedKeys: [],
          },
        ],
        lastEvent: 'Request waiting on a helper',
      }
    case 'returning':
      return {
        ...s,
        requests: [
          {
            id: 'r0',
            goal: 'Cull a new shoot',
            scope: 'Street 3 · Oct 24',
            scopeCount: 412,
            criteria: 'Street default v3 · Forecast 8+',
            runs: ['Set aside', 'Describe', 'Score'],
            status: 'done',
            progress: 100,
            changed: someKeys.length,
            changedKeys: someKeys,
          },
          {
            id: 'r9',
            goal: 'Describe the archive',
            scope: '2024 · all photos',
            scopeCount: 6120,
            criteria: 'Street, Light',
            runs: ['Describe', 'Score'],
            status: 'running',
            progress: 62,
            changed: 0,
            changedKeys: [],
          },
        ],
        lastEvent: '2 things happened while you were away',
      }
    default:
      return s
  }
}

export function reducer(state: ProtoState, action: Action): ProtoState {
  switch (action.type) {
    case 'reset':
      return action.state
    case 'chooseArchive':
      return {
        ...state,
        archive: {
          name: action.kind === 'folder' ? 'Fotos' : 'Lightroom Server',
          kind: action.kind,
          count: 31235,
        },
        prep: { status: 'running', progress: 4 },
        lastEvent: 'Preparing your archive',
      }
    case 'prepTick': {
      if (state.prep.status !== 'running') return state
      const progress = Math.min(100, state.prep.progress + 24)
      return {
        ...state,
        prep: { status: progress >= 100 ? 'done' : 'running', progress },
        lastEvent: progress >= 100 ? 'Archive ready' : `Preparing ${progress}%`,
      }
    }
    case 'startRequest': {
      const needs: HelperId[] = action.runs.some((r) => r !== 'Set aside') ? ['culling', 'describe'] : ['culling']
      const missing = state.helpers.find((h) => needs.includes(h.id) && !h.ready)
      const req: WorkRequest = {
        id: `r${state.requests.length + 1}-${Date.now() % 1000}`,
        goal: action.goal,
        scope: action.scope,
        scopeCount: action.scopeCount,
        criteria: `${state.profileName} v${state.profileVersion} · Forecast ${state.forecastLevel}+ · ${state.lenses
          .filter((l) => l.active)
          .map((l) => l.name)
          .join(', ')}`,
        runs: action.runs,
        status: missing ? 'held' : 'review',
        heldBy: missing?.id,
        progress: 0,
        changed: 0,
        changedKeys: [],
      }
      return { ...state, requests: [req, ...state.requests], lastEvent: missing ? 'Request waiting on a helper' : 'Request ready to review' }
    }
    case 'runRequest':
      return {
        ...state,
        requests: state.requests.map((r) => (r.id === action.id ? { ...r, status: 'running', progress: 35 } : r)),
        lastEvent: 'Request running',
      }
    case 'repairHelper': {
      const helpers = state.helpers.map((h) => (h.id === action.id ? { ...h, ready: true, who: 'Kimi (online)' } : h))
      return {
        ...state,
        helpers,
        // The request survives the detour: it moves back to review, intact.
        requests: state.requests.map((r) => (r.heldBy === action.id ? { ...r, status: 'review', heldBy: undefined } : r)),
        lastEvent: 'Helper ready; your request is back where you left it',
      }
    }
    case 'finishRequest': {
      const keys = state.photos.filter((_, i) => i % 3 === 0).map((p) => p.key)
      return {
        ...state,
        requests: state.requests.map((r) =>
          r.id === action.id ? { ...r, status: 'done', progress: 100, changed: keys.length, changedKeys: keys } : r,
        ),
        lastEvent: `Finished: ${keys.length} photos decided`,
      }
    }
    case 'keep':
      return {
        ...state,
        decisions: { ...state.decisions, [action.key]: 'kept-by-you' },
        reasons: { ...state.reasons, [action.key]: 'You kept it' },
        lastEvent: 'Kept by you — protected from the reject mark',
      }
    case 'editDraft':
      return { ...state, draft: action.draft, lastEvent: 'Unsaved criteria change' }
    case 'discardDraft':
      return { ...state, draft: null, lastEvent: 'Change discarded' }
    case 'saveDraft': {
      if (!state.draft) return state
      const d = state.draft
      const next: ProtoState = { ...state, draft: null }
      if (d.kind === 'forecast') next.forecastLevel = Number(d.after)
      if (d.kind === 'profile') {
        next.profileQuestion = d.after
        next.profileVersion = state.profileVersion + 1
      }
      if (action.apply) {
        const decisions = { ...state.decisions }
        let n = 0
        for (const p of state.photos) {
          if (decisions[p.key] === 'set-aside' && n < d.affected) {
            decisions[p.key] = 'kept'
            n++
          }
        }
        next.decisions = decisions
        next.lastEvent = `Saved and applied: ${d.affected} photos change`
      } else {
        next.lastEvent = 'Saved. Existing decisions marked as made under older criteria'
      }
      return next
    }
    case 'allowWriteback':
      return { ...state, writeback: 'allowed', lastEvent: 'Fixer may write marks to Lightroom' }
    default:
      return state
  }
}

export function counts(state: ProtoState) {
  const c = { kept: 0, 'set-aside': 0, unchecked: 0, 'kept-by-you': 0 }
  for (const d of Object.values(state.decisions)) c[d]++
  // Scale the sample to the archive so numbers read like the real library.
  const scale = state.archive ? state.archive.count / Math.max(1, state.photos.length) : 0
  return {
    kept: Math.round((c.kept + c['kept-by-you']) * scale),
    setAside: Math.round(c['set-aside'] * scale),
    unchecked: Math.round(c.unchecked * scale),
  }
}

export const DECISION_LABEL: Record<Decision, string> = {
  kept: 'Kept',
  'set-aside': 'Set aside',
  unchecked: 'Not checked yet',
  'kept-by-you': 'Kept by you',
}
