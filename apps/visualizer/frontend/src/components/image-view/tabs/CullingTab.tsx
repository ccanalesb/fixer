import { Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CullAPI,
  FrameSubstanceAPI,
  LrWritebackAPI,
  type CullReviewDetail,
  type FrameSubstanceResponse,
  type QualityBucket,
} from '../../../services/api'
import { ErrorBoundary, useQuery } from '../../../data'
import { keys } from '../../../data/keys'
import { Button } from '../../ui/Button'
import { levelHighlightClass } from '../../cull/cullHighlight'
import { cullQualityPickLabel } from '../../cull/CullQualityBadges'
import { criterionName, decisionLabel, decisionReason } from '../../photos/decision'
import {
  CULL_RESULT_CHECKED_AT,
  CULL_RESULT_LABEL,
  CULL_RESULT_NO_PICK,
  CULL_RESULT_RATING,
  CULL_RESULT_WHY,
  CULL_SCORE_FORECAST,
  CULLING_PROFILES_ROUTE,
  criterionVersionRoute,
  DECISION_CRITERION_HISTORY,
  DECISION_CLOSE_CRITERION,
  DECISION_CRITERION_TEXT_UNKNOWN,
  DECISION_DECIDED_BY,
  DECISION_DESCRIPTION_QUEUED,
  DECISION_DESCRIPTION_WAITS,
  DECISION_EARLIER_VERSION,
  DECISION_EDIT_CRITERIA,
  DECISION_KEEP,
  DECISION_KEPT_BY_YOU_NOTE,
  DECISION_OPEN_CRITERION,
  DECISION_OVERRULED,
  DECISION_OVERRULE_HINT,
  DECISION_REASON_PROFILE_LOW_ON,
  DECISION_SET_ASIDE_ACTION,
  DECISION_SET_ASIDE_BY_YOU_NOTE,
  DECISION_WHY,
  FRAME_SUBSTANCE_ADVISORY_LABEL,
  FRAME_SUBSTANCE_LABEL,
  FRAME_SUBSTANCE_OVERRIDE_RESCORE_WARN,
  FRAME_SUBSTANCE_OVERRIDE_RESTORE,
  FRAME_SUBSTANCE_RESTORED,
  FRAME_SUBSTANCE_STALE,
  IMAGE_DETAILS_PROFILE_READINGS,
  KEEP_REMOVE_REJECT,
  KEEP_REMOVE_REJECT_LABEL,
  KEEP_REMOVE_REJECT_LABEL_FILES,
  LABEL_KEYWORDS,
  SCORE_FORECAST_DOES_NOT_APPLY,
  SCORE_FORECAST_QUESTIONS_ROUTE,
} from '../../../constants/strings'
import { ActionArea, ActionRow, BlockHeading, Fact, FactsBlock, StatusBlock } from '../detail-blocks'
import { WritePreviewDialog } from '../../lightroom/WritePreviewDialog'
import { fetchWritebackReadout } from './writebackReadout'
import { frameHeldBack, frameSaysNothing, frameSubstanceQuery, frameVerdictSummary } from './frameSubstance'

function ProfileReadings({ profile }: { profile: CullReviewDetail['profile'] }) {
  if (profile.level_sets.every((s) => s.dimensions.every((d) => d.levels.length === 0))) return null
  return (
    <section>
      <BlockHeading>{IMAGE_DETAILS_PROFILE_READINGS}</BlockHeading>
      {profile.name ? <p className="mb-1 text-sm font-medium text-text">{profile.name}</p> : null}
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className="p-1 text-left" />
            {profile.level_sets.map((s) => (
              <th key={s.id} className="p-1 text-right font-medium text-text-tertiary">
                {s.id} levels
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {profile.level_sets[0]?.dimensions.map((dim) => (
            <tr key={dim.slug}>
              <td className="p-1">{dim.name}</td>
              {profile.level_sets.map((set) => {
                const lv = set.dimensions.find((x) => x.slug === dim.slug)?.levels[0]
                return (
                  <td key={set.id} className={`p-1 text-right ${levelHighlightClass(lv)}`}>
                    {lv?.level ?? '—'}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function ScoreForecast({ forecast, boldTop }: { forecast: CullReviewDetail['score_forecast']; boldTop: boolean }) {
  if (forecast.length === 0) return null
  const top = Math.max(...forecast.map((f) => f.p8 ?? -1))
  return (
    <section>
      <BlockHeading>{CULL_SCORE_FORECAST}</BlockHeading>
      <div className="space-y-1 text-sm">
        {forecast.map((f) =>
          f.p8 === null ? (
            <div key={f.name} className="flex justify-between gap-4 text-text-tertiary">
              <span>{f.name}</span>
              <span>{SCORE_FORECAST_DOES_NOT_APPLY}</span>
            </div>
          ) : (
            <div
              key={f.name}
              className={`flex justify-between gap-4 ${boldTop && f.p8 === top ? 'font-semibold' : ''}`}
            >
              <span>{f.name}</span>
              <span>{(f.p8 * 100).toFixed(1)}%</span>
            </div>
          ),
        )}
      </div>
    </section>
  )
}

/** The reason in words; a culling profile names the aspects that scored low. */
function reasonFor(detail: CullReviewDetail): string {
  if (detail.decided_by === 'culling_profile') {
    const low = new Set<string>()
    for (const set of detail.profile.level_sets) {
      for (const dim of set.dimensions) if (dim.levels.some((lv) => lv.fails)) low.add(dim.name)
    }
    if (low.size > 0) return DECISION_REASON_PROFILE_LOW_ON(detail.decided_by_profile ?? null, [...low])
  }
  return decisionReason(detail)
}

function Criterion({ criterion }: { criterion: NonNullable<CullReviewDetail['criterion']> }) {
  const [open, setOpen] = useState(false)
  const name = criterionName(criterion)
  const editRoute = criterion.kind === 'score_forecast' ? SCORE_FORECAST_QUESTIONS_ROUTE : CULLING_PROFILES_ROUTE
  return (
    <div className="mt-2 space-y-2">
      <p className="text-sm text-text-secondary">
        {DECISION_DECIDED_BY(name)}{' '}
        <button
          type="button"
          className="font-medium text-accent hover:underline"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? DECISION_CLOSE_CRITERION(name) : DECISION_OPEN_CRITERION(name)}
        </button>
      </p>
      {open ? (
        <section aria-label={name} className="space-y-2 rounded-base border border-border bg-surface p-3 text-sm">
          <p className="font-medium text-text">{name}</p>
          {!criterion.is_current ? <p className="text-xs text-warning">{DECISION_EARLIER_VERSION}</p> : null}
          {criterion.questions.length === 0 ? (
            <p className="text-text-tertiary">{DECISION_CRITERION_TEXT_UNKNOWN}</p>
          ) : (
            <dl className="space-y-2">
              {criterion.questions.map((q) => (
                <div key={q.name}>
                  <dt className="font-medium text-text">{q.name}</dt>
                  <dd className="text-text-secondary">{q.text}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="flex flex-wrap gap-3">
            <Link to={editRoute} className="inline-block text-xs font-medium text-accent hover:underline">
              {DECISION_EDIT_CRITERIA}
            </Link>
            <Link
              to={criterionVersionRoute(criterion.kind === 'score_forecast' ? 'forecast' : 'culling_profile', criterion.subject, criterion.version)}
              className="inline-block text-xs font-medium text-accent hover:underline"
            >
              {DECISION_CRITERION_HISTORY(criterion.version)}
            </Link>
          </div>
        </section>
      ) : null}
    </div>
  )
}

function Decision({ detail }: { detail: CullReviewDetail }) {
  const tone = detail.decision === 'kept' ? 'success' : detail.decision === 'set_aside' ? 'warning' : 'neutral'
  return (
    <StatusBlock tone={tone} title={decisionLabel(detail)}>
      <p>
        <span className="sr-only">{DECISION_WHY}: </span>
        {reasonFor(detail)}
      </p>
      {detail.criterion ? <Criterion criterion={detail.criterion} /> : null}
    </StatusBlock>
  )
}

const QUALITY_TONE: Record<QualityBucket, 'success' | 'warning' | 'error' | 'neutral'> = {
  selected: 'success',
  highlights: 'warning',
  maybe: 'warning',
  duplicates: 'warning',
  blurred: 'error',
  closed_eyes: 'error',
  unrated: 'neutral',
}

/**
 * The Cull quality pass's record for this photo: the pick it made (or none) and the reasons it
 * wrote for that pick, with the stars, colour label and keywords the pick maps to.
 */
function CullResult({ quality }: { quality: NonNullable<CullReviewDetail['quality']> }) {
  const pick = cullQualityPickLabel(quality)
  const tone = quality.bucket !== null ? QUALITY_TONE[quality.bucket] : 'neutral'
  return (
    <>
      <StatusBlock tone={tone} title={pick ?? CULL_RESULT_NO_PICK}>
        {quality.reasons.length > 0 ? (
          <div>
            <p className="text-xs font-medium text-text-tertiary">{CULL_RESULT_WHY}</p>
            <ul className="list-disc space-y-0.5 pl-4 text-xs text-text-secondary">
              {quality.reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="text-xs text-text-tertiary">
          {CULL_RESULT_CHECKED_AT(new Date(quality.computed_at).toLocaleString())}
        </p>
      </StatusBlock>
      <FactsBlock>
        <Fact label={CULL_RESULT_RATING} value={quality.rating > 0 ? `${quality.rating}★` : null} />
        <Fact label={CULL_RESULT_LABEL} value={quality.label} />
        <Fact label={LABEL_KEYWORDS} value={quality.keywords.length > 0 ? quality.keywords.join(', ') : null} />
      </FactsBlock>
    </>
  )
}

/**
 * Kept by you on a photo that still has the reject Fixer wrote: offer to remove it,
 * through the same preview as every write.
 */
function RemoveFixerReject({ imageKey }: { imageKey: string }) {
  const settings = useQuery(keys.lrWriteback.settings(), () => LrWritebackAPI.getSettings())
  const readout = useQuery(keys.lrWriteback.readout(imageKey), () => fetchWritebackReadout(imageKey))
  const [open, setOpen] = useState(false)
  const [queued, setQueued] = useState(false)
  const flag = readout.detail?.flag
  if (!settings.write_reject || !flag?.app_wrote_reject || flag.live_pick !== -1) return null
  const isFolder = settings.catalog_kind === 'folder'
  return (
    <div className="mt-2">
      <ActionRow label={isFolder ? KEEP_REMOVE_REJECT_LABEL_FILES : KEEP_REMOVE_REJECT_LABEL}>
        <Button type="button" size="sm" variant="secondary" disabled={queued} onClick={() => setOpen(true)}>
          {KEEP_REMOVE_REJECT}
        </Button>
      </ActionRow>
      {open ? (
        <WritePreviewDialog
          scope={{ image_keys: [imageKey], kinds: ['reject'] }}
          catalogKind={settings.catalog_kind}
          onCancel={() => setOpen(false)}
          onWritten={() => {
            setOpen(false)
            setQueued(true)
          }}
        />
      ) : null}
    </div>
  )
}

/** Keep and Set aside, in any AI state. */
function DecisionActions({ imageKey, detail }: { imageKey: string; detail: CullReviewDetail }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [queued, setQueued] = useState<boolean | null>(null)
  const byYou = detail.decided_by === 'you'
  const keptByYou = byYou && detail.decision === 'kept'
  const setAsideByYou = byYou && detail.decision === 'set_aside'

  const run = async (to: 'keep' | 'set_aside') => {
    setBusy(true)
    setError(null)
    try {
      if (to === 'keep') {
        const r = await CullAPI.keepPhotos([imageKey])
        setQueued(r.job_id !== null && r.waiting_for_ai_helper === 0)
      } else {
        await CullAPI.setAsidePhotos([imageKey])
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <ActionRow label={byYou ? DECISION_OVERRULED : DECISION_OVERRULE_HINT}>
        <Button
          type="button"
          size="sm"
          variant={detail.decision === 'kept' ? 'secondary' : 'primary'}
          disabled={busy || keptByYou}
          onClick={() => void run('keep')}
        >
          {DECISION_KEEP}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy || setAsideByYou}
          onClick={() => void run('set_aside')}
        >
          {DECISION_SET_ASIDE_ACTION}
        </Button>
      </ActionRow>
      {keptByYou ? (
        <p className="mt-2 text-sm text-text-secondary">
          {DECISION_KEPT_BY_YOU_NOTE}
          {detail.needs_send_work ? <> {queued ? DECISION_DESCRIPTION_QUEUED : DECISION_DESCRIPTION_WAITS}</> : null}
        </p>
      ) : null}
      {keptByYou ? (
        <ErrorBoundary fallback={() => null}>
          <Suspense fallback={null}>
            <RemoveFixerReject imageKey={imageKey} />
          </Suspense>
        </ErrorBoundary>
      ) : null}
      {setAsideByYou ? <p className="mt-2 text-sm text-text-secondary">{DECISION_SET_ASIDE_BY_YOU_NOTE}</p> : null}
      {error ? (
        <p className="mt-2 text-sm text-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

function FrameStatus({ frame }: { frame: FrameSubstanceResponse }) {
  return (
    <StatusBlock tone={frameHeldBack(frame) ? 'warning' : 'neutral'} title={FRAME_SUBSTANCE_LABEL}>
      <p>{frameVerdictSummary(frame)}</p>
      {frame.is_stale ? <p className="text-warning">{FRAME_SUBSTANCE_STALE}</p> : null}
      {frame.instrument?.kind === 'excusal_channel' ? (
        <p className="text-xs text-text-tertiary">{FRAME_SUBSTANCE_ADVISORY_LABEL}</p>
      ) : null}
      {frame.instrument?.kind === 'pixel_detector' && frame.instrument.verdict ? (
        <p className="text-xs text-text-tertiary">
          Pixel detector · Tier {frame.instrument.tier} · {frame.instrument.verdict}
        </p>
      ) : null}
      {frame.has_override ? <p className="text-xs text-text-tertiary">{FRAME_SUBSTANCE_RESTORED}</p> : null}
    </StatusBlock>
  )
}

function CullingTabContent({ imageKey, detail }: { imageKey: string; detail: CullReviewDetail | null }) {
  const frame = useQuery(...frameSubstanceQuery(imageKey))
  const [frameBusy, setFrameBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggleFrameOverride = async () => {
    setError(null)
    setFrameBusy(true)
    try {
      if (frame.has_override) await FrameSubstanceAPI.deleteOverride(imageKey)
      else await FrameSubstanceAPI.createOverride(imageKey)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update override')
    } finally {
      setFrameBusy(false)
    }
  }

  const showFrame = !frameSaysNothing(frame)
  const showRestore = frame.flagged || frame.has_override

  return (
    <>
      {detail ? <Decision detail={detail} /> : null}
      {detail?.quality ? <CullResult quality={detail.quality} /> : null}
      {showFrame ? <FrameStatus frame={frame} /> : null}
      {detail ? <ProfileReadings profile={detail.profile} /> : null}
      {detail ? <ScoreForecast forecast={detail.score_forecast} boldTop={detail.verdict === 'passed'} /> : null}

      <ActionArea>
        {detail ? <DecisionActions key={imageKey} imageKey={imageKey} detail={detail} /> : null}
        {showFrame && showRestore ? (
          <ActionRow
            label={FRAME_SUBSTANCE_LABEL}
            hint={!frame.has_override && frame.restore_tier === 'A' ? FRAME_SUBSTANCE_OVERRIDE_RESCORE_WARN : null}
          >
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={frameBusy}
              onClick={() => void toggleFrameOverride()}
            >
              {frameBusy ? '…' : frame.has_override ? 'Undo restore' : FRAME_SUBSTANCE_OVERRIDE_RESTORE}
            </Button>
          </ActionRow>
        ) : null}
        {error ? (
          <p className="text-sm text-error" role="alert">
            {error}
          </p>
        ) : null}
      </ActionArea>
    </>
  )
}

function CullingTabWithVerdict(props: { imageKey: string }) {
  const detail = useQuery(keys.cull.detail(props.imageKey), () => CullAPI.photoDetail(props.imageKey))
  return <CullingTabContent {...props} detail={detail} />
}

/** The photo's decision with Keep and Set aside (from Photos), and the frame substance reading. */
export function CullingTab({ imageKey, showVerdict }: { imageKey: string; showVerdict: boolean }) {
  return showVerdict ? (
    <CullingTabWithVerdict imageKey={imageKey} />
  ) : (
    <CullingTabContent imageKey={imageKey} detail={null} />
  )
}
