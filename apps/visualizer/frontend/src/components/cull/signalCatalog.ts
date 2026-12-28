/**
 * The Cull module's local-signal catalog (ADR-0024 / #648): the five signal modules the module shell
 * prototype drew — sharpness, eye state, faces+pose (filters, opt-in default-off), ranking (orders) and
 * aesthetics (shows). Role is declared, not runtime config, mirroring `cull/signals.ts`. The three
 * `filter` signals carry a threshold the pipeline stores in `local_signals`; `priority` and `annotation`
 * signals have no stored value.
 */

export type SignalRole = 'filter' | 'priority' | 'annotation'

export interface SignalCatalogEntry {
  id: string
  name: string
  role: SignalRole
  /** Human model identity, or the algorithm name for deterministic signals. */
  model: string
  /** One-line subtitle under the name. */
  sub: string
  /** Filter controls: min/max/step for the stepper. */
  min?: number
  max?: number
  step?: number
}

/** The shoot type seeds the three filter thresholds; change any one after. */
export const SHOOT_TYPES = ['Wedding', 'Portrait', 'Sports', 'School', 'Newborn', 'Street', 'Other'] as const
export type ShootType = (typeof SHOOT_TYPES)[number]

export interface ShootDefaults {
  sharpness: number
  facespose: number
  eyestate: number
}

export const SHOOT_DEFAULTS: Record<ShootType, ShootDefaults> = {
  Wedding: { sharpness: 10, facespose: 30, eyestate: 0.6 },
  Portrait: { sharpness: 10, facespose: 30, eyestate: 0.6 },
  Sports: { sharpness: 8, facespose: 40, eyestate: 0.6 },
  School: { sharpness: 10, facespose: 30, eyestate: 0.6 },
  Newborn: { sharpness: 12, facespose: 25, eyestate: 0.6 },
  Street: { sharpness: 8, facespose: 45, eyestate: 0.6 },
  Other: { sharpness: 10, facespose: 30, eyestate: 0.6 },
}

export const SIGNAL_CATALOG: readonly SignalCatalogEntry[] = [
  {
    id: 'sharpness',
    name: 'Sharpness',
    role: 'filter',
    model: 'Laplacian',
    sub: 'set aside when too soft',
    min: 4,
    max: 40,
    step: 1,
  },
  {
    id: 'eye state',
    name: 'Eye state',
    role: 'filter',
    model: 'FaceAttribNet',
    sub: 'set aside when eyes are closed',
    min: 0,
    max: 1,
    step: 0.05,
  },
  {
    id: 'faces+pose',
    name: 'Faces & pose',
    role: 'filter',
    model: 'YuNet + MediaPipe',
    sub: 'set aside when face/pose is wrong',
    min: 5,
    max: 60,
    step: 1,
  },
  { id: 'ranking', name: 'Ranking', role: 'priority', model: 'local enrichment', sub: 'orders the keepers' },
  { id: 'aesthetics', name: 'Aesthetics', role: 'annotation', model: 'LAION head + CLIP', sub: 'shows on the photo' },
]

/** Map a signal id to its shoot-default field. Only filter signals have a default. */
const SHOOT_DEFAULT_FIELD: Partial<Record<string, keyof ShootDefaults>> = {
  sharpness: 'sharpness',
  'faces+pose': 'facespose',
  'eye state': 'eyestate',
}

/** The shoot type's default threshold for a signal, or undefined when the signal has no default. */
export function shootDefaultFor(signalId: string, shootType: ShootType): number | undefined {
  const field = SHOOT_DEFAULT_FIELD[signalId]
  return field ? SHOOT_DEFAULTS[shootType][field] : undefined
}
