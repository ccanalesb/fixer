import type { CullingModelsUsable, CullingStageKind, CullingStageUsability } from '../../services/api'
import {
  CULLING_PROFILE_CONVERTING_SUB,
  CULLING_PROFILE_STAGE,
  CULLING_PROFILE_UNUSABLE,
  CULLING_PROFILE_UNUSABLE_SUB,
  SCORE_FORECAST_STAGE,
  SCORE_FORECAST_UNUSABLE,
  STAGE_DIALOG_FIX,
  STAGE_DIALOG_RUNS,
  STAGE_DIALOG_WITHOUT_ANY,
  STAGE_DIALOG_WITHOUT_FORECAST_ALL,
  STAGE_DIALOG_WITHOUT_FORECAST_RULE,
  STAGE_DIALOG_WITHOUT_PROFILE,
  STAGE_IN_SENTENCE,
  STAGE_UNUSABLE_TITLE,
} from '../../constants/strings'

/** What is being started: describe / score / analyze, a send by hand, or a Decide job on its own. */
export type CullingGateVerb = 'start' | 'send' | 'cull'

export const STAGE_NAME: Record<CullingStageKind, string> = {
  culling_profile: CULLING_PROFILE_STAGE,
  score_forecast: SCORE_FORECAST_STAGE,
}

/** The Decide profile is asked about first. */
const ORDER: readonly CullingStageKind[] = ['culling_profile', 'score_forecast']

export const isUnusable = (s: CullingStageUsability): boolean => s.on && s.problem !== null

export function firstUnusable(u: CullingModelsUsable): CullingStageKind | null {
  return ORDER.find((k) => isUnusable(u[k])) ?? null
}

/** The answer once a stage was turned off: it no longer keeps anything from starting. */
export function withStageOff(u: CullingModelsUsable, stage: CullingStageKind): CullingModelsUsable {
  return { ...u, [stage]: { ...u[stage], on: false, problem: null } }
}

function dialogTitle(stage: CullingStageKind, s: CullingStageUsability): string {
  const problem = s.problem ?? 'no_model'
  if (problem === 'parked') return STAGE_UNUSABLE_TITLE.parked(s.provider_name ?? s.endpoint)
  if (problem === 'removed') return STAGE_UNUSABLE_TITLE.removed()
  return STAGE_UNUSABLE_TITLE[problem](STAGE_NAME[stage])
}

/** The Decision tab's note when the Decide profile is on and cannot run. */
export function cullingProfileNote(s: CullingStageUsability): { text: string; sub: string } {
  const text =
    s.problem === 'parked'
      ? CULLING_PROFILE_UNUSABLE.parked(s.provider_name ?? s.endpoint)
      : s.problem === 'removed'
        ? CULLING_PROFILE_UNUSABLE.removed()
        : s.problem === 'converting'
          ? CULLING_PROFILE_UNUSABLE.converting()
          : CULLING_PROFILE_UNUSABLE.no_model()
  return { text, sub: s.problem === 'converting' ? CULLING_PROFILE_CONVERTING_SUB : CULLING_PROFILE_UNUSABLE_SUB }
}

/** The Decision tab's warning when the Score forecast is on and cannot run. */
export function scoreForecastWarning(s: CullingStageUsability): string {
  const why =
    s.problem === 'parked'
      ? `${s.provider_name ?? s.endpoint} is parked`
      : s.problem === 'removed'
        ? 'its endpoint was removed'
        : s.problem === 'converting'
          ? 'its model is still being prepared'
          : s.problem === 'no_questions'
            ? 'has no questions yet'
            : 'has no model'
  return SCORE_FORECAST_UNUSABLE(why)
}

/** The Start dialog's title and text: what the stage is missing, and what turning it off means. */
export function stageDialogText(
  stage: CullingStageKind,
  u: CullingModelsUsable,
  verb: CullingGateVerb,
): { title: string; body: string } {
  const s = u[stage]
  const title = dialogTitle(stage, s)
  const inRange = verb === 'start'
  const without =
    stage === 'culling_profile'
      ? u.score_forecast.on
        ? STAGE_DIALOG_WITHOUT_PROFILE
        : STAGE_DIALOG_WITHOUT_ANY(inRange)
      : u.culling_profile.on && u.culling_profile_filter
        ? STAGE_DIALOG_WITHOUT_FORECAST_RULE
        : STAGE_DIALOG_WITHOUT_FORECAST_ALL(inRange)
  const name = STAGE_IN_SENTENCE[stage]
  const body = `${STAGE_DIALOG_RUNS[verb](name)} ${STAGE_DIALOG_FIX(name, verb === 'send' ? 'send' : 'start')} ${without}`
  return { title, body }
}
