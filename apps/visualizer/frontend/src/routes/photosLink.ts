/**
 * Where an old Images link lands in Photos: the Culling catalog tab was the kept photos; any other
 * filter in the link is kept as it is.
 */
export function photosSearchForImagesLink(search: string): string {
  const sp = new URLSearchParams(search)
  const tab = sp.get('tab')
  sp.delete('tab')
  if (tab === 'cull-catalog') sp.set('decision', 'kept')
  const next = sp.toString()
  return next ? `?${next}` : ''
}

/** Photos showing only the Worth showing list (now opened in the Decide module). */
export const WORTH_SHOWING_PHOTOS_LINK = '/decide?worth_showing=true'

/** Photos showing only the photos a perspective carries in Your style. */
export function strongestForPhotosLink(perspectiveSlug: string): string {
  return `/decide?strongest_for=${encodeURIComponent(perspectiveSlug)}`
}

/** The Rediscover list a Photos link asks for, or null for every photo. */
export type RediscoverList =
  | { kind: 'worth_showing' }
  | { kind: 'strongest_for'; perspectiveSlug: string }

export function rediscoverListFromSearch(search: string): RediscoverList | null {
  const sp = new URLSearchParams(search)
  if (sp.get('worth_showing') === 'true') return { kind: 'worth_showing' }
  const slug = (sp.get('strongest_for') ?? '').trim()
  if (slug) return { kind: 'strongest_for', perspectiveSlug: slug }
  return null
}
