// PROTOTYPE — throwaway. Following work as it works today: from starting a run
// to using its result, with the screenshots already taken for first use. Kept
// apart from TodayFirstUse.tsx so that file exports only components.
import type { TodayStep } from './TodayFirstUse'
import analyze from './today/23-setup-analyze.png'
import freshJobs from './today/14-fresh-processing-jobs.png'
import liveJobs from './today/33-live-jobs.png'
import liveCulling from './today/32-live-culling.png'
import liveModal from './today/37-live-modal-from-culling.png'
import settings from './today/24-setup-settings.png'

export const CONTINUITY_STEPS: TodayStep[] = [
  {
    img: analyze,
    title: 'Start the work and lose sight of it',
    where: 'Processing → Analyze',
    does: 'Presses Analyze and reads "Analyze job started! Check Job Queue tab to monitor progress", followed by a job id.',
    breaks: 'There is no link to the queue and no indicator anywhere else in the app. Leaving the tab loses the choices made on Analyze.',
  },
  {
    img: liveJobs,
    title: 'Follow it in the Job Queue',
    where: 'Processing → Job Queue',
    does: 'Has to remember to come back to this tab and read the list of jobs.',
    breaks: 'Each row is a job type, an id and a raw status (pending, running, completed, failed, cancelled), not what happened to which photos. No notice appears when work finishes. When an online service hits its limit, the job retries after 2, 8 and 32 seconds and only the log says so.',
  },
  {
    img: freshJobs,
    title: 'Something stops or fails',
    where: 'Processing → Job Queue → job detail',
    does: 'Opens the job, reads its log and the raw metadata, and presses Retry. Retry keeps the request and continues from where the job stopped.',
    breaks: 'Cancel only stops at the next checkpoint and does not say what was kept. After Fixer restarts, some jobs start again and others are marked failed with "use Retry"; the banner does not name them. Errors list internal job names.',
  },
  {
    img: liveCulling,
    title: 'Use the result',
    where: 'Processing → Culling, Images, Identity',
    does: 'Looks for the photos in Culling and Images; for strong photos not yet posted, opens Mirror and Advisor on Identity.',
    breaks: 'No job links to the photos it changed. Past runs are stored but not shown, and nothing says which version of the criteria decided a photo. Advisor gives reasons such as "ranking_percentile=0.97"; "Posted to Instagram" is set from the photo’s File tab.',
  },
  {
    img: liveModal,
    title: 'Disagree with a decision',
    where: 'Photo detail → Culling',
    does: 'Presses "Agree with culling" or disagrees, or presses "Send to scoring" to keep a filtered photo.',
    breaks: 'Agreeing and disagreeing are recorded, but nothing reads them and the screen does not say so. "Send to scoring" is hidden once the photo is scored.',
  },
  {
    img: settings,
    title: 'See and undo what was written',
    where: 'Settings → Write-back, then the photo’s Lightroom tab',
    does: 'Turns write-back on; afterwards opens a photo’s Lightroom or XMP tab to see before and after, and undoes it photo by photo.',
    breaks: 'With the switch on, every cull, re-decide or send-by-hand is written at once, with no preview; Lightroom has to be closed. There is no way to undo everything a run wrote.',
  },
]
