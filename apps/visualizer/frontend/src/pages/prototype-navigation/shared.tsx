// PROTOTYPE — throwaway. Small pieces every navigation model reuses. Layout is
// deliberately NOT shared: each variant owns its own shell.
import { useEffect, useState, type Dispatch, type ReactNode } from 'react'
import { AsyncThumbnail } from '../../components/ui/AsyncThumbnail'
import { Badge } from '../../components/ui/badges/Badge'
import { Button } from '../../components/ui/Button'
import {
  DECISION_LABEL,
  type Action,
  type Decision,
  type Draft,
  type Helper,
  type ProtoPhoto,
  type ProtoState,
} from './state'

export function Proposed({ children = 'Proposed' }: { children?: ReactNode }) {
  return (
    <span
      title="Does not exist in Fixer today"
      className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide border border-dashed border-accent text-accent"
    >
      {children}
    </span>
  )
}

const DECISION_VARIANT: Record<Decision, 'success' | 'default' | 'warning' | 'accent'> = {
  kept: 'success',
  'set-aside': 'default',
  unchecked: 'warning',
  'kept-by-you': 'accent',
}

export function DecisionBadge({ decision }: { decision: Decision }) {
  return <Badge variant={DECISION_VARIANT[decision]}>{DECISION_LABEL[decision]}</Badge>
}

export function PhotoTile({
  photo,
  decision,
  onOpen,
  highlight,
  compact,
}: {
  photo: ProtoPhoto
  decision?: Decision
  onOpen: () => void
  highlight?: boolean
  compact?: boolean
}) {
  return (
    <button
      onClick={onOpen}
      className={`group text-left rounded-base overflow-hidden border bg-bg transition-all ${
        highlight ? 'border-accent ring-2 ring-accent' : 'border-border hover:border-border-strong'
      }`}
    >
      <div className="relative aspect-[3/2]">
        {photo.thumb ? (
          <AsyncThumbnail src={photo.thumb} alt={photo.filename} className="w-full h-full" />
        ) : (
          <div className="w-full h-full bg-surface" />
        )}
        {photo.burst > 1 && (
          <span className="absolute top-1.5 left-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-black/60 text-white">
            {photo.burst} in burst
          </span>
        )}
        {decision && !compact && (
          <span className="absolute bottom-1.5 left-1.5">
            <DecisionBadge decision={decision} />
          </span>
        )}
      </div>
      {!compact && (
        <div className="px-2 py-1.5 flex items-center justify-between text-xs">
          <span className="text-text-secondary truncate">{photo.filename}</span>
          {photo.score !== null && <span className="font-semibold text-text">{photo.score}</span>}
        </div>
      )}
    </button>
  )
}

type SheetTab = 'decision' | 'ai' | 'lightroom' | 'file' | 'stack'

/** Photo detail. `onWhy` is the variant's way to reach the criterion behind a decision. */
export function PhotoSheet({
  state,
  photo,
  dispatch,
  onClose,
  onWhy,
  onPrev,
  onNext,
  asPanel,
}: {
  state: ProtoState
  photo: ProtoPhoto
  dispatch: Dispatch<Action>
  onClose: () => void
  onWhy: (target: 'profile' | 'forecast') => void
  onPrev?: () => void
  onNext?: () => void
  asPanel?: boolean
}) {
  const [tab, setTab] = useState<SheetTab>('decision')
  const decision = state.decisions[photo.key] ?? 'unchecked'
  const reason = state.reasons[photo.key]
  const whyTarget = reason?.startsWith('Culling profile') ? 'profile' : 'forecast'

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const body = (
    <div className="flex flex-col h-full">
      <div className="relative bg-black flex-shrink-0">
        {photo.thumb ? (
          <img src={photo.thumb.replace('/thumbnail', '/full')} alt={photo.filename} className="w-full max-h-[48vh] object-contain" />
        ) : (
          <div className="w-full aspect-[3/2] bg-surface" />
        )}
        <div className="absolute top-2 right-2 flex gap-1">
          {onPrev && <Button size="sm" onClick={onPrev}>‹ Prev</Button>}
          {onNext && <Button size="sm" onClick={onNext}>Next ›</Button>}
          <Button size="sm" onClick={onClose}>Close</Button>
        </div>
      </div>
      <div className="p-4 border-b border-border flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-text">{photo.filename}</div>
          <div className="text-xs text-text-tertiary">{photo.folder} · {photo.date}</div>
        </div>
        <div className="flex items-center gap-2">
          <DecisionBadge decision={decision} />
          {decision !== 'kept' && decision !== 'kept-by-you' && (
            <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'keep', key: photo.key })}>
              Keep
            </Button>
          )}
        </div>
      </div>
      <div className="flex gap-1 px-4 pt-3 text-sm">
        {(['decision', 'ai', 'lightroom', 'file', 'stack'] as SheetTab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-2.5 py-1 rounded-base ${tab === t ? 'bg-surface text-text font-semibold' : 'text-text-secondary hover:bg-surface'}`}
          >
            {{ decision: 'Why', ai: 'Description', lightroom: state.archive?.kind === 'folder' ? 'File marks' : 'Lightroom', file: 'File', stack: 'Burst' }[t]}
          </button>
        ))}
      </div>
      <div className="p-4 text-sm text-text-secondary space-y-3 overflow-auto">
        {tab === 'decision' && (
          <>
            {reason ? (
              <p className="text-text">{reason}</p>
            ) : (
              <p>Fixer has not checked this photo yet.</p>
            )}
            {decision === 'set-aside' && (
              <button onClick={() => onWhy(whyTarget)} className="text-accent font-medium hover:underline">
                Open {whyTarget === 'profile' ? `culling profile "${state.profileName}" v${state.profileVersion}` : `Forecast (${state.forecastLevel}+)`} →
              </button>
            )}
            {decision === 'kept-by-you' && (
              <p>
                Protected: Fixer will not mark it as rejected. Description and score follow when a helper is ready.{' '}
                <Proposed />
              </p>
            )}
            <p className="text-xs text-text-tertiary">Keep works in any AI state. <Proposed /></p>
          </>
        )}
        {tab === 'ai' && <p>{photo.score !== null ? `Best perspective: ${photo.bestLens} · ${photo.score}/10.` : 'Not described yet.'}</p>}
        {tab === 'lightroom' && (
          <p>
            Fixer has written nothing to this photo.{' '}
            {state.writeback === 'ask' ? 'You will be asked before the first write.' : 'Writing is allowed; each change can be undone here.'}
          </p>
        )}
        {tab === 'file' && <p>{photo.filename} · {photo.date}</p>}
        {tab === 'stack' && <p>{photo.burst > 1 ? `${photo.burst} frames in this burst.` : 'Not part of a burst.'}</p>}
      </div>
    </div>
  )

  if (asPanel) return body
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <div className="w-full max-w-xl h-full bg-bg shadow-deep overflow-auto" onClick={(e) => e.stopPropagation()}>
        {body}
      </div>
    </div>
  )
}

/** The three kinds of criteria, editable. The container belongs to the variant. */
export function CriteriaFields({
  state,
  dispatch,
  focus,
  dense,
}: {
  state: ProtoState
  dispatch: Dispatch<Action>
  focus?: 'profile' | 'forecast' | null
  dense?: boolean
}) {
  const ring = (k: 'profile' | 'forecast') => (focus === k ? 'ring-2 ring-accent' : '')
  const forecastValue = state.draft?.kind === 'forecast' ? Number(state.draft.after) : state.forecastLevel
  const setForecast = (v: number) => {
    const draft: Draft = {
      kind: 'forecast',
      label: 'Forecast level',
      before: String(state.forecastLevel),
      after: String(v),
      affected: Math.max(0, (state.forecastLevel - v) * 2140),
    }
    if (v === state.forecastLevel) dispatch({ type: 'discardDraft' })
    else dispatch({ type: 'editDraft', draft })
  }
  return (
    <div className={dense ? 'space-y-3' : 'space-y-4'}>
      <section className={`rounded-base border border-border p-3 ${ring('profile')}`}>
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-text">Culling profile</h4>
          <span className="text-xs text-text-tertiary">{state.profileName} · v{state.profileVersion}</span>
        </div>
        <p className="text-xs text-text-tertiary mt-0.5">Sets aside frames before anything is described.</p>
        <ul className="mt-2 text-sm text-text-secondary list-disc pl-5 space-y-0.5">
          <li>{state.profileQuestion}</li>
          <li>Is the frame more than empty space?</li>
          <li>Is the exposure recoverable?</li>
        </ul>
      </section>
      <section className={`rounded-base border border-border p-3 ${ring('forecast')}`}>
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-text">Forecast</h4>
          <span className="text-xs text-text-tertiary">pre-check from your perspectives</span>
        </div>
        <p className="text-xs text-text-tertiary mt-0.5">
          Keeps photos likely to reach <b className="text-text">{forecastValue}+</b> on at least one perspective.
        </p>
        <input
          type="range"
          min={5}
          max={9}
          value={forecastValue}
          onChange={(e) => setForecast(Number(e.target.value))}
          className="w-full mt-2 accent-[var(--color-accent)]"
        />
        <div className="flex justify-between text-[10px] text-text-tertiary"><span>5 · keeps more</span><span>9 · keeps fewer</span></div>
      </section>
      <section className="rounded-base border border-border p-3">
        <h4 className="text-sm font-semibold text-text">Perspectives</h4>
        <p className="text-xs text-text-tertiary mt-0.5">The lenses each kept photo is described and scored through.</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {state.lenses.map((l) => (
            <Badge key={l.name} variant={l.active ? 'accent' : 'default'}>{l.name}</Badge>
          ))}
        </div>
      </section>
      <p className="text-xs text-text-tertiary">Questions, levels and rules: advanced detail.</p>
    </div>
  )
}

/** Save vs save-and-apply, with the count of photos that change. */
export function DraftBar({ state, dispatch }: { state: ProtoState; dispatch: Dispatch<Action> }) {
  if (!state.draft) return null
  const d = state.draft
  return (
    <div className="rounded-base border border-accent bg-accent-light p-3 text-sm space-y-2">
      <div className="text-text">
        <b>Unsaved:</b> {d.label} {d.before} → {d.after}.{' '}
        <b>{d.affected.toLocaleString()}</b> set-aside photos would be kept. <Proposed />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'saveDraft', apply: true })}>
          Save and apply to archive
        </Button>
        <Button size="sm" onClick={() => dispatch({ type: 'saveDraft', apply: false })}>Save only</Button>
        <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'discardDraft' })}>Discard</Button>
      </div>
    </div>
  )
}

export function HelperRow({ helper, onFix }: { helper: Helper; onFix?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div>
        <div className="text-sm text-text">{helper.task}</div>
        <div className="text-xs text-text-tertiary">{helper.who}</div>
      </div>
      {helper.ready ? (
        <Badge variant="success">Ready</Badge>
      ) : (
        <div className="flex items-center gap-2">
          <Badge variant="warning">Not set up</Badge>
          {onFix && <Button size="sm" variant="primary" onClick={onFix}>Set up</Button>}
        </div>
      )}
    </div>
  )
}

/** Shown before the first write: what will change in Lightroom or the files. */
export function WritebackPreview({
  state,
  count,
  onClose,
  dispatch,
}: {
  state: ProtoState
  count: number
  onClose: () => void
  dispatch: Dispatch<Action>
}) {
  const where = state.archive?.kind === 'folder' ? 'the photo files (XMP sidecars)' : 'Lightroom'
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="w-full max-w-md bg-bg rounded-card shadow-deep p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-base font-semibold text-text">Write to {where}?</h3>
        <p className="text-sm text-text-secondary">
          <b className="text-text">{count.toLocaleString()}</b> photos get a reject mark; kept photos get stars from their best perspective.
          Photos you rated or kept by hand are not touched. Every change can be undone per photo.
        </p>
        <label className="flex items-center gap-2 text-sm text-text-secondary">
          <input type="checkbox" defaultChecked /> Don't ask again (change it in Settings)
        </label>
        <div className="flex justify-end gap-2">
          <Button size="sm" onClick={onClose}>Not now</Button>
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              dispatch({ type: 'allowWriteback' })
              onClose()
            }}
          >
            Write {count.toLocaleString()} marks
          </Button>
        </div>
      </div>
    </div>
  )
}

/** First-use archive choice; the copy says what Fixer will do. */
export function ArchiveChoice({ dispatch }: { dispatch: Dispatch<Action> }) {
  return (
    <div className="max-w-xl space-y-4">
      <h2 className="text-subsection text-text">Where are your photos?</h2>
      <p className="text-text-secondary">
        Fixer goes through your archive with criteria you can read and edit. It sets aside frames not worth your
        time, describes and scores the rest through perspectives you choose, and brings back strong work you've
        overlooked. Nothing changes in Lightroom unless you allow it.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => dispatch({ type: 'chooseArchive', kind: 'folder' })}
          className="rounded-card border border-border p-4 text-left hover:border-accent"
        >
          <div className="font-semibold text-text">A folder of photos</div>
          <div className="text-xs text-text-tertiary mt-1">JPEG, RAW, HEIC… marks go to XMP sidecars</div>
        </button>
        <button
          onClick={() => dispatch({ type: 'chooseArchive', kind: 'Lightroom catalog' })}
          className="rounded-card border border-border p-4 text-left hover:border-accent"
        >
          <div className="font-semibold text-text">A Lightroom Classic catalog</div>
          <div className="text-xs text-text-tertiary mt-1">Picks the .lrcat file; reads it while Lightroom is closed</div>
        </button>
      </div>
    </div>
  )
}

export function Progress({ value }: { value: number }) {
  return (
    <div className="h-1.5 rounded-full bg-surface overflow-hidden">
      <div className="h-full bg-accent transition-all" style={{ width: `${value}%`, backgroundColor: 'var(--color-accent)' }} />
    </div>
  )
}
