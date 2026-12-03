import type { ReactNode } from 'react'
import { SETUP_CHANGE } from '../../constants/strings'

export type StepStatus = 'active' | 'done' | 'locked' | 'error'

/** One numbered step of setup: its marker and border by status. */
export function StepShell({ n, status, children }: { n: number; status: StepStatus; children: ReactNode }) {
  const marker =
    status === 'done' ? <span className="text-white">✓</span> : status === 'error' ? <span className="text-white">!</span> : n
  return (
    <div
      className={`flex gap-4 rounded-card border p-5 ${
        status === 'active'
          ? 'border-accent shadow-[0_0_0_3px_var(--color-accent-light)]'
          : status === 'error'
            ? 'border-error shadow-[0_0_0_3px_rgba(224,62,62,0.10)]'
            : status === 'locked'
              ? 'border-border opacity-50'
              : 'border-border'
      }`}
    >
      <div
        className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-sm font-bold ${
          status === 'active'
            ? 'bg-accent text-white'
            : status === 'error'
              ? 'bg-error text-white'
              : status === 'done'
                ? 'bg-success text-white'
                : 'bg-surface text-text'
        }`}
      >
        {marker}
      </div>
      <div className="min-w-0 flex-1 space-y-3">{children}</div>
    </div>
  )
}

/** A step with a title: its summary and Change… once done, its body while active, only the title while locked. */
export function StepCard({
  n,
  status,
  title,
  summary,
  onChange,
  children,
}: {
  n: number
  status: Exclude<StepStatus, 'error'>
  title: string
  summary?: ReactNode
  onChange?: () => void
  children?: ReactNode
}) {
  return (
    <StepShell n={n} status={status}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-text">{title}</h2>
        {status === 'done' && onChange ? (
          <button type="button" onClick={onChange} className="shrink-0 text-sm font-medium text-accent hover:underline">
            {SETUP_CHANGE}
          </button>
        ) : null}
      </div>
      {status === 'done' ? summary : null}
      {status === 'active' ? children : null}
    </StepShell>
  )
}
