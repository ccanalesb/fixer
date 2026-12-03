const withoutComments = (s: string) => s.replace(/<!--[\s\S]*?-->/g, '').trim()

/**
 * What a perspective looks at, in words: its description, or — when that holds only a markup
 * comment, as factory rubrics marked optional do — its rubric's first paragraph.
 */
export function perspectiveSummary(content: { description: string; prompt_markdown?: string }): string {
  const description = withoutComments(content.description)
  if (description) return description
  const paragraphs = withoutComments(content.prompt_markdown ?? '')
    .split(/\n\s*\n/)
    .map((s) => s.trim())
  return paragraphs.find((s) => s && !s.startsWith('#') && !/^[-*]\s/.test(s))?.replace(/\s+/g, ' ') ?? ''
}
