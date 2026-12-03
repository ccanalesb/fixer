import { Link } from 'react-router-dom'
import { LightroomWritebackSection } from '../components/processing/LightroomWritebackSection'
import {
  LIGHTROOM_MARKS_LEAD,
  LIGHTROOM_MARKS_SECTION,
  SETTINGS_LEAD,
  SETTINGS_TITLE,
} from '../constants/strings'

/** Settings: for now, Lightroom marks — what Fixer may write, and the pending write with its preview. */
export function SettingsPage() {
  return (
    <div className="max-w-3xl">
      <h1 className="text-section text-text mb-2">{SETTINGS_TITLE}</h1>
      <p className="mb-6 text-text-secondary">
        <Link to="/processing?tab=settings" className="text-accent hover:underline">
          {SETTINGS_LEAD}
        </Link>
      </p>
      <section aria-labelledby="lightroom-marks" className="space-y-3">
        <div>
          <h2 id="lightroom-marks" className="text-card-title text-text">
            {LIGHTROOM_MARKS_SECTION}
          </h2>
          <p className="mt-1 text-sm text-text-secondary">{LIGHTROOM_MARKS_LEAD}</p>
        </div>
        <LightroomWritebackSection />
      </section>
    </div>
  )
}
