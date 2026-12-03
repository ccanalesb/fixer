import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { IdentityAPI, ImagesAPI, type PostNextCandidate } from '../../services/api'
import { useQuery } from '../../data'
import { keys } from '../../data/keys'
import { ImageDetailModal, modalPropsFor, useListNav } from '../image-view'
import { Button } from '../ui/Button'
import { Card, CardContent } from '../ui/Card'
import {
  REDISCOVER_OPEN_IN_PHOTOS,
  WORTH_SHOWING_EMPTY,
  WORTH_SHOWING_INTRO,
  WORTH_SHOWING_LOAD_MORE,
  WORTH_SHOWING_MARKED,
  WORTH_SHOWING_MARK_POSTED,
  WORTH_SHOWING_MARK_POSTED_ARIA,
  WORTH_SHOWING_TITLE,
  WORTH_SHOWING_UNDO,
} from '../../constants/strings'
import { WORTH_SHOWING_PHOTOS_LINK } from '../../routes/photosLink'
import { thumbnailUrl } from '../../utils/imageUrl'

const SUGGESTIONS_LIMIT = 20

function errMessage(e: unknown): string {
  if (e instanceof Error) return e.message
  return String(e)
}

/** Strong photos not posted yet, each with its reasons in words; Mark as posted takes one off. */
export function AdvisorPanel() {
  const navigate = useNavigate()
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [extra, setExtra] = useState<PostNextCandidate[]>([])
  // Hidden at once, before the list reloads without them.
  const [marked, setMarked] = useState<string[]>([])

  const initial = useQuery(keys.identity.postNext(null), () =>
    IdentityAPI.getSuggestions({ limit: SUGGESTIONS_LIMIT, offset: 0 }),
  )

  const seen = new Set<string>()
  const rows = [...initial.candidates, ...extra].filter((r) => {
    if (seen.has(r.image_key) || marked.includes(r.image_key)) return false
    seen.add(r.image_key)
    return true
  })
  const total = initial.total
  const listNav = useListNav(rows.map((r) => r.image_key))

  const handleLoadMore = () => {
    if (loadingMore) return
    setLoadingMore(true)
    setError(null)
    IdentityAPI.getSuggestions({
      limit: SUGGESTIONS_LIMIT,
      offset: initial.candidates.length + extra.length,
    })
      .then((res) => setExtra((prev) => [...prev, ...res.candidates]))
      .catch((e) => setError(errMessage(e)))
      .finally(() => setLoadingMore(false))
  }

  const markPosted = (imageKey: string) => {
    setError(null)
    setMarked((prev) => [...prev, imageKey])
    ImagesAPI.setInstagramPosted(imageKey, true).catch((e) => {
      setMarked((prev) => prev.filter((k) => k !== imageKey))
      setError(errMessage(e))
    })
  }

  const undoMarked = () => {
    const undo = marked
    setError(null)
    Promise.all(undo.map((k) => ImagesAPI.setInstagramPosted(k, false)))
      .then(() => setMarked((prev) => prev.filter((k) => !undo.includes(k))))
      .catch((e) => setError(errMessage(e)))
  }

  return (
    <section className="space-y-3" aria-labelledby="worth-showing-heading">
      <Card padding="md">
        <CardContent className="space-y-4 !text-text">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="worth-showing-heading" className="text-card-title text-text">
                {WORTH_SHOWING_TITLE}
              </h2>
              <p className="text-sm text-text-secondary">{WORTH_SHOWING_INTRO}</p>
            </div>
            {rows.length > 0 ? (
              <Button type="button" variant="primary" size="sm" onClick={() => navigate(WORTH_SHOWING_PHOTOS_LINK)}>
                {REDISCOVER_OPEN_IN_PHOTOS}
              </Button>
            ) : null}
          </div>

          {error ? (
            <p className="text-sm text-error" role="alert">
              {error}
            </p>
          ) : null}

          {rows.length === 0 ? (
            <p className="text-sm text-text-secondary" role="status">
              {WORTH_SHOWING_EMPTY}
            </p>
          ) : (
            <ul className="grid grid-cols-2 gap-4 md:grid-cols-4">
              {rows.map((row) => (
                <li key={row.image_key} className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => listNav.open(row.image_key)}
                    className="block aspect-[3/2] w-full overflow-hidden rounded-base bg-surface focus:outline-none focus:ring-2 focus:ring-accent"
                  >
                    <img
                      src={thumbnailUrl('catalog', row.image_key)}
                      alt={row.filename}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  </button>
                  <p className="truncate text-xs text-text-tertiary">{row.filename}</p>
                  <ul className="space-y-0.5 text-sm text-text">
                    {row.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className="text-xs font-medium text-accent hover:underline focus:outline-none focus:ring-2 focus:ring-accent rounded-sm"
                    aria-label={WORTH_SHOWING_MARK_POSTED_ARIA(row.filename || row.image_key)}
                    onClick={() => markPosted(row.image_key)}
                  >
                    {WORTH_SHOWING_MARK_POSTED}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {marked.length > 0 ? (
            <p className="text-sm text-text-secondary" role="status">
              {WORTH_SHOWING_MARKED(marked.length)}{' '}
              <button
                type="button"
                className="font-medium text-accent hover:underline"
                onClick={undoMarked}
              >
                {WORTH_SHOWING_UNDO}
              </button>
            </p>
          ) : null}

          {initial.candidates.length + extra.length < total ? (
            <div className="flex justify-center pt-2">
              <Button type="button" variant="secondary" disabled={loadingMore} onClick={handleLoadMore}>
                {WORTH_SHOWING_LOAD_MORE}
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {listNav.openKey ? (
        <ImageDetailModal
          imageKey={listNav.openKey}
          {...modalPropsFor('identity')}
          nav={listNav.nav}
          onClose={listNav.close}
        />
      ) : null}
    </section>
  )
}
