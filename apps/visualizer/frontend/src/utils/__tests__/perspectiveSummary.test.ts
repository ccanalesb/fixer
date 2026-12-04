import { describe, expect, it } from 'vitest'
import { perspectiveSummary } from '../perspectiveSummary'

describe('perspectiveSummary', () => {
  it('shows the description as written', () => {
    expect(perspectiveSummary({ description: 'Light, shadow and timing.', prompt_markdown: '# Street' })).toBe(
      'Light, shadow and timing.',
    )
  })

  it('never shows the optional marker; falls back to the rubric’s first paragraph', () => {
    expect(
      perspectiveSummary({
        description: '<!-- optional: true -->',
        prompt_markdown: '# Color Theory\n<!-- optional: true -->\n\nHow colour\nholds the frame.\n\n- 9–10: rare',
      }),
    ).toBe('How colour holds the frame.')
  })

  it('leaves out what the rubric tells the model about its score bands', () => {
    expect(
      perspectiveSummary({
        description:
          'How free the frame is from distracting elements. This is a baseline craft dimension that applies to EVERY photograph and can never be marked not_attempted.',
      }),
    ).toBe('How free the frame is from distracting elements.')
  })
})
