import { useEffect, useState } from 'react'
import { LrWritebackAPI, type LrWritebackPreview, type LrWritebackScope } from '../../services/api'
import type { CatalogKind } from '../../types/config'
import { forCatalogKind } from '../../utils/catalogKindCopy'
import { ConfirmModalFrame } from '../ui/ConfirmUndoAction'
import {
  WRITE_PREVIEW_CANCEL,
  WRITE_PREVIEW_CLOSE_LR,
  WRITE_PREVIEW_CONFIRM,
  WRITE_PREVIEW_LOADING,
  WRITE_PREVIEW_LOADING_FILES,
  WRITE_PREVIEW_NOTHING,
  WRITE_PREVIEW_NOT_FOUND,
  WRITE_PREVIEW_OF,
  WRITE_PREVIEW_PROTECTED,
  WRITE_PREVIEW_PROTECTED_KIND,
  WRITE_PREVIEW_READ_FAILED_FILES,
  WRITE_PREVIEW_READ_FAILED_LR,
  WRITE_PREVIEW_REJECT,
  WRITE_PREVIEW_REJECT_REMOVED,
  WRITE_PREVIEW_REJECT_REMOVED_SAMPLE,
  WRITE_PREVIEW_REJECT_SAMPLE,
  WRITE_PREVIEW_REJECT_SET_ASIDE_BY_YOU,
  WRITE_PREVIEW_STARS,
  WRITE_PREVIEW_STARS_REMOVED,
  WRITE_PREVIEW_STARS_REMOVED_SAMPLE,
  WRITE_PREVIEW_STARS_SAMPLE,
  WRITE_PREVIEW_TITLE_FILES,
  WRITE_PREVIEW_TITLE_LR,
  WRITE_PREVIEW_UNDO_NOTE,
} from '../../constants/strings'

type PreviewPhoto = LrWritebackPreview['sample'][number]

function sampleChange(p: PreviewPhoto): string {
  return [
    p.reject ? WRITE_PREVIEW_REJECT_SAMPLE : null,
    p.reject_removed ? WRITE_PREVIEW_REJECT_REMOVED_SAMPLE : null,
    p.stars !== null ? WRITE_PREVIEW_STARS_SAMPLE(p.stars) : null,
    p.stars_removed ? WRITE_PREVIEW_STARS_REMOVED_SAMPLE : null,
  ]
    .filter(Boolean)
    .join(', ')
}

/**
 * The preview every write goes through: what would change, which photos are
 * protected by the photographer's own marks, and nothing written until confirmed.
 */
export function WritePreviewDialog({
  scope,
  catalogKind,
  onCancel,
  onWritten,
}: {
  scope: LrWritebackScope
  catalogKind: CatalogKind
  onCancel: () => void
  onWritten: (jobId: string) => void
}) {
  const [preview, setPreview] = useState<LrWritebackPreview | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [writeError, setWriteError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const scopeKey = JSON.stringify(scope)

  useEffect(() => {
    let live = true
    LrWritebackAPI.preview(JSON.parse(scopeKey) as LrWritebackScope)
      .then((p) => live && setPreview(p))
      .catch((e: unknown) => live && setLoadError(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [scopeKey])

  const kind = preview?.catalog_kind ?? catalogKind
  const isFolder = kind === 'folder'
  const readError = loadError ?? preview?.live_read_error ?? null
  const changed = preview?.changed ?? 0

  const confirm = async () => {
    setBusy(true)
    setWriteError(null)
    try {
      const { job_id } = await LrWritebackAPI.write(scope)
      onWritten(job_id)
    } catch (e) {
      setWriteError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <ConfirmModalFrame
      title={forCatalogKind(kind, WRITE_PREVIEW_TITLE_LR, WRITE_PREVIEW_TITLE_FILES)}
      confirmLabel={WRITE_PREVIEW_CONFIRM(changed)}
      cancelLabel={WRITE_PREVIEW_CANCEL}
      confirmVariant="primary"
      confirmDisabled={!preview || Boolean(readError) || changed === 0}
      busy={busy}
      onConfirm={() => void confirm()}
      onCancel={onCancel}
    >
      {readError ? (
        <p role="alert" className="text-sm text-error">
          {forCatalogKind(kind, WRITE_PREVIEW_READ_FAILED_LR, WRITE_PREVIEW_READ_FAILED_FILES)} {readError}
        </p>
      ) : !preview ? (
        <p className="text-sm text-text-secondary">
          {forCatalogKind(kind, WRITE_PREVIEW_LOADING, WRITE_PREVIEW_LOADING_FILES)}
        </p>
      ) : (
        <div className="space-y-3 text-sm text-text-secondary">
          {changed === 0 ? (
            <p>{WRITE_PREVIEW_NOTHING}</p>
          ) : (
            <>
              <p>{WRITE_PREVIEW_OF(changed, preview.photos)}</p>
              <ul className="list-disc space-y-1 pl-5 text-text">
                {preview.stars > 0 && <li>{WRITE_PREVIEW_STARS(preview.stars)}</li>}
                {preview.reject > 0 && (
                  <li>
                    {WRITE_PREVIEW_REJECT(preview.reject)}
                    {preview.reject_set_aside_by_you > 0 && (
                      <p className="text-text-secondary">
                        {WRITE_PREVIEW_REJECT_SET_ASIDE_BY_YOU(preview.reject_set_aside_by_you)}
                      </p>
                    )}
                  </li>
                )}
                {preview.stars_removed > 0 && <li>{WRITE_PREVIEW_STARS_REMOVED(preview.stars_removed)}</li>}
                {preview.reject_removed > 0 && <li>{WRITE_PREVIEW_REJECT_REMOVED(preview.reject_removed)}</li>}
              </ul>
              <ul aria-label="Some of the photos" className="space-y-0.5 text-xs">
                {preview.sample.map((p) => (
                  <li key={p.image_key}>
                    <span className="text-text">{p.filename ?? p.image_key}</span> · {sampleChange(p)}
                  </li>
                ))}
              </ul>
            </>
          )}
          {preview.protected_count > 0 && (
            <div>
              <p>{WRITE_PREVIEW_PROTECTED(preview.protected_count)}</p>
              <ul aria-label="Protected photos" className="mt-1 max-h-32 space-y-0.5 overflow-y-auto text-xs">
                {preview.protected.map((p) => (
                  <li key={`${p.image_key}-${p.kind}`}>
                    <span className="text-text">{p.filename ?? p.image_key}</span> · {WRITE_PREVIEW_PROTECTED_KIND(p.kind)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {preview.not_found > 0 && <p>{WRITE_PREVIEW_NOT_FOUND(preview.not_found)}</p>}
          {changed > 0 && <p className="text-xs text-text-tertiary">{WRITE_PREVIEW_UNDO_NOTE}</p>}
          {!isFolder && <p className="text-xs text-text-tertiary">{WRITE_PREVIEW_CLOSE_LR}</p>}
        </div>
      )}
      {writeError ? (
        <p role="alert" className="text-sm text-error">
          {writeError}
        </p>
      ) : null}
    </ConfirmModalFrame>
  )
}
