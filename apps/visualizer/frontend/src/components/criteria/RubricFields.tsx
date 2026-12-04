import CodeMirror from '@uiw/react-codemirror'
import { markdown } from '@codemirror/lang-markdown'
import type { CriteriaPerspective } from '../../services/api'
import { CRITERIA_PERSPECTIVE_DESCRIPTION, CRITERIA_PERSPECTIVE_NAME, CRITERIA_RUBRIC } from '../../constants/strings'

export type PerspectiveContent = CriteriaPerspective['content']

const INPUT =
  'w-full px-3 py-2 rounded-base border border-border bg-bg text-text focus:outline-none focus:ring-2 focus:ring-accent'

/** A perspective's name, description and rubric, edited as one draft. */
export function RubricFields({
  content,
  onChange,
}: {
  content: PerspectiveContent
  onChange: (fn: (c: PerspectiveContent) => PerspectiveContent) => void
}) {
  return (
    <div className="space-y-3 text-sm">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block font-medium text-text">
          {CRITERIA_PERSPECTIVE_NAME}
          <input
            className={`mt-1 font-normal ${INPUT}`}
            value={content.display_name}
            onChange={(e) => {
              const display_name = e.target.value
              onChange((c) => ({ ...c, display_name }))
            }}
          />
        </label>
        <label className="block font-medium text-text">
          {CRITERIA_PERSPECTIVE_DESCRIPTION}
          <input
            className={`mt-1 font-normal ${INPUT}`}
            value={content.description}
            onChange={(e) => {
              const description = e.target.value
              onChange((c) => ({ ...c, description }))
            }}
          />
        </label>
      </div>
      <div>
        <span className="block font-medium text-text mb-1">{CRITERIA_RUBRIC}</span>
        <CodeMirror
          value={content.prompt_markdown}
          height="min(50vh, 420px)"
          className="w-full border border-border rounded-base overflow-hidden text-sm"
          extensions={[markdown()]}
          onChange={(prompt_markdown) => onChange((c) => ({ ...c, prompt_markdown }))}
        />
      </div>
    </div>
  )
}
