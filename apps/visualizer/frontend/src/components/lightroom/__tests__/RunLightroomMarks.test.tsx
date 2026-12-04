import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteMatching } from '../../../data/cache'
import { useSocketStore } from '../../../stores/socketStore'
import { RunResultPage } from '../../../pages/RunResultPage'
import type { LrWritebackPreview, LrWritebackRunUndo, LrWritebackSettingsResponse } from '../../../services/api'
import { catalogRow, fakeSocket, makeRun } from '../../activity/__tests__/runFixtures'
import { lightroomWritten } from '../../../data'
import {
  RUN_LIGHTROOM_UNDONE_LR,
  UNDO_RUN,
  UNDO_RUN_CHANGED_SINCE,
  UNDO_RUN_CONFIRM,
  UNDO_RUN_LEAD,
  WRITE_PREVIEW_CONFIRM,
  WRITE_PREVIEW_PROTECTED,
  WRITE_PREVIEW_READ_FAILED_LR,
  WRITE_PREVIEW_REJECT,
  WRITE_PREVIEW_REJECT_SET_ASIDE_BY_YOU,
  WRITE_PREVIEW_STARS,
  WRITE_TO_LIGHTROOM,
} from '../../../constants/strings'

const api = vi.hoisted(() => ({
  get: vi.fn(),
  listCatalog: vi.fn(),
  getCatalog: vi.fn(),
  getSettings: vi.fn(),
  runWrites: vi.fn(),
  preview: vi.fn(),
  write: vi.fn(),
  runUndoPreview: vi.fn(),
  undoRun: vi.fn(),
}))

vi.mock('../../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/api')>()
  return {
    ...actual,
    RunsAPI: { ...actual.RunsAPI, get: api.get },
    ImagesAPI: { ...actual.ImagesAPI, listCatalog: api.listCatalog },
    ConfigAPI: { ...actual.ConfigAPI, getCatalog: api.getCatalog },
    LrWritebackAPI: {
      ...actual.LrWritebackAPI,
      getSettings: api.getSettings,
      runWrites: api.runWrites,
      preview: api.preview,
      write: api.write,
      runUndoPreview: api.runUndoPreview,
      undoRun: api.undoRun,
    },
  }
})

const settings = (overrides: Partial<LrWritebackSettingsResponse> = {}): LrWritebackSettingsResponse => ({
  write_stars: true,
  write_reject: true,
  stars_profile_slug: null,
  active_profile_slugs: ['default'],
  active_profiles: [{ slug: 'default', name: 'Default culling profile' }],
  catalog_kind: 'lightroom',
  catalog_path: '/cat.lrcat',
  catalog_write_available: true,
  catalog_write_unavailable_reason: null,
  counts: { stars: { pending: 0, written: 0, skipped: 0 }, reject: { pending: 0, written: 0, skipped: 0 } },
  ...overrides,
})

const preview = (overrides: Partial<LrWritebackPreview> = {}): LrWritebackPreview => ({
  catalog_kind: 'lightroom',
  kinds: ['stars', 'reject'],
  photos: 412,
  changed: 400,
  stars: 63,
  stars_removed: 0,
  reject: 337,
  reject_set_aside_by_you: 0,
  reject_removed: 0,
  not_found: 0,
  protected_count: 2,
  protected: [
    { image_key: 'p1', filename: 'DSC_0001.NEF', kind: 'reject' },
    { image_key: 'p2', filename: 'DSC_0002.NEF', kind: 'stars' },
  ],
  sample: [],
  live_read_error: null,
  ...overrides,
})

const noWrites = { run_id: 'run-1', wrote_photos: 0, current_photos: 0, last_written_at: null, writing: false }

function renderResult() {
  render(
    <MemoryRouter initialEntries={['/activity/run-1']}>
      <Routes>
        <Route path="/activity/:runId" element={<RunResultPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  deleteMatching(() => true)
  vi.clearAllMocks()
  useSocketStore.setState({ socket: fakeSocket() as never, connected: true, connect: () => {} })
  api.getCatalog.mockResolvedValue({ catalog_kind: 'lightroom' })
  api.listCatalog.mockResolvedValue({ total: 1, images: [catalogRow('k1')] })
  api.get.mockResolvedValue(
    makeRun({
      type: 'batch_redecide_cull_verdicts_from_stored_answers',
      status: 'finished',
      progress: 100,
      summary: null,
      photo_run: false,
    }),
  )
  api.getSettings.mockResolvedValue(settings())
  api.runWrites.mockResolvedValue(noWrites)
})

describe('Lightroom marks on a results page', () => {
  it('a finished re-decide with write-back allowed has written nothing and offers Write to Lightroom', async () => {
    renderResult()
    expect(await screen.findByText('Nothing written to Lightroom yet.')).toBeTruthy()
    expect(screen.getByRole('button', { name: WRITE_TO_LIGHTROOM })).toBeTruthy()
    expect(api.write).not.toHaveBeenCalled()
  })

  it('a describe run that set photos aside offers Write to Lightroom', async () => {
    api.get.mockResolvedValue(
      makeRun({
        type: 'batch_describe',
        decides: true,
        status: 'finished',
        progress: 100,
        summary: { photos: 36, checked: 36, kept: 11, set_aside: 25, to_do: 0, kept_to_do: 0 },
      }),
    )
    renderResult()
    expect(await screen.findByRole('button', { name: WRITE_TO_LIGHTROOM })).toBeTruthy()
  })

  it('a describe run that set nothing aside offers no write', async () => {
    api.get.mockResolvedValue(
      makeRun({
        type: 'batch_describe',
        decides: false,
        status: 'finished',
        progress: 100,
        summary: { photos: 36, checked: 36, kept: 0, set_aside: 0, to_do: 0, kept_to_do: 0 },
      }),
    )
    renderResult()
    expect(await screen.findByText(/Fixer worked on/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: WRITE_TO_LIGHTROOM })).toBeNull()
  })

  it('without the authorization, points to Settings and offers no write', async () => {
    api.getSettings.mockResolvedValue(settings({ write_stars: false, write_reject: false }))
    renderResult()
    expect(await screen.findByRole('link', { name: 'Settings → Lightroom marks' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: WRITE_TO_LIGHTROOM })).toBeNull()
  })

  it('the preview lists stars, rejects and protected photos, and writes only on confirm', async () => {
    api.preview.mockResolvedValue(preview())
    api.write.mockResolvedValue({ job_id: 'w1' })
    renderResult()
    fireEvent.click(await screen.findByRole('button', { name: WRITE_TO_LIGHTROOM }))

    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText(WRITE_PREVIEW_STARS(63))).toBeTruthy()
    expect(within(dialog).getByText(WRITE_PREVIEW_REJECT(337))).toBeTruthy()
    expect(within(dialog).getByText(WRITE_PREVIEW_PROTECTED(2))).toBeTruthy()
    expect(within(dialog).getByText('DSC_0001.NEF')).toBeTruthy()
    expect(api.preview).toHaveBeenCalledWith({ run_id: 'run-1' })
    expect(api.write).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: WRITE_PREVIEW_CONFIRM(400) }))
    await waitFor(() => expect(api.write).toHaveBeenCalledWith({ run_id: 'run-1' }))
  })

  it('the preview names the rejects that go on photos you set aside yourself', async () => {
    api.preview.mockResolvedValue(preview({ reject_set_aside_by_you: 3 }))
    renderResult()
    fireEvent.click(await screen.findByRole('button', { name: WRITE_TO_LIGHTROOM }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText(WRITE_PREVIEW_REJECT_SET_ASIDE_BY_YOU(3))).toBeTruthy()
  })

  it('says so when Lightroom cannot be read, and cannot write', async () => {
    api.preview.mockResolvedValue(preview({ live_read_error: 'Lightroom Classic is open.', changed: 0 }))
    renderResult()
    fireEvent.click(await screen.findByRole('button', { name: WRITE_TO_LIGHTROOM }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(WRITE_PREVIEW_READ_FAILED_LR)
    expect(alert.textContent).toContain('Lightroom Classic is open.')
    expect((screen.getByRole('button', { name: WRITE_PREVIEW_CONFIRM(0) }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('undo everything this run wrote previews the photos, then puts back their earlier marks', async () => {
    api.runWrites.mockResolvedValue({ ...noWrites, wrote_photos: 349, current_photos: 349, last_written_at: '2026-10-24T18:51:00' })
    const outcome: LrWritebackRunUndo = {
      photos: 349,
      restored: 337,
      stars: 40,
      reject: 297,
      changed_since: 12,
      failed: 0,
      sample: [],
      live_read_error: null,
    }
    api.runUndoPreview.mockResolvedValue(outcome)
    api.undoRun.mockImplementation(async () => {
      api.runWrites.mockResolvedValue({ ...noWrites, wrote_photos: 349, current_photos: 0, last_written_at: '2026-10-24T18:51:00' })
      lightroomWritten()
      return outcome
    })
    renderResult()
    fireEvent.click(await screen.findByRole('button', { name: UNDO_RUN }))

    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText(UNDO_RUN_LEAD(337))).toBeTruthy()
    expect(within(dialog).getByText(UNDO_RUN_CHANGED_SINCE(12))).toBeTruthy()
    expect(api.undoRun).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: UNDO_RUN_CONFIRM(337) }))
    await waitFor(() => expect(api.undoRun).toHaveBeenCalledWith('run-1'))
    expect(await screen.findByText(RUN_LIGHTROOM_UNDONE_LR)).toBeTruthy()
    expect(screen.queryByText(/still have what this run wrote/)).toBeNull()
  })
})
