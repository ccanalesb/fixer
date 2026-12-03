import type { Run } from '../types/run'
import { countOf } from '../constants/strings'

/** What an unnamed run is called, by job type. */
const RUN_TITLES: Record<string, string> = {
  batch_analyze: 'Set aside, describe and score',
  batch_cull_photos_before_scoring: 'Set aside frames',
  batch_describe: 'Describe photos',
  batch_score: 'Score photos',
  batch_redecide_cull_verdicts_from_stored_answers: 'Re-decide from the answers Fixer has',
  lr_writeback: 'Write marks to Lightroom',
  catalog_cache_build: 'Preparing your photos',
  catalog_sync: 'Checking for new and changed photos',
  batch_embed_image: 'Finding similar photos',
  batch_stack_detect: 'Grouping bursts',
  batch_catalog_similarity: 'Finding near-duplicates',
  batch_frame_substance: 'Finding empty or unreadable frames',
  app_model_install: 'Installing an AI model on this Mac',
  single_describe: 'Describe one photo',
  single_score: 'Score one photo',
}

/** What the run does, in the photographer's words. */
const RUN_DOES: Record<string, string> = {
  batch_analyze: 'Set aside, describe and score',
  batch_cull_photos_before_scoring: 'Set aside frames not worth your time',
  batch_describe: 'Describe',
  batch_score: 'Score through your perspectives',
  batch_redecide_cull_verdicts_from_stored_answers: 'Re-decide each photo from the answers Fixer already has',
  lr_writeback: 'Write stars and rejects to Lightroom',
  catalog_cache_build: 'Read your photos and prepare them for browsing, culling and similar photos',
  catalog_sync: 'Read new and changed photos',
  batch_embed_image: 'Prepare photos for finding similar ones',
  batch_stack_detect: 'Group photos taken in a burst',
  batch_catalog_similarity: 'Find near-duplicate photos',
  batch_frame_substance: 'Find empty or unreadable frames',
  app_model_install: 'Install an AI model on this Mac',
  single_describe: 'Describe one photo',
  single_score: 'Score one photo',
}

const CULLS = new Set(['batch_analyze', 'batch_cull_photos_before_scoring'])
const USES_AI_HELPERS = new Set(['batch_analyze', 'batch_describe', 'batch_score', 'single_describe', 'single_score'])

/** Runs on one photo: they finish without a notice, the photo shows the result. */
export const SINGLE_PHOTO_RUN_TYPES = new Set(['single_describe', 'single_score'])

export function runCulls(run: Pick<Run, 'type'>): boolean {
  return CULLS.has(run.type)
}

export function runTitle(run: Pick<Run, 'name' | 'type'>): string {
  return run.name ?? RUN_TITLES[run.type] ?? run.type
}

export function runDoes(run: Pick<Run, 'type'>): string {
  return RUN_DOES[run.type] ?? run.type
}

export function runModels(run: Pick<Run, 'type' | 'provider_id' | 'provider_model'>): string {
  const chosen = run.provider_model
    ? `${run.provider_model}${run.provider_id ? ` (${run.provider_id})` : ''}`
    : null
  if (run.type === 'batch_cull_photos_before_scoring') return 'Your culling models'
  if (run.type === 'batch_analyze') return chosen ? `Your culling models · ${chosen}` : 'Your culling models and AI helpers'
  if (USES_AI_HELPERS.has(run.type)) return chosen ?? 'Your AI helpers'
  return 'No AI is asked'
}

/** "412 photos in Street 4", or null for a run that does not work on a set of photos. */
export function runPhotosLine(run: Pick<Run, 'summary' | 'name'>): string | null {
  if (!run.summary) return null
  const photos = countOf(run.summary.photos, 'photo', 'photos')
  return run.name ? `${photos} in ${run.name}` : photos
}

/** Photos the run has decided: kept plus set aside. */
export function runChecked(run: Pick<Run, 'summary'>): number {
  return run.summary ? run.summary.kept + run.summary.set_aside : 0
}

function phaseOf(currentStep: string | null | undefined): string {
  const step = (currentStep ?? '').toLowerCase()
  if (step.includes('[score]') || step.startsWith('scor')) return 'Scoring'
  if (step.includes('[describe]') || step.startsWith('describ')) return 'Describing'
  if (step.includes('[cull]') || step.includes('cull') || step.includes('frame substance')) return 'Setting aside'
  return 'Working'
}

const fmt = (n: number) => n.toLocaleString('en-US')

export type RunBadge = { label: string; variant: 'default' | 'success' | 'warning' | 'error' | 'accent' }

export function runBadge(run: Pick<Run, 'status'>): RunBadge {
  switch (run.status) {
    case 'queued':
      return { label: 'Queued', variant: 'default' }
    case 'running':
      return { label: 'Running', variant: 'accent' }
    case 'paused':
      return { label: 'Paused', variant: 'warning' }
    case 'waiting':
      return { label: 'Waiting', variant: 'warning' }
    case 'stopped':
      return { label: 'Stopped', variant: 'warning' }
    case 'failed':
      return { label: 'Problem', variant: 'error' }
    case 'finished':
      return { label: 'Finished', variant: 'success' }
  }
}

const clock = (iso: string | null | undefined): string | null => {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

/** Minutes left until `iso`, at least 1. */
export function minutesLeft(iso: string | null | undefined, nowMs: number = Date.now()): number {
  const at = iso ? Date.parse(iso) : Number.NaN
  if (!Number.isFinite(at)) return 1
  return Math.max(1, Math.ceil((at - nowMs) / 60_000))
}

const possessive = (name: string) => (name.endsWith('s') ? `${name}’` : `${name}’s`)

/** What went wrong with the AI, after "Paused, " or "Stopped, ". */
function aiTrouble(failure: Run['pause']): string {
  const name = failure?.provider_name ?? 'the AI service'
  const ai = failure?.stage ? 'the culling model' : 'the AI'
  switch (failure?.layer) {
    case 'key':
      return 'the AI service refused the key'
    case 'billing':
      return 'the AI service asks for payment'
    case 'model':
      return 'the model isn’t available'
    case 'limit': {
      const at = clock(failure.resets_at)
      return at ? `${possessive(name)} limit resets at ${at}` : `${possessive(name)} limit is reached`
    }
    case 'consent':
      return `waiting for your agreement to send photos to ${name}`
    case 'answer':
      return `${possessive(ai)} answers can’t be used`
    default:
      return `${ai} isn’t answering`
  }
}

/** Why a paused run paused, in one sentence. */
export function pausedSentence(pause: Run['pause']): string {
  return `Paused, ${aiTrouble(pause)}`
}

/** What a waiting run waits for: "Waiting for OpenRouter’s limit to reset, about 4 min". */
export function waitingSentence(wait: Run['wait'], nowMs: number = Date.now()): string {
  if (wait?.reason === 'ai_helper') return 'Waiting for an AI helper that can read photos'
  if (wait?.reason === 'culling_model') return `Waiting for ${wait.model ?? 'the culling model'} to finish preparing on this Mac`
  const name = wait?.provider_name ?? 'the AI service'
  return `Waiting for ${possessive(name)} limit to reset, about ${minutesLeft(wait?.until, nowMs)} min`
}

/** One sentence on where the run stands. */
export function runStatusSentence(run: Run, nowMs: number = Date.now()): string {
  const s = run.summary
  switch (run.status) {
    case 'paused':
      return pausedSentence(run.pause)
    case 'waiting':
      return waitingSentence(run.wait, nowMs)
    case 'queued':
      return run.resumed_after_restart_at
        ? 'Continues where it stopped when Fixer closed'
        : 'Waiting for the run before it to finish'
    case 'running': {
      const resumed = run.resumed_after_restart_at ? ' · continued after Fixer reopened' : ''
      return `${phaseOf(run.current_step)} · ${run.progress}%${resumed}`
    }
    case 'stopped':
      return s && s.to_do !== null ? `Stopped by you · ${fmt(s.to_do)} still to do` : 'Stopped by you'
    case 'failed': {
      if (run.source_unavailable_path) {
        return `Stopped: ${run.source_unavailable_path} is not there. Is the drive connected?`
      }
      const stopped = run.problem ? `Stopped, ${aiTrouble(run.problem)}` : 'Stopped by a problem'
      return s && s.to_do !== null && s.to_do > 0 ? `${stopped} · ${fmt(s.to_do)} still to do` : stopped
    }
    case 'finished':
      if (s && runCulls(run)) return `Finished · ${fmt(s.kept)} kept, ${fmt(s.set_aside)} set aside`
      if (s) return `Finished · ${countOf(s.photos, 'photo', 'photos')}`
      return 'Finished'
  }
}

/** What has been decided so far, for a run that sets photos aside; null otherwise. */
export function runSoFar(run: Run): string | null {
  if (!run.summary) return null
  if (runCulls(run)) return `${fmt(run.summary.kept)} kept · ${fmt(run.summary.set_aside)} set aside`
  if (run.summary.to_do !== null) {
    return `${fmt(run.summary.photos - run.summary.to_do)} of ${fmt(run.summary.photos)} done`
  }
  return null
}

const whenFmt = (iso: string | null | undefined): string | null => {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function runWhen(run: Pick<Run, 'status' | 'created_at' | 'started_at' | 'completed_at'>): string {
  const started = whenFmt(run.started_at) ?? whenFmt(run.created_at) ?? ''
  const ended = whenFmt(run.completed_at)
  switch (run.status) {
    case 'queued':
      return `Asked for ${whenFmt(run.created_at) ?? ''}`.trim()
    case 'running':
    case 'paused':
    case 'waiting':
      return `Started ${started}`
    case 'finished':
      return ended ? `Finished ${ended}` : `Started ${started}`
    case 'stopped':
    case 'failed':
      return ended ? `Stopped ${ended}` : `Started ${started}`
  }
}

/** The header's running-work indicator: "1 running · Street 4, 55%", or "Activity" when idle. */
export function activityIndicatorLabel(active: readonly Run[]): string {
  if (active.length === 0) return 'Activity'
  const first = active.find((r) => r.status === 'running') ?? active[0]!
  const where =
    first.status === 'running' ? `${first.progress}%` : first.status === 'queued' ? 'queued' : first.status
  return `${active.length} running · ${runTitle(first)}, ${where}`
}

/** The finish notice: "Street 4 is done: 63 kept, 349 set aside". */
export function runFinishedNotice(run: Run): string {
  const title = runTitle(run)
  if (run.status === 'paused') return `${title}: ${pausedSentence(run.pause)}`
  if (run.status === 'failed' || run.status === 'stopped') {
    if (run.source_unavailable_path) return `${title} stopped: ${run.source_unavailable_path} is not there`
    return run.problem ? `${title}: Stopped, ${aiTrouble(run.problem)}` : `${title} stopped by a problem`
  }
  const s = run.summary
  if (s && runCulls(run)) return `${title} is done: ${fmt(s.kept)} kept, ${fmt(s.set_aside)} set aside`
  if (s) return `${title} is done: ${countOf(s.photos, 'photo', 'photos')}`
  return `${title} is done`
}
