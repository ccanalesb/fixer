import { CULLING_MODELS_SAVED } from '../../constants/strings'

/** After a culling pipeline change: saved. Nothing runs until the photographer presses Re-decide or starts a run. */
export function PipelineSavedNote() {
  return <p className="text-sm text-success">{CULLING_MODELS_SAVED}</p>
}
