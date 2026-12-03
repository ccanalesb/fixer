import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { IdentityRedirect, ImagesRedirect, ProcessingRoute } from '../legacyRedirects'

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
        <Route path="/photos" element={<PhotosProbe />} />
        <Route path="/review-and-start" element={<PhotosProbe />} />
        <Route path="/identity" element={<IdentityRedirect />} />
        <Route path="/rediscover" element={<PhotosProbe />} />
        <Route path="/ai-helpers" element={<PhotosProbe />} />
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

  it('Processing → Providers opens AI helpers, keeping a return to Review and start and the section', () => {
    expect(visit('/processing?tab=providers')).toBe('/ai-helpers')
    expect(visit('/processing?tab=providers&return=review-and-start')).toBe('/ai-helpers?return=review-and-start')
    expect(visit('/processing?tab=providers#system-one-providers')).toBe('/ai-helpers#system-one-providers')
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
