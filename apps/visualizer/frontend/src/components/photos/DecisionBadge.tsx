import { Badge } from '../ui/badges'
import { decisionLabel, readDecision, type PhotoDecisionFields } from './decision'

type BadgeVariant = 'default' | 'success' | 'warning' | 'accent'

function decisionVariant(d: PhotoDecisionFields): BadgeVariant {
  const { state, byYou } = readDecision(d)
  if (byYou) return 'accent'
  if (state === 'kept') return 'success'
  if (state === 'set_aside') return 'warning'
  return 'default'
}

export function DecisionBadge({ decision }: { decision: PhotoDecisionFields }) {
  return <Badge variant={decisionVariant(decision)}>{decisionLabel(decision)}</Badge>
}
