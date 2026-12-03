import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { SettingsPage } from '../SettingsPage'

vi.mock('../../components/processing/AppPortSettingRow', () => ({ AppPortSettingRow: () => null }))
vi.mock('../../components/processing/CatalogSettingRow', () => ({ CatalogSettingRow: () => <div>catalog</div> }))
vi.mock('../../components/processing/StackDetectionSettingRow', () => ({ StackDetectionSettingRow: () => <div>stacks</div> }))
vi.mock('../../components/processing/LightroomWritebackSection', () => ({
  LightroomWritebackSection: () => <div>lightroom write-back</div>,
}))
vi.mock('../../components/processing/CatalogCacheTab', () => ({ CatalogCacheTab: () => <div>catalog cache</div> }))
vi.mock('../../components/processing/JobsHealthBanner', () => ({ JobsHealthBanner: () => null }))
vi.mock('../../components/processing/AboutSection', () => ({ AboutSection: () => <div>about</div> }))
vi.mock('../../components/processing/DeleteAllDataSection', () => ({ DeleteAllDataSection: () => <div>delete all data</div> }))

describe('SettingsPage', () => {
  it('holds the archive, the app and the catalog cache after Lightroom marks, and no AI providers', () => {
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    )
    const order = ['lightroom write-back', 'catalog', 'stacks', 'catalog cache', 'about', 'delete all data'].map(
      (t) => screen.getByText(t),
    )
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    expect(screen.queryByText('AI providers')).not.toBeInTheDocument()
  })
})
