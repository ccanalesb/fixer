/** Phrasing for Rediscover: rankings and recurring words as sentences, never raw numbers. */

const TOP_SHARE_STEPS = [1, 2, 5, 10, 15, 20, 25] as const

/**
 * A within-perspective percentile (0–100) in words: "Top 5% of your Street photos".
 *
 * The share above the photo rounds *up* to a plain step, so a photo is never described
 * as better than it ranks.
 */
export function lensStandingInWords(percentilePoints: number, lensName: string): string {
  const share = Math.max(0, Math.round((100 - percentilePoints) * 1e4) / 1e4)
  const step = TOP_SHARE_STEPS.find((s) => share <= s)
  if (step !== undefined) return `Top ${step}% of your ${lensName} photos`
  if (share <= 50) return `Better than most of your ${lensName} photos`
  return `Strongest on ${lensName}`
}

/** "light", "light and shadow", "light, shadow and reflections". */
export function listInWords(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? ''
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

/** How many recurring words a Your style sentence names. */
export const STYLE_WORDS_LIMIT = 5
