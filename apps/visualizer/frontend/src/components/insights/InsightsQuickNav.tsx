import { Link } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card'
import {
  INSIGHTS_QUICK_REDISCOVER_DESC,
  INSIGHTS_QUICK_REDISCOVER_TITLE,
  REDISCOVER_ROUTE,
  CRITERIA_ROUTE,
  INSIGHTS_QUICK_CRITERIA_DESC,
  INSIGHTS_QUICK_CRITERIA_TITLE,
} from '../../constants/strings'

export function InsightsQuickNav() {
  const links = [
    {
      to: REDISCOVER_ROUTE,
      title: INSIGHTS_QUICK_REDISCOVER_TITLE,
      desc: INSIGHTS_QUICK_REDISCOVER_DESC,
    },
    {
      to: CRITERIA_ROUTE,
      title: INSIGHTS_QUICK_CRITERIA_TITLE,
      desc: INSIGHTS_QUICK_CRITERIA_DESC,
    },
  ] as const

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {links.map((item) => (
        <Link key={item.to} to={item.to}>
          <Card hoverable padding="md">
            <CardHeader>
              <CardTitle className="text-base">{item.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-text-secondary">{item.desc}</p>
            </CardContent>
          </Card>
        </Link>
      ))}
    </div>
  )
}
