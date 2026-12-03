import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { IdentityRedirect, ImagesRedirect, ProcessingRoute } from '../legacyRedirects'

function PhotosProbe() {
  const { pathname, search, hash } = useLocation()
  return <div data-testid="at">{`${pathname}${search}${hash}`}</div>
}

function visit(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/images" element={<ImagesRedirect />} />
        <Route path="/processing" element={<ProcessingRoute />} />
        <Route path="/photos" element={<PhotosProbe />} />
        <Route path="/review-and-start" element={<PhotosProbe />} />
        <Route path="/identity" element={<IdentityRedirect />} />
        <Route path="/rediscover" element={<PhotosProbe />} />
        <Route path="/criteria" element={<PhotosProbe />} />
        <Route path="/settings" element={<PhotosProbe />} />
      </Routes>
    </MemoryRouter>,
  )
  return screen.getByTestId('at').textContent
}

describe('old links into Photos', () => {
  afterEach(cleanup)

  it('Processing → Culling opens Photos with the Set aside filter', () => {
    expect(visit('/processing?tab=cull')).toBe('/photos?decision=set_aside')
  })

  it('Processing → Analyze opens Review and start', () => {
    expect(visit('/processing?tab=analyze')).toBe('/review-and-start')
  })

  it('Processing opens Criteria, keeping the way back to Review and start', () => {
    expect(visit('/processing')).toBe('/criteria')
    cleanup()
    expect(visit('/processing?tab=perspectives&return=review-and-start')).toBe('/criteria?return=review-and-start')
  })

  it('Processing → Settings, Catalog cache and Providers open Settings', () => {
    expect(visit('/processing?tab=settings#stage-score_forecast')).toBe('/settings#stage-score_forecast')
    cleanup()
    expect(visit('/processing?tab=cache')).toBe('/settings#catalog-cache')
    cleanup()
    expect(visit('/processing?tab=providers')).toBe('/settings#ai-providers')
  })

  it('the Culling catalog opens Photos with the Kept filter', () => {
    expect(visit('/images?tab=cull-catalog')).toBe('/photos?decision=kept')
  })

  it('an Images link keeps its filters', () => {
    expect(visit('/images?tab=catalog&burst_stack=true')).toBe('/photos?burst_stack=true')
  })

  it('an Identity link opens Rediscover', () => {
    expect(visit('/identity')).toBe('/rediscover')
  })
})
