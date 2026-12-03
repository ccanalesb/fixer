import type { PrimaryScoreSource } from './PrimaryScorePill'
import type { ImageDetailTab } from './ImageDetailModal'

/** `catalog`: a photo opened from Photos, on its decision. `identity`: from Identity, on its AI reading. */
export type ImageDetailModalView = 'catalog' | 'identity'

export type ModalPropsForView = {
  initialTab: ImageDetailTab
  showCullSection: boolean
  primaryScoreSource: PrimaryScoreSource
}

export function modalPropsFor(view: ImageDetailModalView): ModalPropsForView {
  switch (view) {
    case 'catalog':
      return { initialTab: 'culling', showCullSection: true, primaryScoreSource: 'catalog' }
    case 'identity':
      return { initialTab: 'ai', showCullSection: false, primaryScoreSource: 'identity' }
  }
}
