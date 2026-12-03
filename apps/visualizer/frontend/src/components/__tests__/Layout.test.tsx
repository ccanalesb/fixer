import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { Layout } from '../Layout'

vi.mock('../../hooks/useBackendSocket', () => ({ useBackendSocket: () => {} }))
vi.mock('../activity/ActivityIndicator', () => ({ ActivityIndicator: () => <span>Activity</span> }))
vi.mock('../activity/RunFinishNotice', () => ({ RunFinishNotice: () => null }))
vi.mock('../BackendConnectivityBanner', () => ({ BackendConnectivityBanner: () => null }))
vi.mock('../ui/ThemeToggle', () => ({ ThemeToggle: () => null }))

describe('Layout', () => {
  it('names the places Home, Photos, Criteria and Rediscover, with AI helpers and Settings on the right', () => {
    render(
      <MemoryRouter>
        <Layout />
      </MemoryRouter>,
    )
    const header = screen.getByRole('banner')
    const navs = within(header).getAllByRole('navigation')
    const places = within(navs[0]).getAllByRole('link').map((l) => l.textContent)
    expect(places).toEqual(['Home', 'Photos', 'Criteria', 'Rediscover'])
    expect(within(header).getByRole('link', { name: 'AI helpers' })).toBeInTheDocument()
    expect(within(header).getByRole('link', { name: 'Settings' })).toBeInTheDocument()
    expect(within(header).queryByText('Insights')).not.toBeInTheDocument()
    expect(within(header).queryByText('Processing')).not.toBeInTheDocument()
  })
})
