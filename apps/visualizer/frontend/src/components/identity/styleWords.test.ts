import { describe, expect, it } from 'vitest'
import { lensStandingInWords, listInWords } from './styleWords'

describe('lensStandingInWords', () => {
  it('rounds the share above the photo up to a plain step', () => {
    expect(lensStandingInWords(100, 'Street')).toBe('Top 1% of your Street photos')
    expect(lensStandingInWords(95, 'Street')).toBe('Top 5% of your Street photos')
    expect(lensStandingInWords(94.9, 'Light')).toBe('Top 10% of your Light photos')
  })

  it('names no number outside the top quarter', () => {
    expect(lensStandingInWords(60, 'Framing')).toBe('Better than most of your Framing photos')
    expect(lensStandingInWords(10, 'Framing')).toBe('Strongest on Framing')
  })
})

describe('listInWords', () => {
  it('joins words the way a sentence does', () => {
    expect(listInWords(['light'])).toBe('light')
    expect(listInWords(['light', 'shadow'])).toBe('light and shadow')
    expect(listInWords(['light', 'shadow', 'reflections'])).toBe('light, shadow and reflections')
  })
})
