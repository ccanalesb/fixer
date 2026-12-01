// PROTOTYPE — throwaway. First use, today vs proposed, on one route:
// /prototype/first-use?variant=today|proposed. Photos and perspectives are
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
import { ProposedFirstUse } from './ProposedFirstUse'
import { TodayFirstUse } from './TodayFirstUse'

const VARIANTS = [
  { key: 'today', name: 'Today' },
  { key: 'proposed', name: 'Proposed' },
]

type Lens = { name: string; active: boolean; description: string }

export function FirstUsePrototypePage() {
  const [params, setParams] = useSearchParams()
  const variant = params.get('variant') ?? 'proposed'
  const [photos, setPhotos] = useState<ProtoPhoto[] | null>(null)
  const [lenses, setLenses] = useState<Lens[]>([])
  const [showNew, setShowNew] = useState(false)
  const [epoch, setEpoch] = useState(0)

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
      {variant === 'today' ? <TodayFirstUse /> : <ProposedFirstUse key={epoch} photos={photos} lenses={lenses} />}
      <PrototypeSwitcher variants={VARIANTS} current={variant} onChange={set}>
        <div className="flex items-center gap-2 rounded-full bg-black text-white shadow-deep px-3 py-1.5 text-xs">
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showNew} onChange={(e) => setShowNew(e.target.checked)} /> Mark what's new
          </label>
          <span className="opacity-40">|</span>
          <button onClick={() => setEpoch((e) => e + 1)} className="hover:underline">Restart</button>
        </div>
      </PrototypeSwitcher>
    </ShowProposed.Provider>
  )
}
