// PROTOTYPE chrome — floating bar that switches between prototype variants.
// Rendered only in development builds.
import { useEffect, type ReactNode } from 'react'

export function PrototypeSwitcher({
  variants,
  current,
  onChange,
  children,
}: {
  variants: { key: string; name: string }[]
  current: string
  onChange: (key: string) => void
  children?: ReactNode
}) {
  const idx = Math.max(0, variants.findIndex((v) => v.key === current))
  const step = (d: number) => onChange(variants[(idx + d + variants.length) % variants.length].key)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      if (e.key === 'ArrowLeft') step(-1)
      if (e.key === 'ArrowRight') step(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!import.meta.env.DEV) return null
  const v = variants[idx]
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] flex flex-col items-center gap-2 pointer-events-none">
      {children && <div className="pointer-events-auto">{children}</div>}
      <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-black text-white shadow-deep px-2 py-1.5 text-sm">
        <button onClick={() => step(-1)} className="w-8 h-8 rounded-full hover:bg-white/15" aria-label="Previous variant">←</button>
        <span className="px-3 font-semibold whitespace-nowrap">{v.key} — {v.name}</span>
        <button onClick={() => step(1)} className="w-8 h-8 rounded-full hover:bg-white/15" aria-label="Next variant">→</button>
      </div>
    </div>
  )
}
