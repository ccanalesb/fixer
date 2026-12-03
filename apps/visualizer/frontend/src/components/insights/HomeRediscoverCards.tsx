import { Suspense, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { IdentityAPI } from '../../services/api'
import { ErrorBoundary, ErrorState, retryIdentityAdvisor, retryIdentityMirror, useQuery } from '../../data'
import { keys } from '../../data/keys'
import { Card } from '../ui/Card'
import { ImageDetailModal, modalPropsFor, useListNav } from '../image-view'
import {
  MSG_LOADING,
  REDISCOVER_ROUTE,
  WORTH_SHOWING_EMPTY,
  WORTH_SHOWING_HOME_INTRO,
  WORTH_SHOWING_TITLE,
  YOUR_STYLE_EMPTY,
  YOUR_STYLE_HOME_SENTENCE,
  YOUR_STYLE_NONE_LEADS,
  YOUR_STYLE_TITLE,
  NAV_REDISCOVER,
} from '../../constants/strings'
import { thumbnailUrl } from '../../utils/imageUrl'
import { listInWords } from '../identity/styleWords'

const HOME_WORTH_SHOWING_LIMIT = 6

function HomeCard({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <Card padding="md">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-card-title text-text">{title}</h2>
          {intro ? <p className="text-sm text-text-secondary">{intro}</p> : null}
        </div>
        <Link to={REDISCOVER_ROUTE} className="text-sm font-medium text-accent hover:underline">
          {NAV_REDISCOVER}
        </Link>
      </div>
      <div className="mt-3">{children}</div>
    </Card>
  )
}

function WorthShowingThumbs() {
  const data = useQuery(keys.identity.postNextHome(), () =>
    IdentityAPI.getSuggestions({ limit: HOME_WORTH_SHOWING_LIMIT, offset: 0 }),
  )
  const listNav = useListNav(data.candidates.map((c) => c.image_key))

  if (data.candidates.length === 0) {
    return <p className="text-sm text-text-secondary">{WORTH_SHOWING_EMPTY}</p>
  }
  return (
    <>
      <ul className="grid grid-cols-3 gap-2 md:grid-cols-6">
        {data.candidates.map((c) => (
          <li key={c.image_key}>
            <button
              type="button"
              onClick={() => listNav.open(c.image_key)}
              title={c.reasons[0]}
              className="block aspect-square w-full overflow-hidden rounded-base bg-surface focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <img
                src={thumbnailUrl('catalog', c.image_key)}
                alt={c.filename}
                className="h-full w-full object-cover"
                loading="lazy"
              />
            </button>
          </li>
        ))}
      </ul>
      {listNav.openKey ? (
        <ImageDetailModal
          imageKey={listNav.openKey}
          {...modalPropsFor('identity')}
          nav={listNav.nav}
          onClose={listNav.close}
        />
      ) : null}
    </>
  )
}

function YourStyleSentence() {
  const data = useQuery(keys.identity.mirror(), () => IdentityAPI.getMirror())
  const names = data.sections.slice(0, 2).map((s) => s.display_name)
  return (
    <p className="text-sm text-text">
      {names.length > 0
        ? YOUR_STYLE_HOME_SENTENCE(listInWords(names))
        : data.other_lenses.length > 0
          ? YOUR_STYLE_NONE_LEADS
          : YOUR_STYLE_EMPTY}
    </p>
  )
}

const loading = <p className="text-sm text-text-secondary">{MSG_LOADING}</p>

/** Home's Worth showing and Your style cards; each loads and fails on its own. */
export function HomeRediscoverCards() {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <HomeCard title={WORTH_SHOWING_TITLE} intro={WORTH_SHOWING_HOME_INTRO}>
        <ErrorBoundary
          fallback={({ error, reset }) => (
            <ErrorState
              error={error}
              reset={() => {
                retryIdentityAdvisor()
                reset()
              }}
            />
          )}
        >
          <Suspense fallback={loading}>
            <WorthShowingThumbs />
          </Suspense>
        </ErrorBoundary>
      </HomeCard>
      <HomeCard title={YOUR_STYLE_TITLE}>
        <ErrorBoundary
          fallback={({ error, reset }) => (
            <ErrorState
              error={error}
              reset={() => {
                retryIdentityMirror()
                reset()
              }}
            />
          )}
        >
          <Suspense fallback={loading}>
            <YourStyleSentence />
          </Suspense>
        </ErrorBoundary>
      </HomeCard>
    </div>
  )
}
