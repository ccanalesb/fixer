// PROTOTYPE — throwaway. Three whole-product navigation models for Fixer on one
// route: /prototype/navigation?variant=A|B|C&scenario=<id>.
// Photos and perspectives are read from the running backend; decisions, work
// and helpers are in-memory stubs. Nothing is written anywhere.
import { Fragment, useEffect, useReducer, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PrototypeSwitcher } from '../../components/shared/PrototypeSwitcher'
import { ImagesAPI, PerspectivesAPI } from '../../services/api'
import { thumbnailUrl } from '../../utils/imageUrl'
import { fromCatalogListRow } from '../../components/image-view/adapters'
import type { ImageView } from '../../services/api'
import { COVERAGE } from './coverage'
import { ShowProposed } from './shared'
import { SCENARIOS, reducer, scenarioState, type ProtoPhoto, type ScenarioId } from './state'
import { VariantA, VARIANT_A_NAME } from './VariantA'
import { VariantB, VARIANT_B_NAME } from './VariantB'
import { VariantC, VARIANT_C_NAME } from './VariantC'

const VARIANTS = [
  { key: 'A', name: VARIANT_A_NAME },
  { key: 'B', name: VARIANT_B_NAME },
  { key: 'C', name: VARIANT_C_NAME },
]

function stubPhotos(): ProtoPhoto[] {
  return Array.from({ length: 30 }, (_, i) => ({
    key: `stub-${i}`,
    filename: `R00${5900 + i}`,
    date: '2026-10-24',
    thumb: null,
    folder: 'Street 3',
    score: i % 4 === 0 ? 8 : i % 3 === 0 ? 6 : null,
    bestLens: 'Street',
    burst: i % 6 === 0 ? 3 : 1,
    view: { image_type: 'catalog', key: `stub-${i}`, filename: `R00${5900 + i}`, date_taken: '2026-10-24' } as ImageView,
  }))
}

export function NavigationPrototypePage() {
  const [params, setParams] = useSearchParams()
  const variant = params.get('variant') ?? 'A'
  const scenario = (params.get('scenario') as ScenarioId) ?? 'cull-shoot'
  const [photos, setPhotos] = useState<ProtoPhoto[] | null>(null)
  const [state, dispatch] = useReducer(reducer, null, () => scenarioState(scenario, []))
  const [epoch, setEpoch] = useState(0)
  const [showCoverage, setShowCoverage] = useState(false)
  const [taskOpen, setTaskOpen] = useState(true)
  const [showNew, setShowNew] = useState(false)

  useEffect(() => {
    let alive = true
    Promise.all([ImagesAPI.listCatalog({ limit: 40, sort_by_date: 'newest' }), PerspectivesAPI.list()])
      .then(([res, lenses]) => {
        if (!alive) return
        const names = lenses.map((l) => l.display_name)
        const list: ProtoPhoto[] = res.images.map((img) => ({
          key: img.key,
          filename: img.filename ?? img.key,
          date: (img.date_taken ?? '').slice(0, 10),
          thumb: thumbnailUrl('catalog', img.key),
          folder: (img.filepath ?? '').split('/').slice(-2, -1)[0] ?? '',
          score: img.catalog_perspective_score ?? null,
          bestLens: img.description_best_perspective ?? names[0] ?? null,
          burst: img.stack_member_count ?? 1,
          view: fromCatalogListRow(img),
        }))
        setPhotos(list.length ? list : stubPhotos())
      })
      .catch(() => alive && setPhotos(stubPhotos()))
    return () => {
      alive = false
    }
  }, [])

  // Reset the shared state whenever the scenario or the data changes; the
  // variant is keyed on `epoch` so its local navigation state starts fresh too.
  useEffect(() => {
    if (!photos) return
    dispatch({ type: 'reset', state: scenarioState(scenario, photos) })
    setEpoch((e) => e + 1)
    setTaskOpen(true)
  }, [scenario, photos])

  // Archive preparation advances on its own so first use can be followed.
  useEffect(() => {
    if (state.prep.status !== 'running') return
    const t = setInterval(() => dispatch({ type: 'prepTick' }), 1800)
    return () => clearInterval(t)
  }, [state.prep.status])

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    next.set(k, v)
    setParams(next, { replace: true })
  }

  const scen = SCENARIOS.find((s) => s.id === scenario) ?? SCENARIOS[1]
  const props = { state, dispatch, scenario }

  if (!photos || epoch === 0) {
    return <div className="p-8 text-sm text-text-tertiary">Loading photos for the prototype…</div>
  }

  return (
    <ShowProposed.Provider value={showNew}>
      {variant === 'A' && <VariantA key={`A-${epoch}`} {...props} />}
      {variant === 'B' && <VariantB key={`B-${epoch}`} {...props} />}
      {variant === 'C' && <VariantC key={`C-${epoch}`} {...props} />}

      {showCoverage && (
        <div className="fixed inset-0 z-[90] bg-black/40 flex items-center justify-center p-6" onClick={() => setShowCoverage(false)}>
          <div className="bg-bg rounded-card shadow-deep w-full max-w-6xl max-h-[85vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
            <div className="sticky top-0 bg-bg border-b border-border px-5 py-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-text">Where every capability lives ({COVERAGE.length})</h2>
                <p className="text-xs text-text-tertiary">“adv” = advanced layer · “gone” = removed on purpose · “+” = proposed, not in Fixer today</p>
              </div>
              <button onClick={() => setShowCoverage(false)} className="text-sm text-text-secondary hover:text-text">Close</button>
            </div>
            <table className="w-full text-xs">
              <thead className="text-left text-text-tertiary">
                <tr>
                  <th className="px-3 py-2 w-10">#</th>
                  <th className="px-3 py-2">Capability</th>
                  {VARIANTS.map((v) => (
                    <th key={v.key} className={`px-3 py-2 ${v.key === variant ? 'text-accent' : ''}`}>{v.key} — {v.name.split(' — ')[0]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COVERAGE.map((r, i) => (
                  <Fragment key={r.id}>
                    {(i === 0 || COVERAGE[i - 1].group !== r.group) && (
                      <tr><td colSpan={5} className="px-3 pt-3 pb-1 font-semibold text-text">{r.group}</td></tr>
                    )}
                    <tr className="border-t border-border align-top">
                      <td className="px-3 py-1.5 text-text-tertiary">{r.id}</td>
                      <td className="px-3 py-1.5 text-text">{r.capability}</td>
                      {(['A', 'B', 'C'] as const).map((k) => (
                        <td key={k} className={`px-3 py-1.5 ${k === variant ? 'text-text bg-accent-light' : 'text-text-secondary'}`}>{r[k]}</td>
                      ))}
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <PrototypeSwitcher variants={VARIANTS} current={variant} onChange={(k) => set('variant', k)}>
        <div className="flex flex-col items-center gap-2">
          {taskOpen && (
            <div className="max-w-xl rounded-card bg-bg border border-border shadow-deep px-4 py-2.5 text-sm text-text flex items-start gap-3">
              <span><b>Task:</b> {scen.task}</span>
              <button onClick={() => setTaskOpen(false)} className="text-text-tertiary hover:text-text">✕</button>
            </div>
          )}
          <div className="flex items-center gap-2 rounded-full bg-black text-white shadow-deep px-3 py-1.5 text-xs">
            <select
              value={scenario}
              onChange={(e) => set('scenario', e.target.value)}
              className="bg-transparent text-white outline-none"
            >
              {SCENARIOS.map((s) => (
                <option key={s.id} value={s.id} className="text-black">{s.label}</option>
              ))}
            </select>
            <span className="opacity-40">|</span>
            <button onClick={() => setShowCoverage(true)} className="hover:underline">Where things live</button>
            <span className="opacity-40">|</span>
            <label className="flex items-center gap-1 cursor-pointer">
              <input type="checkbox" checked={showNew} onChange={(e) => setShowNew(e.target.checked)} /> Mark what's new
            </label>
            <span className="opacity-40">|</span>
            <button onClick={() => {
                dispatch({ type: 'reset', state: scenarioState(scenario, photos) })
                setEpoch((e) => e + 1)
              }} className="hover:underline">
              Restart
            </button>
            <span className="opacity-40">|</span>
            <span className="opacity-70 max-w-[220px] truncate">{state.lastEvent}</span>
          </div>
        </div>
      </PrototypeSwitcher>
    </ShowProposed.Provider>
  )
}
