import { describe, it, expect, vi, beforeEach } from 'vitest'
import { deleteMatching } from '../../data/cache'
import { CullAPI, FrameSubstanceAPI } from '../api'

const fetchMock = vi.fn()
globalThis.fetch = fetchMock

const cullingChangedMock = vi.fn()
vi.mock('../../data/keys', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../data/keys')>()
  return {
    ...actual,
    cullingChanged: () => cullingChangedMock(),
  }
})

describe('CullAPI mutations', () => {
  beforeEach(() => {
    deleteMatching(() => true)
    vi.clearAllMocks()
    cullingChangedMock.mockClear()
  })

  it('keepPhotos calls cullingChanged after the server answers', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ kept: ['a.jpg'], job_id: null, waiting_for_ai_helper: 0 }),
    })
    await CullAPI.keepPhotos(['a.jpg'])
    expect(fetchMock.mock.calls[0]![0]).toContain('/cull/photos/keep')
    expect(cullingChangedMock).toHaveBeenCalledTimes(1)
  })

  it('keepPhotos does not call cullingChanged when the request fails', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, statusText: 'Error' })
    await expect(CullAPI.keepPhotos(['a.jpg'])).rejects.toThrow()
    expect(cullingChangedMock).not.toHaveBeenCalled()
  })

  it('setAsidePhotos calls cullingChanged after the server answers', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ set_aside: ['a.jpg'] }) })
    await CullAPI.setAsidePhotos(['a.jpg'])
    expect(fetchMock.mock.calls[0]![0]).toContain('/cull/photos/set-aside')
    expect(cullingChangedMock).toHaveBeenCalledTimes(1)
  })

  it('setAsidePhotos does not call cullingChanged when the request fails', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, statusText: 'Error' })
    await expect(CullAPI.setAsidePhotos(['a.jpg'])).rejects.toThrow()
    expect(cullingChangedMock).not.toHaveBeenCalled()
  })
})

describe('FrameSubstanceAPI mutations', () => {
  beforeEach(() => {
    deleteMatching(() => true)
    vi.clearAllMocks()
    cullingChangedMock.mockClear()
  })

  it('createOverride calls cullingChanged after the server answers', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ image_key: 'photo.jpg', has_override: true }),
    })
    await FrameSubstanceAPI.createOverride('photo.jpg')
    expect(cullingChangedMock).toHaveBeenCalledTimes(1)
  })

  it('createOverride does not call cullingChanged when the request fails', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, statusText: 'Error' })
    await expect(FrameSubstanceAPI.createOverride('photo.jpg')).rejects.toThrow()
    expect(cullingChangedMock).not.toHaveBeenCalled()
  })

  it('deleteOverride calls cullingChanged after the server answers', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ image_key: 'photo.jpg', has_override: false }),
    })
    await FrameSubstanceAPI.deleteOverride('photo.jpg')
    expect(cullingChangedMock).toHaveBeenCalledTimes(1)
  })

  it('deleteOverride does not call cullingChanged when the request fails', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, statusText: 'Error' })
    await expect(FrameSubstanceAPI.deleteOverride('photo.jpg')).rejects.toThrow()
    expect(cullingChangedMock).not.toHaveBeenCalled()
  })
})
