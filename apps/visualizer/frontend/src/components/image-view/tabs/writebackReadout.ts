import { LrWritebackAPI, type LrWritebackPhotoDetailResponse } from '../../../services/api'

export type WritebackReadout =
  | { detail: LrWritebackPhotoDetailResponse; error: null }
  | { detail: null; error: string }

/** A failed live read stays visible: it must not look like "Fixer wrote nothing". */
export async function fetchWritebackReadout(imageKey: string): Promise<WritebackReadout> {
  try {
    return { detail: await LrWritebackAPI.getPhoto(imageKey), error: null }
  } catch (e) {
    return { detail: null, error: e instanceof Error ? e.message : String(e) }
  }
}
