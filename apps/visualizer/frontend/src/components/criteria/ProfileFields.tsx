import { useState } from 'react'
import type { CriteriaProfile } from '../../services/api'
import {
  CULL_PROFILE_NAME,
  CULL_PROFILE_TAB_DIMENSIONS,
  CULL_PROFILE_TAB_LEVELS,
  CULL_PROFILE_TAB_RULE,
} from '../../constants/strings'
import { CullingProfileDimensionsFields } from '../cull/CullingProfileDimensionsFields'
import { CullingProfileLevelsFields } from '../cull/CullingProfileLevelsFields'
import { CullingProfileRuleFields } from '../cull/CullingProfileRuleFields'
import { Segmented } from '../cull/Segmented'

export type ProfileContent = CriteriaProfile['content']
type Tab = 'dimensions' | 'levels' | 'rule'

/** A culling profile's name, questions, levels and set-aside rule, edited as one draft. */
export function ProfileFields({
  content,
  onChange,
  fieldErrors,
}: {
  content: ProfileContent
  onChange: (fn: (c: ProfileContent) => ProfileContent) => void
  fieldErrors: Record<string, string>
}) {
  const [tab, setTab] = useState<Tab>('dimensions')
  return (
    <div className="space-y-4 text-sm">
      <label className="block sm:max-w-md font-medium text-text-secondary">
        {CULL_PROFILE_NAME}
        <input
          className="mt-1 w-full border border-border rounded-base px-2 py-1 bg-bg text-text font-normal"
          value={content.name}
          onChange={(e) => {
            const name = e.target.value
            onChange((c) => ({ ...c, name }))
          }}
        />
      </label>
      <Segmented<Tab>
        asTabs
        label="Profile sections"
        value={tab}
        onChange={setTab}
        options={[
          { id: 'dimensions', label: CULL_PROFILE_TAB_DIMENSIONS },
          { id: 'levels', label: CULL_PROFILE_TAB_LEVELS },
          { id: 'rule', label: CULL_PROFILE_TAB_RULE },
        ]}
      />
      <div role="tabpanel">
        {tab === 'dimensions' ? (
          <CullingProfileDimensionsFields
            draft={content}
            setDefinition={(fn) => onChange((c) => ({ ...c, definition: fn(c.definition) }))}
            fieldErrors={fieldErrors}
          />
        ) : null}
        {tab === 'levels' ? <CullingProfileLevelsFields draft={content} setDraft={onChange} fieldErrors={fieldErrors} /> : null}
        {tab === 'rule' ? (
          <CullingProfileRuleFields draft={content} setRule={(fn) => onChange((c) => ({ ...c, rule: fn(c.rule) }))} />
        ) : null}
      </div>
    </div>
  )
}
