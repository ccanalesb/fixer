import type { DecidingCriterion } from '../../services/api'
import {
  DECISION_FORECAST_VERSION,
  DECISION_KEPT,
  DECISION_KEPT_BY_YOU,
  DECISION_NOT_CHECKED,
  DECISION_PROFILE_VERSION,
  DECISION_REASON_FORECAST,
  DECISION_REASON_NOT_CHECKED,
  DECISION_REASON_PASSED,
  DECISION_REASON_PROFILE,
  DECISION_REASON_YOU_KEPT,
  DECISION_REASON_YOU_SET_ASIDE,
  DECISION_SET_ASIDE,
  DECISION_SET_ASIDE_BY_YOU,
} from '../../constants/strings'

export type PhotoDecisionState = 'kept' | 'set_aside' | 'not_checked'
export type DecidedBy = 'you' | 'culling_profile' | 'score_forecast' | 'fixer'

/** A photo's decision as the list and the detail return it. */
export interface PhotoDecisionFields {
  decision?: PhotoDecisionState | null
  decided_by?: DecidedBy | null
  decided_by_profile?: string | null
}

export function readDecision(d: PhotoDecisionFields): { state: PhotoDecisionState; byYou: boolean } {
  return { state: d.decision ?? 'not_checked', byYou: d.decided_by === 'you' }
}

export function decisionLabel(d: PhotoDecisionFields): string {
  const { state, byYou } = readDecision(d)
  if (state === 'kept') return byYou ? DECISION_KEPT_BY_YOU : DECISION_KEPT
  if (state === 'set_aside') return byYou ? DECISION_SET_ASIDE_BY_YOU : DECISION_SET_ASIDE
  return DECISION_NOT_CHECKED
}

/** Why the photo has its decision, in words. */
export function decisionReason(d: PhotoDecisionFields): string {
  const { state, byYou } = readDecision(d)
  if (byYou) return state === 'kept' ? DECISION_REASON_YOU_KEPT : DECISION_REASON_YOU_SET_ASIDE
  if (state === 'not_checked') return DECISION_REASON_NOT_CHECKED
  if (state === 'kept') return DECISION_REASON_PASSED
  if (d.decided_by === 'score_forecast') return DECISION_REASON_FORECAST
  return DECISION_REASON_PROFILE(d.decided_by_profile ?? null)
}

/** The criterion and its version, as one short name: "Forecast v3", "Culling profile “Street” v2". */
export function criterionName(c: NonNullable<DecidingCriterion>): string {
  return c.kind === 'score_forecast' ? DECISION_FORECAST_VERSION(c.version) : DECISION_PROFILE_VERSION(c.name, c.version)
}
