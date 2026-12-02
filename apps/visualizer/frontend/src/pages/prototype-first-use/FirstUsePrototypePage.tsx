// PROTOTYPE — throwaway. First use, today vs proposed, on one route:
// /prototype/first-use?variant=today|today-shoot|today-criteria|today-continuity|proposed|criteria|continuity. Photos and perspectives are
// read from the running backend; everything else is in memory. Nothing is
// written anywhere.
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PrototypeSwitcher } from '../../components/shared/PrototypeSwitcher'
import { fromCatalogListRow } from '../../components/image-view/adapters'
import { ImagesAPI, PerspectivesAPI, type ImageView } from '../../services/api'
import { thumbnailUrl } from '../../utils/imageUrl'
import { ShowProposed } from '../prototype-navigation/shared'
import type { ProtoPhoto } from '../prototype-navigation/state'
import { ProposedFirstUse, type JumpTo, type Trouble } from './ProposedFirstUse'
import { ProposedCriteria } from './ProposedCriteria'
import { ProposedContinuity, type ContinuityAt } from './ProposedContinuity'
import { NEW_SHOOT_STEPS, TodayFirstUse } from './TodayFirstUse'
import { CRITERIA_STEPS } from './todayCriteriaSteps'
import { CONTINUITY_STEPS } from './todayContinuitySteps'

const VARIANTS = [
  { key: 'today', name: 'Today: first use' },
  { key: 'today-shoot', name: 'Today: a new shoot' },
  { key: 'today-criteria', name: 'Today: changing criteria' },
  { key: 'today-continuity', name: 'Today: following work' },
  { key: 'proposed', name: 'Proposed' },
  { key: 'criteria', name: 'Proposed: criteria' },
  { key: 'continuity', name: 'Proposed: following work' },
]

type Lens = { name: string; active: boolean; description: string }

export function FirstUsePrototypePage() {
  const [params, setParams] = useSearchParams()
  const variant = params.get('variant') ?? 'proposed'
  const [photos, setPhotos] = useState<ProtoPhoto[] | null>(null)
  const [lenses, setLenses] = useState<Lens[]>([])
  const [showNew, setShowNew] = useState(false)
  const [epoch, setEpoch] = useState(0)
  const [jumpTo, setJumpTo] = useState<JumpTo>('start')
  const [trouble, setTrouble] = useState<Trouble>('none')
  const [quitCount, setQuitCount] = useState(0)
  const [continuityAt, setContinuityAt] = useState<ContinuityAt>('home')

  useEffect(() => {
    Promise.all([ImagesAPI.listCatalog({ limit: 24, sort_by_date: 'newest' }), PerspectivesAPI.list()])
      .then(([res, ls]) => {
        setLenses(ls.map((l) => ({ name: l.display_name, active: l.active, description: (l.description ?? '').replace(/\*\*/g, '') })))
        setPhotos(
          res.images.map((img) => ({
            key: img.key,
            filename: img.filename ?? img.key,
            date: (img.date_taken ?? '').slice(0, 10),
            thumb: thumbnailUrl('catalog', img.key),
            folder: (img.filepath ?? '').split('/').slice(-2, -1)[0] ?? '',
            score: img.catalog_perspective_score ?? null,
            bestLens: img.description_best_perspective ?? null,
            burst: img.stack_member_count ?? 1,
            view: fromCatalogListRow(img),
          })),
        )
      })
      .catch(() => {
        setPhotos(
          Array.from({ length: 12 }, (_, i) => ({
            key: `stub-${i}`,
            filename: `R00${5900 + i}`,
            date: '2026-10-24',
            thumb: null,
            folder: 'Street 3',
            score: i % 3 ? null : 8,
            bestLens: 'Street',
            burst: 1,
            view: { image_type: 'catalog', key: `stub-${i}`, filename: `R00${5900 + i}` } as ImageView,
          })),
        )
      })
  }, [])

  const set = (k: string) => {
    const next = new URLSearchParams(params)
    next.set('variant', k)
    setParams(next, { replace: true })
  }

  if (!photos) return <div className="p-8 text-sm text-text-tertiary">Loading photos for the prototype…</div>

  return (
    <ShowProposed.Provider value={showNew}>
      {variant === 'today' ? (
        <TodayFirstUse />
      ) : variant === 'today-shoot' ? (
        <TodayFirstUse key="shoot" steps={NEW_SHOOT_STEPS} title="A new shoot today" />
      ) : variant === 'today-criteria' ? (
        <TodayFirstUse key="criteria" steps={CRITERIA_STEPS} title="Changing criteria today" />
      ) : variant === 'today-continuity' ? (
        <TodayFirstUse key="continuity" steps={CONTINUITY_STEPS} title="Following work today" />
      ) : variant === 'continuity' ? (
        <ProposedContinuity key={`${epoch}-${continuityAt}`} photos={photos} lenses={lenses} at={continuityAt} />
      ) : variant === 'criteria' ? (
        <ProposedCriteria key={epoch} photos={photos} lenses={lenses} />
      ) : <ProposedFirstUse key={`${epoch}-${jumpTo}`} photos={photos} lenses={lenses} jumpTo={jumpTo} trouble={trouble} quitCount={quitCount} />}
      <PrototypeSwitcher variants={VARIANTS} current={variant} onChange={set}>
        <div className="flex items-center gap-2 rounded-full bg-black text-white shadow-deep px-3 py-1.5 text-xs">
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showNew} onChange={(e) => setShowNew(e.target.checked)} /> Mark what's new
          </label>
          <span className="opacity-40">|</span>
          <button onClick={() => setEpoch((e) => e + 1)} className="hover:underline">Restart</button>
          <span className="opacity-40">|</span>
          {variant === 'continuity' ? (
            <select value={continuityAt} onChange={(e) => setContinuityAt(e.target.value as ContinuityAt)} className="bg-transparent text-white outline-none">
              <option className="text-black" value="home">Start at: Insights, Street 4 running</option>
              <option className="text-black" value="activity">Start at: Activity</option>
              <option className="text-black" value="paused">Start at: the AI stops answering</option>
              <option className="text-black" value="waiting">Start at: an online limit is reached</option>
              <option className="text-black" value="stopped">Start at: a run stopped by you</option>
              <option className="text-black" value="finish">Start at: Rediscover, Street 4 about to finish</option>
              <option className="text-black" value="old">Start at: a result made under older criteria</option>
              <option className="text-black" value="photo">Start at: what Fixer wrote to a photo</option>
            </select>
          ) : (
          <>
          <select
            value={jumpTo}
            onChange={(e) => {
              setJumpTo(e.target.value as JumpTo)
              set('proposed')
            }}
            className="bg-transparent text-white outline-none"
          >
            <option className="text-black" value="start">Jump to: setup</option>
            <option className="text-black" value="live">Jump to: first result, still preparing</option>
            <option className="text-black" value="home-first">Jump to: after the first result</option>
            <option className="text-black" value="home-complete">Jump to: archive done</option>
            <option className="text-black" value="shoot">Jump to: a new shoot</option>
          </select>
          <span className="opacity-40">|</span>
          <select value={trouble} onChange={(e) => setTrouble(e.target.value as Trouble)} className="bg-transparent text-white outline-none">
            <option className="text-black" value="none">Everything works</option>
            <option className="text-black" value="source-missing">Folder not found</option>
            <option className="text-black" value="step-fails">A preparation step fails</option>
            <option className="text-black" value="no-cull-model">No culling model to offer</option>
          </select>
          <span className="opacity-40">|</span>
          <button onClick={() => setQuitCount((n) => n + 1)} className="hover:underline">Quit and reopen Fixer</button>
          </>
          )}
        </div>
      </PrototypeSwitcher>
    </ShowProposed.Provider>
  )
}
