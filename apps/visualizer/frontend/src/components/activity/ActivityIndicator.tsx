import { NavLink } from 'react-router-dom'
import { useLiveRuns } from '../../hooks/useRuns'
import { activityIndicatorLabel } from '../../utils/runWords'
import { ACTIVITY_ROUTE } from '../../constants/strings'

/** The header's running-work indicator; opens Activity. */
export function ActivityIndicator() {
  const { runs } = useLiveRuns('active', { poll: true })
  const active = runs ?? []
  const label = activityIndicatorLabel(active)
  const running = active.some((r) => r.status === 'running')
  return (
    <NavLink
      to={ACTIVITY_ROUTE}
      aria-label={label}
      className={({ isActive }) =>
        `inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition-all duration-150 ${
          isActive ? 'border-accent bg-accent-light text-accent' : 'border-border bg-surface text-text hover:bg-surface-hover'
        }`
      }
    >
      {active.length > 0 && (
        <span aria-hidden className={`h-2 w-2 rounded-full ${running ? 'bg-accent animate-pulse' : 'bg-warning'}`} />
      )}
      <span className="tabular-nums">{label}</span>
    </NavLink>
  )
}
