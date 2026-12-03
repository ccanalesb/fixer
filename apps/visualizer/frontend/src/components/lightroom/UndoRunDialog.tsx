import { useEffect, useState } from 'react'
import { LrWritebackAPI, type LrWritebackRunUndo } from '../../services/api'
import type { CatalogKind } from '../../types/config'
import { forCatalogKind } from '../../utils/catalogKindCopy'
import { ConfirmModalFrame } from '../ui/ConfirmUndoAction'
import {
  UNDO_RUN_CHANGED_SINCE,
  UNDO_RUN_CONFIRM,
  UNDO_RUN_FAILED,
  UNDO_RUN_LEAD,
  UNDO_RUN_LOADING,
  UNDO_RUN_NOTHING,
  UNDO_RUN_REJECT,
  UNDO_RUN_STARS,
  UNDO_RUN_TITLE,
  WRITE_PREVIEW_CANCEL,
  WRITE_PREVIEW_CLOSE_LR,
  WRITE_PREVIEW_READ_FAILED_FILES,
  WRITE_PREVIEW_READ_FAILED_LR,
} from '../../constants/strings'

/** Preview, then undo, everything one run wrote; photos changed by hand since stay as they are. */
export function UndoRunDialog({
  runId,
  catalogKind,
  onCancel,
  onUndone,
}: {
  runId: string
  catalogKind: CatalogKind
  onCancel: () => void
  onUndone: (outcome: LrWritebackRunUndo) => void
}) {
  const [preview, setPreview] = useState<LrWritebackRunUndo | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [undoError, setUndoError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    LrWritebackAPI.runUndoPreview(runId)
      .then((p) => live && setPreview(p))
      .catch((e: unknown) => live && setLoadError(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [runId])

  const readError = loadError ?? preview?.live_read_error ?? null
  const restored = preview?.restored ?? 0

  const confirm = async () => {
    setBusy(true)
    setUndoError(null)
    try {
      onUndone(await LrWritebackAPI.undoRun(runId))
    } catch (e) {
      setUndoError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <ConfirmModalFrame
      title={UNDO_RUN_TITLE}
      confirmLabel={UNDO_RUN_CONFIRM(restored)}
      cancelLabel={WRITE_PREVIEW_CANCEL}
      confirmVariant="primary"
      confirmDisabled={!preview || Boolean(readError) || restored === 0}
      busy={busy}
      onConfirm={() => void confirm()}
      onCancel={onCancel}
    >
      {readError ? (
        <p role="alert" className="text-sm text-error">
          {forCatalogKind(catalogKind, WRITE_PREVIEW_READ_FAILED_LR, WRITE_PREVIEW_READ_FAILED_FILES)} {readError}
        </p>
      ) : !preview ? (
        <p className="text-sm text-text-secondary">{UNDO_RUN_LOADING}</p>
      ) : (
        <div className="space-y-3 text-sm text-text-secondary">
          {restored === 0 ? (
            <p>{UNDO_RUN_NOTHING}</p>
          ) : (
            <>
              <p>{UNDO_RUN_LEAD(preview.photos)}</p>
              <ul className="list-disc space-y-1 pl-5 text-text">
                {preview.stars > 0 && <li>{UNDO_RUN_STARS(preview.stars)}</li>}
                {preview.reject > 0 && <li>{UNDO_RUN_REJECT(preview.reject)}</li>}
              </ul>
              <ul aria-label="Some of the photos" className="space-y-0.5 text-xs">
                {preview.sample.map((p) => (
                  <li key={p.image_key} className="text-text">
                    {p.filename ?? p.image_key}
                  </li>
                ))}
              </ul>
            </>
          )}
          {preview.changed_since > 0 && <p>{UNDO_RUN_CHANGED_SINCE(preview.changed_since)}</p>}
          {preview.failed > 0 && <p className="text-warning">{UNDO_RUN_FAILED(preview.failed)}</p>}
          {catalogKind !== 'folder' && <p className="text-xs text-text-tertiary">{WRITE_PREVIEW_CLOSE_LR}</p>}
        </div>
      )}
      {undoError ? (
        <p role="alert" className="text-sm text-error">
          {undoError}
        </p>
      ) : null}
    </ConfirmModalFrame>
  )
}
