const withoutComments = (s: string) => s.replace(/<!--[\s\S]*?-->/g, '').trim()

/** Sentences that name a score band (`not_attempted`) are written for the model, not the photographer. */
const withoutBandSentences = (s: string) =>
  s
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !/\b[a-z]+_[a-z_]+\b/.test(sentence))
    .join(' ')
    .trim()

/**
 * What a perspective looks at, in words: its description, or — when that holds only a markup
 * comment, as factory rubrics marked optional do — its rubric's first paragraph.
 */
export function perspectiveSummary(content: { description: string; prompt_markdown?: string }): string {
  const description = withoutBandSentences(withoutComments(content.description))
  if (description) return description
  const paragraphs = withoutComments(content.prompt_markdown ?? '')
    .split(/\n\s*\n/)
    .map((s) => s.trim())
  const first = paragraphs.find((s) => s && !s.startsWith('#') && !/^[-*]\s/.test(s))?.replace(/\s+/g, ' ') ?? ''
  return withoutBandSentences(first)
}
