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
