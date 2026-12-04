import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  IdentityAPI,
  type MirrorExemplar,
  type MirrorOtherLens,
  type MirrorResponse,
  type MirrorTechniqueSection,
} from '../../services/api'
import { useQuery } from '../../data'
import { keys } from '../../data/keys'
import { Button } from '../ui/Button'
import { Card, CardContent } from '../ui/Card'
import { ImageDetailModal, modalPropsFor, useListNav } from '../image-view'
import {
  REDISCOVER_OPEN_IN_PHOTOS,
  YOUR_STYLE_EMPTY,
  YOUR_STYLE_EVEN,
  YOUR_STYLE_INTRO,
  YOUR_STYLE_LOW_COVERAGE,
  YOUR_STYLE_NEVER_HIGHEST,
  YOUR_STYLE_NONE_LEADS,
  YOUR_STYLE_NOTES_MENTION,
  YOUR_STYLE_OTHER,
  YOUR_STYLE_OTHER_SUMMARY,
  YOUR_STYLE_STRONGEST_SHARE,
  YOUR_STYLE_TITLE,
  YOUR_STYLE_WHY_HERE,
} from '../../constants/strings'
import { strongestForPhotosLink } from '../../routes/photosLink'
import { ExemplarRail } from './ExemplarRail'
import { STYLE_WORDS_LIMIT, lensStandingInWords, listInWords } from './styleWords'

type ShareFields = Pick<MirrorTechniqueSection, 'display_name' | 'win_rate' | 'chance_rate' | 'votes'>

function shareInWords(section: ShareFields): string {
  const chancePct = Math.round(section.chance_rate * 100)
  if (section.votes === 0) return YOUR_STYLE_NEVER_HIGHEST(section.display_name, chancePct)
  return YOUR_STYLE_STRONGEST_SHARE(section.display_name, Math.round(section.win_rate * 100), chancePct)
}

function MirrorStandoutContext({
  section,
  exemplar,
}: {
  section: ShareFields
  exemplar: MirrorExemplar
}) {
  return (
    <div className="rounded-base border border-accent/40 bg-bg p-3">
      <p className="text-base font-semibold text-text">
        {lensStandingInWords(exemplar.percentile, section.display_name)}
      </p>
      <p className="mt-2 text-sm text-text-secondary">{shareInWords(section)}</p>
    </div>
  )
}

function TechniqueBlock({
  section,
  onOpenExemplar,
  pageSize,
  initialLimit,
}: {
  section: MirrorTechniqueSection
  onOpenExemplar: (exemplar: MirrorExemplar, index: number, exemplars: MirrorExemplar[]) => void
  pageSize?: number
  initialLimit?: number
}) {
  const navigate = useNavigate()
  const words = section.descriptors.slice(0, STYLE_WORDS_LIMIT).map((d) => d.token)
  return (
    <section className="space-y-3" aria-labelledby={`mirror-tech-${section.perspective_slug}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 id={`mirror-tech-${section.perspective_slug}`} className="text-sm font-semibold text-text">
              {section.display_name}
            </h3>
            <span className="text-sm text-accent">{section.strength_label}</span>
          </div>
          <p className="text-sm text-text-secondary">{shareInWords(section)}</p>
          {words.length > 0 ? (
            <p className="text-sm text-text-secondary">{YOUR_STYLE_NOTES_MENTION(listInWords(words))}</p>
          ) : null}
          {section.leading_not_distinctive ? (
            <p className="text-sm text-text-tertiary">{YOUR_STYLE_EVEN}</p>
          ) : null}
          {section.low_coverage ? (
            <p className="text-xs text-warning">
              {YOUR_STYLE_LOW_COVERAGE(Math.round(section.coverage * 100))}
            </p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={() => navigate(strongestForPhotosLink(section.perspective_slug))}
        >
          {REDISCOVER_OPEN_IN_PHOTOS}
        </Button>
      </div>

      <ExemplarRail
        perspectiveSlug={section.perspective_slug}
        initialItems={section.exemplars}
        initialTotal={section.exemplar_total}
        onOpenExemplar={onOpenExemplar}
        pageSize={pageSize}
        initialLimit={initialLimit}
      />
    </section>
  )
}

function OtherLensRow({
  lens,
  onOpenExemplar,
  pageSize,
  initialLimit,
}: {
  lens: MirrorOtherLens
  onOpenExemplar: (exemplar: MirrorExemplar, index: number, exemplars: MirrorExemplar[]) => void
  pageSize?: number
  initialLimit?: number
}) {
  const navigate = useNavigate()
  return (
    <details className="rounded-base border border-border bg-bg">
      <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-3 px-4 py-3 marker:content-none">
        <span className="text-sm font-semibold text-text">{lens.display_name}</span>
        <span className="text-sm text-text-secondary">{shareInWords(lens)}</span>
        {lens.low_coverage ? (
          <span className="text-xs text-warning">
            {YOUR_STYLE_LOW_COVERAGE(Math.round(lens.coverage * 100))}
          </span>
        ) : null}
      </summary>
      <div className="space-y-3 border-t border-border px-4 pb-4 pt-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => navigate(strongestForPhotosLink(lens.perspective_slug))}
        >
          {REDISCOVER_OPEN_IN_PHOTOS}
        </Button>
        <ExemplarRail
          perspectiveSlug={lens.perspective_slug}
          initialTotal={lens.exemplar_total}
          onOpenExemplar={onOpenExemplar}
          pageSize={pageSize}
          initialLimit={initialLimit}
        />
      </div>
    </details>
  )
}

function MirrorContent({ data }: { data: MirrorResponse }) {
  const [modal, setModal] = useState<{
    section: ShareFields & Pick<MirrorTechniqueSection, 'perspective_slug' | 'z_score'>
    exemplars: MirrorExemplar[]
  } | null>(null)
  const listNav = useListNav(modal?.exemplars.map((e) => e.image_key) ?? [])

  if (data.sections.length === 0 && data.other_lenses.length === 0) {
    return (
      <p className="text-sm text-text-secondary" role="status">
        {YOUR_STYLE_EMPTY}
      </p>
    )
  }

  function openFromSection(
    section: MirrorTechniqueSection | MirrorOtherLens,
    index: number,
    exemplars: MirrorExemplar[],
  ) {
    setModal({
      section: {
        perspective_slug: section.perspective_slug,
        display_name: section.display_name,
        win_rate: section.win_rate,
        chance_rate: section.chance_rate,
        votes: section.votes,
        z_score: section.z_score,
      },
      exemplars,
    })
    const key = exemplars[index]?.image_key
    if (key !== undefined) listNav.open(key)
  }

  function closeModal() {
    setModal(null)
    listNav.close()
  }

  let contextSlot: ReactNode = null
  if (modal) {
    const exemplar =
      modal.exemplars.find((e) => e.image_key === listNav.openKey) ?? modal.exemplars[0]
    contextSlot = (
      <div>
        <h3 className="mb-3 text-lg font-semibold text-text">{YOUR_STYLE_WHY_HERE}</h3>
        <MirrorStandoutContext section={modal.section} exemplar={exemplar} />
      </div>
    )
  }

  const exemplarPageSize = data.meta?.exemplar_page_size ?? undefined
  const exemplarInitialLimit = data.meta?.exemplar_initial_limit ?? undefined

  return (
    <>
      {data.sections.length === 0 ? (
        <p className="text-sm text-text-secondary" role="status">
          {YOUR_STYLE_NONE_LEADS}
        </p>
      ) : null}
      <div className="divide-y divide-border [&>*]:py-4 [&>*:first-child]:pt-0">
        {data.sections.map((section) => (
          <TechniqueBlock
            key={section.perspective_slug}
            section={section}
            onOpenExemplar={(_exemplar, index, exemplars) =>
              openFromSection(section, index, exemplars)
            }
            pageSize={exemplarPageSize}
            initialLimit={exemplarInitialLimit}
          />
        ))}
      </div>

      {data.other_lenses.length > 0 ? (
        <details className="rounded-base border border-border">
          <summary className="cursor-pointer list-none px-4 py-3 marker:content-none">
            <h3 className="text-sm font-semibold text-text">{YOUR_STYLE_OTHER}</h3>
            <p className="mt-1 text-sm text-text-secondary">{YOUR_STYLE_OTHER_SUMMARY}</p>
          </summary>
          <div className="space-y-3 border-t border-border px-4 py-4">
            {data.other_lenses.map((lens) => (
              <OtherLensRow
                key={lens.perspective_slug}
                lens={lens}
                onOpenExemplar={(_exemplar, index, exemplars) =>
                  openFromSection(lens, index, exemplars)
                }
                pageSize={exemplarPageSize}
                initialLimit={exemplarInitialLimit}
              />
            ))}
          </div>
        </details>
      ) : null}

      {modal && listNav.openKey ? (
        <ImageDetailModal
          imageKey={listNav.openKey}
          {...modalPropsFor('identity')}
          scorePerspectiveSlug={modal.section.perspective_slug}
          contextSlot={contextSlot}
          nav={listNav.nav}
          onClose={closeModal}
        />
      ) : null}
    </>
  )
}

export function MirrorPanel() {
  const data = useQuery(keys.identity.mirror(), () => IdentityAPI.getMirror())

  return (
    <section className="space-y-3" aria-labelledby="your-style-heading">
      <Card padding="md">
        <CardContent className="space-y-4 !text-text">
          <div>
            <h2 id="your-style-heading" className="text-card-title text-text">
              {YOUR_STYLE_TITLE}
            </h2>
            <p className="text-sm text-text-secondary">{YOUR_STYLE_INTRO}</p>
          </div>
          <MirrorContent data={data} />
        </CardContent>
      </Card>
    </section>
  )
}
