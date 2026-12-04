import { describe, it, expect } from 'vitest'
import { modalPropsFor } from '../modalView'

describe('modalPropsFor', () => {
  it('a photo from Photos opens on its decision, with catalog primary score', () => {
    expect(modalPropsFor('catalog')).toEqual({
      initialTab: 'culling',
      showCullSection: true,
      primaryScoreSource: 'catalog',
    })
  })

  it('identity view opens on AI with identity primary score', () => {
    expect(modalPropsFor('identity')).toEqual({
      initialTab: 'ai',
      showCullSection: false,
      primaryScoreSource: 'identity',
    })
  })
})
