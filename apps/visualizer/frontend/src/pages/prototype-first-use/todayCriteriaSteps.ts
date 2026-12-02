// PROTOTYPE — throwaway. Changing criteria as it works today, from the same
// screenshots as first use. Kept apart from TodayFirstUse.tsx so that file
// exports only components.
import type { TodayStep } from './TodayFirstUse'
import settings from './today/24-setup-settings.png'
import perspectives from './today/25-setup-perspectives.png'
import liveCulling from './today/32-live-culling.png'

export const CRITERIA_STEPS: TodayStep[] = [
  {
    img: perspectives,
    title: 'Find the criteria',
    where: 'Processing → Perspectives, and Processing → Settings → Culling',
    does: 'Opens three collapsed sections for rubrics, culling profiles and Score forecast questions, then goes to Settings for the forecast threshold, level and on/off.',
    breaks: 'One set of criteria lives in two tabs and four places, and each place saves differently. Nothing says the defaults are a starting point from Fixer.',
  },
  {
    img: perspectives,
    title: 'Edit a culling profile',
    where: 'Processing → Perspectives → Culling profiles',
    does: 'Rewords a question or its levels and presses "Save only".',
    breaks: 'Nothing happens until the next cull, which then asks the model again with no warning of the cost. Several profiles can be active at once and are combined by a hidden setting; a run cannot choose a profile. A deleted default profile cannot be brought back.',
  },
  {
    img: liveCulling,
    title: 'Change the set-aside rule',
    where: 'Processing → Perspectives, Settings → Culling',
    does: 'Changes the rule, the threshold or the active profile and accepts a confirm dialog.',
    breaks: 'Every photo is re-decided at once from stored answers, and with write-back on it is written to Lightroom automatically, with no preview. The rule is overwritten, not versioned, and each photo’s previous decision is replaced: there is no saying which rule decided it.',
  },
  {
    img: settings,
    title: 'Create the forecast questions',
    where: 'Processing → Settings → Culling',
    does: 'Presses "Create questions from my perspectives", because Fixer ships none.',
    breaks: 'The questions are copied once, only when the list is empty. Later rubric edits do not carry over, and nothing shows which question came from which rubric.',
  },
  {
    img: perspectives,
    title: 'Edit a perspective rubric',
    where: 'Processing → Perspectives',
    does: 'Rewrites a rubric and saves it.',
    breaks: 'Nothing is queued and photos keep scores from the old rubric with no sign of it. Only a hash of the old text is kept, so an earlier rubric cannot be read or restored (only reset to Fixer’s default).',
  },
]
