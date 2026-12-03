import { describe, expect, it } from 'vitest'
import { importResumedAfterRestart, importSourceMissingPath } from '../useFirstRunSetup'
import type { Job } from '../../types/job'

function job(overrides: Partial<Job> = {}): Job {
  return {
    id: 'j',
    type: 'catalog_cache_build',
    status: 'running',
    progress: 0,
    logs: [],
    logs_total: 0,
    warning_count: 0,
    error_count: 0,
    created_at: '2026-01-01T00:00:00Z',
    metadata: {},
    ...overrides,
  }
}

describe('importSourceMissingPath', () => {
  it('names the location a stopped preparation could not find', () => {
    expect(
      importSourceMissingPath(job({ status: 'failed', metadata: { source_unavailable_path: '/Volumes/Photos' } })),
    ).toBe('/Volumes/Photos')
  })

  it('is null for a preparation that failed for another reason, or is running again', () => {
    expect(importSourceMissingPath(job({ status: 'failed' }))).toBeNull()
    expect(
      importSourceMissingPath(job({ status: 'running', metadata: { source_unavailable_path: '/Volumes/Photos' } })),
    ).toBeNull()
  })
})

describe('importResumedAfterRestart', () => {
  it('is true while a preparation picked up after a restart is still going', () => {
    const metadata = { resumed_after_restart_at: '2026-01-01T00:00:00Z' }
    expect(importResumedAfterRestart(job({ status: 'pending', metadata }))).toBe(true)
    expect(importResumedAfterRestart(job({ status: 'running', metadata }))).toBe(true)
    expect(importResumedAfterRestart(job({ status: 'completed', metadata }))).toBe(false)
  })

  it('is false for a preparation that was never interrupted', () => {
    expect(importResumedAfterRestart(job())).toBe(false)
  })
})
