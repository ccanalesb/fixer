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

const STEPS = [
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
    breaks: 'This is the end of the guided path. Nothing points to what Fixer can do next.',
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

export function TodayFirstUse() {
  const [i, setI] = useState(0)
  const s = STEPS[i]
  return (
    <div className="min-h-screen bg-bg">
      <AppHeader items={[]} active="" onNav={() => {}} />
      <PageMain>
        <PageTitle
          title="First use today"
          subtitle={`Step ${i + 1} of ${STEPS.length}: what a new photographer has to find and do in the current app.`}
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
