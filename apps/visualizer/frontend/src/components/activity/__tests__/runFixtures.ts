import { vi } from 'vitest'
import type { Run } from '../../../types/run'
import type { CatalogImageInput } from '../../../services/api'

export function makeRun(overrides: Partial<Run> = {}): Run {
  return {
    id: 'run-1',
    type: 'batch_cull_photos_before_scoring',
    name: 'Street 4',
    status: 'running',
    progress: 55,
    current_step: 'Culled 227/412',
    error: null,
    created_at: '2026-10-24T18:02:00',
    started_at: '2026-10-24T18:02:11',
    completed_at: null,
    resumed_after_restart_at: null,
    source_unavailable_path: null,
    provider_id: null,
    provider_model: null,
    photo_run: true,
    decides: true,
    summary: { photos: 412, checked: null, kept: 40, set_aside: 187, to_do: 185, kept_to_do: 0 },
    criteria: null,
    culling_profiles: null,
    follow_ups: [],
    pause: null,
    wait: null,
    problem: null,
    preparation: null,
    ...overrides,
  }
}

export function catalogRow(key: string): CatalogImageInput {
  return {
    id: key,
    key,
    filename: `${key}.jpg`,
    filepath: `/Street 4/${key}.jpg`,
    date_taken: '2024-01-01',
    rating: 0,
    pick: 0,
    color_label: 'none',
    keywords: [],
    title: '',
    caption: '',
    copyright: '',
    width: 1000,
    height: 1000,
    instagram_posted: false,
    stack_id: null,
    stack_member_count: null,
    is_stack_representative: null,
  } as unknown as CatalogImageInput
}

/** A socket.io stand-in that keeps every listener and lets a test emit to them. */
export function fakeSocket() {
  const handlers = new Map<string, Set<(payload: unknown) => void>>()
  return {
    on: (event: string, fn: (payload: unknown) => void) => {
      if (!handlers.has(event)) handlers.set(event, new Set())
      handlers.get(event)!.add(fn)
    },
    off: vi.fn((event: string, fn: (payload: unknown) => void) => {
      handlers.get(event)?.delete(fn)
    }),
    emit: (event: string, payload: unknown) => {
      for (const fn of handlers.get(event) ?? []) fn(payload)
    },
  }
}

export function jobPayload(overrides: Record<string, unknown> = {}) {
  return {
    id: 'run-1',
    type: 'batch_cull_photos_before_scoring',
    status: 'running',
    progress: 55,
    current_step: 'Culled 227/412',
    logs: [],
    created_at: '2026-10-24T18:02:00',
    metadata: {},
    ...overrides,
  }
}
