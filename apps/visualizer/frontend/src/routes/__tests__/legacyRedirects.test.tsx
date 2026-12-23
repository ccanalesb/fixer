import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { CriteriaRedirect, IdentityRedirect, ImagesRedirect, ProcessingRoute } from '../legacyRedirects'

function PhotosProbe() {
  const { pathname, search, hash } = useLocation()
  return <div data-testid="at">{`${pathname}${search}${hash}`}</div>
}

function visit(path: string) {
  cleanup()
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/images" element={<ImagesRedirect />} />
        <Route path="/processing" element={<ProcessingRoute />} />
        <Route path="/criteria" element={<CriteriaRedirect />} />
        <Route path="/photos" element={<PhotosProbe />} />
        <Route path="/decide" element={<PhotosProbe />} />
        <Route path="/review-and-start" element={<PhotosProbe />} />
        <Route path="/identity" element={<IdentityRedirect />} />
        <Route path="/rediscover" element={<PhotosProbe />} />
        <Route path="/ai-helpers" element={<PhotosProbe />} />
        <Route path="/settings" element={<PhotosProbe />} />
        <Route path="/activity" element={<PhotosProbe />} />
      </Routes>
    </MemoryRouter>,
  )
  return screen.getByTestId('at').textContent
}

describe('old links into Photos', () => {
  afterEach(cleanup)

  it('Processing → Culling opens Photos with the Set aside filter', () => {
    expect(visit('/processing?tab=cull')).toBe('/decide?decision=set_aside')
  })

  it('Processing → Analyze opens Review and start', () => {
    expect(visit('/processing?tab=analyze')).toBe('/review-and-start')
  })

  it('Processing → Providers opens AI helpers, keeping a return to Review and start and the section', () => {
    expect(visit('/processing?tab=providers')).toBe('/ai-helpers')
    expect(visit('/processing?tab=providers&return=review-and-start')).toBe('/ai-helpers?return=review-and-start')
    expect(visit('/processing?tab=providers#system-one-providers')).toBe('/ai-helpers#system-one-providers')
  })

  it('a link to a culling model row opens it on AI helpers', () => {
    expect(visit('/processing?tab=settings#stage-score_forecast')).toBe('/ai-helpers#stage-score_forecast')
  })

  it('Processing opens Criteria inside Decide, keeping the way back to Review and start', () => {
    expect(visit('/processing')).toBe('/decide?tab=criteria')
    expect(visit('/processing?tab=perspectives&return=review-and-start')).toBe(
      '/decide?return=review-and-start&tab=criteria',
    )
  })

  it('Processing → Settings and Catalog cache open Settings', () => {
    expect(visit('/processing?tab=settings')).toBe('/settings')
    expect(visit('/processing?tab=cache')).toBe('/settings#catalog-cache')
  })

  it('Processing → Jobs opens Activity', () => {
    expect(visit('/processing?tab=jobs')).toBe('/activity')
  })

  it('the Culling catalog opens Photos with the Kept filter', () => {
    expect(visit('/images?tab=cull-catalog')).toBe('/decide?decision=kept')
  })

  it('an Images link keeps its filters', () => {
    expect(visit('/images?tab=catalog&burst_stack=true')).toBe('/decide?burst_stack=true')
  })

  it('an Identity link opens Rediscover', () => {
    expect(visit('/identity')).toBe('/rediscover')
  })

  it('a Criteria link opens its tools panel inside Decide, keeping the section', () => {
    expect(visit('/criteria')).toBe('/decide?tab=criteria')
    expect(visit('/criteria#forecast')).toBe('/decide?tab=criteria#forecast')
  })
})
