import { describe, expect, it } from 'vitest'
import * as strings from '../strings'

const sentences = Object.entries(strings).filter(
  (entry): entry is [string, string] =>
    typeof entry[1] === 'string' && !entry[1].startsWith('/') && !entry[1].startsWith('http'),
)

describe('UI copy', () => {
  it('names no database column or job type', () => {
    const raw = sentences.filter(([, text]) => /\b[a-z]+_[a-z_]+\b/.test(text))
    expect(raw).toEqual([])
  })

  it('says where photos must be readable in the photographer’s terms, not the server’s', () => {
    for (const text of [strings.CATALOG_CACHE_NAS_TROUBLESHOOTING, strings.CATALOG_CACHE_EMBED_CATALOG_HELPER]) {
      expect(text).not.toMatch(/backend|server/i)
    }
  })
})
