import type { CriteriaForecast } from '../../services/api'
import { toDraft, toSaved, withIds, type DraftQuestion } from '../cull/forecastQuestionsDraft'

type ForecastContent = CriteriaForecast['content']

/** The Forecast as it is edited: its setting, and its questions with keys that tell new ones apart. */
export interface ForecastEdit {
  enabled: boolean
  threshold: number
  high_from_level: number
  questions: DraftQuestion[]
}

export const toForecastEdit = (c: ForecastContent): ForecastEdit => ({ ...c, questions: toDraft(c.questions) })

export const fromForecastEdit = (e: ForecastEdit): ForecastContent => ({
  enabled: e.enabled,
  threshold: e.threshold,
  high_from_level: e.high_from_level,
  questions: toSaved(withIds(e.questions)),
})
