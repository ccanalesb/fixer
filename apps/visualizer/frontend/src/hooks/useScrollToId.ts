import { useEffect } from 'react'

const TICK_MS = 50
/** The element has stayed put this long: the page has settled. */
const SETTLED_MS = 800
const GIVE_UP_MS = 6000
const READER_SCROLLS = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const

/**
 * Scrolls the element with `id` into view once it is on the page, and again while content still
 * loading above it moves it, until it stays put or the reader scrolls. `null` scrolls nowhere.
 */
export function useScrollToId(id: string | null, block: ScrollLogicalPosition = 'start'): void {
  useEffect(() => {
    if (!id) return
    const started = Date.now()
    let placedTop: number | null = null
    let placedAt = 0
    const stop = () => {
      clearInterval(timer)
      for (const event of READER_SCROLLS) window.removeEventListener(event, stop)
    }
    const tick = () => {
      const now = Date.now()
      if (now - started > GIVE_UP_MS) return stop()
      const el = document.getElementById(id)
      if (!el) return
      const top = el.getBoundingClientRect().top
      if (placedTop === null || Math.abs(top - placedTop) > 1) {
        el.scrollIntoView?.({ block })
        placedTop = el.getBoundingClientRect().top
        placedAt = now
      } else if (now - placedAt > SETTLED_MS) {
        stop()
      }
    }
    const timer = setInterval(tick, TICK_MS)
    for (const event of READER_SCROLLS) window.addEventListener(event, stop, { passive: true })
    tick()
    return stop
  }, [id, block])
}
