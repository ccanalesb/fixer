import { useMemo, useState, useTransition } from 'react'
import { ImagesAPI } from '../../services/api'
import { ImageDetailModal, ImageTile, fromCatalogListRow, modalPropsFor, useListNav } from '../image-view'
import { Pagination } from '../ui/Pagination'
import { TileGrid } from '../ui/TileGrid'
import { useQuery } from '../../data'
import { keys } from '../../data/keys'
import { useCatalogKind } from '../../hooks/useCatalogKind'
import type { RunDecision } from '../../types/run'
import { RUN_GRID_EMPTY } from '../../constants/strings'

const LIMIT = 50

/** The Photos grid scoped to one run, optionally to one number of its summary. */
export function RunPhotosGrid({
  runId,
  decision,
  revision,
}: {
  runId: string
  decision: RunDecision | null
  /** A fresh read of the run: re-read the photos too. */
  revision: number
}) {
  const [page, setPage] = useState(1)
  const [pageFor, setPageFor] = useState<string>('')
  const [isPending, startTransition] = useTransition()
  const catalogKind = useCatalogKind()
  const scopeId = `${runId}|${decision ?? ''}`
  // A different number starts at its first page.
  const currentPage = pageFor === scopeId ? page : 1

  const params = useMemo(
    () => ({
      run: runId,
      ...(decision ? { run_decision: decision } : {}),
      limit: LIMIT,
      offset: (currentPage - 1) * LIMIT,
    }),
    [runId, decision, currentPage],
  )
  const result = useQuery(keys.images.catalogList({ ...params, revision }), () => ImagesAPI.listCatalog(params))
  const images = result.images
  const listNav = useListNav(images.map((im) => im.key))
  const totalPages = Math.ceil(result.total / LIMIT)

  if (result.total === 0) return <p className="py-12 text-center text-sm text-text-secondary">{RUN_GRID_EMPTY}</p>

  return (
    <div className="space-y-6">
      <div className={`transition-opacity duration-150${isPending ? ' opacity-50 pointer-events-none' : ''}`}>
        <TileGrid>
          {images.map((image) => (
            <ImageTile
              key={image.key}
              image={fromCatalogListRow(image)}
              variant="grid"
              primaryScoreSource="catalog"
              catalogKind={catalogKind}
              onClick={() => listNav.open(image.key)}
            />
          ))}
        </TileGrid>
      </div>
      {totalPages > 1 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={(p) =>
            startTransition(() => {
              setPageFor(scopeId)
              setPage(p)
            })
          }
        />
      )}
      {listNav.openKey && (
        <ImageDetailModal imageKey={listNav.openKey} {...modalPropsFor('catalog')} nav={listNav.nav} onClose={listNav.close} />
      )}
    </div>
  )
}
