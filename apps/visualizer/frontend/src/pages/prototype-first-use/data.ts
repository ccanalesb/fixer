// PROTOTYPE — throwaway. Static data for the first-use prototype.
// The culling profile is a snapshot of the default profile Fixer ships
// (GET /api/culling-profiles/default); perspectives are read live.

export type CapabilityId = 'cull' | 'describe' | 'score' | 'rediscover'

export interface Capability {
  id: CapabilityId
  title: string
  body: string
  needs: string
  /** Illustrative pace, used only to show that the review states a cost. */
  minutesPer1000: number
  requires?: CapabilityId
  /** A fixed sample of what the result looks like; no model is needed to show it. */
  example: string
}

export const CAPABILITIES: Capability[] = [
  {
    id: 'cull',
    title: 'Set aside frames not worth your time',
    body: 'Answers your culling questions for every photo and sets aside the ones your rule says fail, before anything else runs. You can keep any of them.',
    needs: 'laya-base, a culling model downloaded once from Hugging Face: about 800 MB, plus several GB of tools to prepare it. It runs on this Mac; no photo leaves it. Licence CC BY-NC-SA 4.0, non-commercial use.',
    minutesPer1000: 6,
    example: 'Set aside · Point of tension: "people or objects present, but nothing between them" · Connotation: "nothing suggested beyond what is shown". Your rule sets aside photos low on both.',
  },
  {
    id: 'describe',
    title: 'Describe',
    body: 'Writes a description of each kept photo: subject, light, composition, mood. Descriptions are searchable.',
    needs: 'A vision model, on this Mac or online.',
    minutesPer1000: 40,
    example: '"Night street scene: a figure seen from behind in front of a cinema mural; warm light from the left, deep shadow on the right. Quiet, a little lonely."',
  },
  {
    id: 'score',
    title: 'Score through your perspectives',
    body: 'Scores each kept photo from 1 to 10 through every perspective you choose, with the reasons behind each score.',
    needs: 'A vision model, on this Mac or online. It can be the same one that describes.',
    minutesPer1000: 55,
    example: 'Street · 8/10: "the gesture and the mural answer each other; the bright sign on the right pulls the eye away." Framing · 6/10: "the horizon tilts without purpose."',
  },
  {
    id: 'rediscover',
    title: 'Rediscover your archive',
    body: 'Brings back strong photos you haven’t posted and shows what recurs across your best work.',
    needs: 'No AI of its own: it reads the scores.',
    minutesPer1000: 0,
    requires: 'score',
    example: '"14 photos from 2019 score 8 or more on Street and were never posted." "Night, a single figure and strong side light recur across your best work."',
  },
]

export interface ModelOption {
  id: string
  label: string
  where: 'mac' | 'online'
  provider: string
  /** What the test answers with; null means the test fails. */
  answer: string | null
  failure?: { layer: string; detail: string }
}

/** What detection would find on this Mac, plus online presets that need a key. */
export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: 'ollama-qwen',
    label: 'qwen2.5vl:7b',
    where: 'mac',
    provider: 'Ollama (found running on this Mac)',
    answer: 'A man in a dark jacket walks past a lit mural at night; the frame is dim, with strong colour on the left.',
  },
  {
    id: 'lmstudio-gemma',
    label: 'gemma-3-12b',
    where: 'mac',
    provider: 'LM Studio (found running on this Mac)',
    answer: null,
    failure: { layer: 'Model', detail: 'The model answered with text but could not read the image. It does not take images.' },
  },
  {
    id: 'openrouter-kimi',
    label: 'moonshotai/kimi-vl',
    where: 'online',
    provider: 'OpenRouter (your key)',
    answer: 'Night street scene: a figure seen from behind in front of a cinema mural; warm light from the left, deep shadow on the right.',
  },
]

export const PROFILE = {
  name: 'Default culling profile',
  levels: 7,
  dimensions: [
    { slug: 'immediate-impact', name: 'Immediate impact', question: 'Does the photograph arrest attention instantly, through color, gesture, framing or tension, so the viewer stops instead of scrolling past?' },
    { slug: 'visual-structure', name: 'Visual structure', question: 'Do lighting, focus, composition and intentional construction give the frame order, purposeful chaos or clarity of hierarchy?' },
    { slug: 'point-of-tension', name: 'Point of tension', question: 'Does the image contain visual conflict, a gaze, irony or an unresolved element that supplies narrative force?' },
    { slug: 'connotation', name: 'Connotation', question: 'Does the image suggest something beyond its literal content, such as loneliness, chaos, silence or rhythm?' },
  ],
  levelText: {
    'point-of-tension': [
      'empty scene; no people, no conflict, nothing happening',
      'people or objects present, but nothing between them',
      'a glance or odd detail hinting at something',
      'a clear gaze, gesture, or contrast creates mild conflict',
      'a visible clash or irony between subject and surroundings',
      'strong tension; a look, gesture, or juxtaposition that demands a second look',
      'decisive tension; an unresolved moment where conflict, irony, and gaze lock together',
    ],
  } as Record<string, string[]>,
  failsAtMost: 3,
  strongAtLeast: 6,
  filterDimensions: ['point-of-tension', 'connotation'],
}

export const SCOPES = [
  { id: 'street3', label: 'Street 3', detail: 'Folder · 24 Oct 2026', count: 412 },
  { id: 'oct', label: 'October 2026', detail: 'Date range · 3 folders', count: 1180 },
  { id: '2024', label: '2024', detail: 'Date range · 41 folders', count: 6120 },
]

export const ARCHIVE_COUNT = 31235
