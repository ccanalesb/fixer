// PROTOTYPE — throwaway. First use as it works today, from screenshots of a
// fresh install (taken on master at d280dbed, 10 Nov 2026), in the order a
// photographer has to discover them.
import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card/Card'
import { AppHeader, PageMain, PageTitle } from '../prototype-navigation/shared'
import welcome from './today/20-setup-welcome.png'
import clip from './today/26-setup-clip-confirm.png'
import images from './today/21-setup-images.png'
import providers from './today/22-setup-providers.png'
import settings from './today/24-setup-settings.png'
import perspectives from './today/25-setup-perspectives.png'
import analyze from './today/23-setup-analyze.png'
import jobs from './today/14-fresh-processing-jobs.png'
import liveImages from './today/31-live-images.png'
import liveCulling from './today/32-live-culling.png'
import liveJobs from './today/33-live-jobs.png'
import liveModal from './today/37-live-modal-from-culling.png'

export type TodayStep = { img: string; title: string; where: string; does: string; breaks: string }

export const FIRST_USE_STEPS: TodayStep[] = [
  {
    img: welcome,
    title: 'Welcome: choose the photos and import',
    where: 'Insights (first run)',
    does: 'Chooses a folder or .lrcat and presses Import.',
    breaks: 'Says "two steps and your photos are here". Nothing says that culling, descriptions and scores need AI the photographer has to supply. (Before that, a fresh install cannot reach this screen at all; that defect is assumed fixed.)',
  },
  {
    img: clip,
    title: 'Before you import: a model download',
    where: 'Dialog',
    does: 'Accepts a ~350 MB download from huggingface.co.',
    breaks: 'The first AI the photographer meets is one they never asked for, explained as machinery.',
  },
  {
    img: images,
    title: 'Images fills in',
    where: 'Images',
    does: 'Browses photos while the import runs.',
    breaks: 'This is the end of the guided path. Nothing points to what Fixer can do next. If the folder is not there (a NAS not mounted), the import ends with no photos and no message. Closing Fixer mid-import marks it failed; it has to be retried by hand. Only a failed model download gets its own message.',
  },
  {
    img: providers,
    title: 'Find out that AI is missing',
    where: 'Processing → Providers',
    does: 'Has to know to open Processing, then Providers. Must run a model server or hold an API key and add it by hand.',
    breaks: '"No provider left that can read a photo." Culling needs a fine-tuned SmolVLM model with a decision head, which a photographer cannot produce. No test with a photo before saving.',
  },
  {
    img: settings,
    title: 'Turn culling on',
    where: 'Processing → Settings',
    does: 'Finds the culling switches, the filter and the Score forecast threshold in a different tab.',
    breaks: 'Both culling stages start off. The model is chosen in Providers, the switches live here.',
  },
  {
    img: perspectives,
    title: 'Find the criteria',
    where: 'Processing → Perspectives',
    does: 'Opens three collapsed sections: rubrics, culling profiles, forecast questions.',
    breaks: 'The defaults exist and are editable, but nothing presents them as a starting point. One intent is spread over four places, each saving differently.',
  },
  {
    img: analyze,
    title: 'Start the work',
    where: 'Processing → Analyze',
    does: 'Picks dates, perspectives (shown with slugs), minimum rating and three Force options, then presses Analyze.',
    breaks: 'No count of photos in scope, no estimate, no sign of which model answers. If a culling stage cannot run, the Fix link abandons the request and its choices.',
  },
  {
    img: jobs,
    title: 'Look for the result',
    where: 'Processing → Job Queue',
    does: 'Follows "Check Job Queue tab to monitor progress", then has to know which tab shows the outcome.',
    breaks: 'The queue says something ran, not what happened to the photos. No job links to the photos it changed.',
  },
]

export const NEW_SHOOT_STEPS: TodayStep[] = [
  {
    img: liveImages,
    title: 'The new shoot is not announced',
    where: 'Images',
    does: 'Knows a shoot was imported into Lightroom and has to remember to come to Fixer.',
    breaks: 'New photos are synced only as the first step of the next photo job. Nothing says "new"; the filter bar has a Month list of about 80 entries.',
  },
  {
    img: analyze,
    title: 'Start the work by date',
    where: 'Processing → Analyze',
    does: 'Picks a date preset or range that covers the shoot, the perspectives and the Force options, then presses Analyze.',
    breaks: 'Scope is a date range, not "this shoot". No count, no estimate, no sign of which model answers or of what is reused.',
  },
  {
    img: liveJobs,
    title: 'Follow it in the queue',
    where: 'Processing → Job Queue',
    does: 'Watches the job; if it fails, opens its detail and reads the log.',
    breaks: 'Statuses are raw (completed, failed). A failed job has to be started again from Analyze; nothing keeps the request.',
  },
  {
    img: liveCulling,
    title: 'Review what was set aside',
    where: 'Processing → Culling',
    does: 'Reads the filtered list, sorted by score forecast.',
    breaks: 'Reasons are level fractions ("Immediate impact 2/7"). Kept photos are in another place (Images → Culling catalog); photos not checked yet have no list.',
  },
  {
    img: liveModal,
    title: 'Try to keep a photo',
    where: 'Photo detail → Culling',
    does: 'Opens a filtered photo it likes and looks for a way to keep it.',
    breaks: 'The only way to keep it is "Send to scoring", hidden once the photo is already scored. "Agree with culling" only records feedback.',
  },
  {
    img: settings,
    title: 'Carry it to Lightroom',
    where: 'Processing → Settings → Write-back',
    does: 'Turns write-back on at the bottom of Settings.',
    breaks: 'Once on, it writes automatically after every cull or re-decide, with no preview of what will change.',
  },
]

export function TodayFirstUse({ steps = FIRST_USE_STEPS, title = 'First use today' }: { steps?: TodayStep[]; title?: string }) {
  const STEPS = steps
  const [i, setI] = useState(0)
  const s = STEPS[i]
  return (
    <div className="min-h-screen bg-bg">
      <AppHeader items={[]} active="" onNav={() => {}} />
      <PageMain>
        <PageTitle
          title={title}
          subtitle={`Step ${i + 1} of ${STEPS.length}: what the photographer has to find and do in the current app.`}
          actions={
            <>
              <Button size="sm" disabled={i === 0} onClick={() => setI(i - 1)}>‹ Prev</Button>
              <Button size="sm" variant="primary" disabled={i === STEPS.length - 1} onClick={() => setI(i + 1)}>Next ›</Button>
            </>
          }
        />
        <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
          <div className="overflow-hidden rounded-card border border-border bg-surface">
            <img src={s.img} alt={s.title} className="w-full" />
          </div>
          <div className="space-y-4">
            <Card>
              <h3 className="text-card-title text-text">{s.title}</h3>
              <p className="mt-1 text-sm text-text-tertiary">{s.where}</p>
              <div className="mt-4 space-y-3 text-sm">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary mb-1">The photographer</div>
                  <p className="text-text">{s.does}</p>
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary mb-1">Where it breaks</div>
                  <p className="text-text">{s.breaks}</p>
                </div>
              </div>
            </Card>
            <ol className="space-y-1 text-sm">
              {STEPS.map((x, j) => (
                <li key={j}>
                  <button
                    onClick={() => setI(j)}
                    className={`w-full rounded-base px-3 py-1.5 text-left ${j === i ? 'bg-surface font-semibold text-text' : 'text-text-secondary hover:bg-surface'}`}
                  >
                    {j + 1}. {x.title}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </PageMain>
    </div>
  )
}
