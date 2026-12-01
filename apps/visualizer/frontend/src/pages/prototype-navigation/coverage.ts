// PROTOTYPE — throwaway. Where each row of the 57-capability coverage matrix
// lives in each navigation model. "adv" marks the advanced layer, "gone" a
// deliberate removal, "+" a proposed capability that does not exist today.

export interface CoverageRow {
  id: string
  group: string
  capability: string
  A: string
  B: string
  C: string
}

export const COVERAGE: CoverageRow[] = [
  // Start and setup
  { id: 'S1', group: 'Start and setup', capability: 'Desktop loading and startup errors', A: 'Desktop shell (unchanged)', B: 'Desktop shell (unchanged)', C: 'Desktop shell (unchanged)' },
  { id: 'S2', group: 'Start and setup', capability: 'Backend unreachable / busy banners', A: 'Banner above every place', B: 'Banner above the workspace', C: 'Banner above every screen' },
  { id: 'S3', group: 'Start and setup', capability: 'Welcome: folder or Lightroom catalog', A: 'Photos, empty state', B: 'Workspace, empty state', C: 'Home, first request "Bring in your archive"' },
  { id: 'S4', group: 'Start and setup', capability: 'Import checklist; image-model download consent', A: 'Activity (progress) + sidebar meter', B: 'Status strip + Activity panel', C: 'The first request\'s progress step' },
  { id: 'S5', group: 'Start and setup', capability: 'Browse while importing', A: 'Photos', B: 'Workspace grid', C: 'All photos (menu)' },
  { id: 'S6', group: 'Start and setup', capability: 'Switch archive / update path', A: 'Settings → Archive', B: 'Archive menu in the top bar', C: 'Settings (menu)' },
  { id: 'S7', group: 'Start and setup', capability: 'Remote client: archive read-only', A: 'Settings → Archive note', B: 'Archive menu note', C: 'Settings note' },
  // Library
  { id: 'L1', group: 'Photos', capability: 'Grid, paging, burst collapse', A: 'Photos', B: 'Workspace grid', C: 'All photos; request results' },
  { id: 'L2', group: 'Photos', capability: 'Filters (date, rating, keyword, perspective score…)', A: 'Photos → filter bar', B: 'Grid filter bar', C: 'All photos → filters; request scope picker' },
  { id: 'L3', group: 'Photos', capability: 'Burst stacks to cull', A: 'Photos → Bursts filter', B: 'Grid "Bursts" view', C: 'Request "Tidy bursts"' },
  { id: 'L4', group: 'Photos', capability: 'Filters persist, chips, clear all', A: 'Photos', B: 'Grid (never left)', C: 'All photos; per request' },
  { id: 'L5', group: 'Photos', capability: 'Culling catalog (passed + kept by you)', A: 'Photos → Kept filter', B: 'Grid → Kept filter', C: 'Request results → Kept' },
  { id: 'L6', group: 'Photos', capability: 'Empty and no-match states', A: 'Photos', B: 'Grid', C: 'All photos; results' },
  // Photo detail
  { id: 'P1', group: 'Photo detail', capability: 'Photo modal, Prev / Next in opener list', A: 'Side sheet over any list', B: 'Side sheet over the grid', C: 'Side sheet over results / All photos' },
  { id: 'P2', group: 'Photo detail', capability: 'Description, scores, regenerate', A: 'Sheet → AI', B: 'Sheet → AI', C: 'Sheet → AI' },
  { id: 'P3', group: 'Photo detail', capability: 'Lightroom / XMP marks, what Fixer wrote, Undo', A: 'Sheet → Lightroom', B: 'Sheet → Lightroom', C: 'Sheet → Lightroom' },
  { id: 'P4', group: 'Photo detail', capability: 'File metadata, "Posted"', A: 'Sheet → File', B: 'Sheet → File', C: 'Sheet → File' },
  { id: 'P5', group: 'Photo detail', capability: 'Stack members, split, representative', A: 'Sheet → Stack', B: 'Sheet → Stack', C: 'Sheet → Stack' },
  // Culling review
  { id: 'C1', group: 'Decisions', capability: 'Set-aside list with counts and Forecast sort', A: 'Photos → Set aside filter', B: 'Grid → Set aside filter', C: 'Request results → Set aside' },
  { id: 'C2', group: 'Decisions', capability: 'Per-photo readouts per level set', A: 'adv: Sheet → Why → details', B: 'adv: Sheet → Why → details', C: 'adv: Sheet → Why → details' },
  { id: 'C3', group: 'Decisions', capability: 'Bulk keep / agree', A: 'Photos selection bar', B: 'Grid selection bar', C: 'Results selection bar' },
  { id: 'C4', group: 'Decisions', capability: 'Per-photo decision, why, Keep', A: 'Sheet header (+ Keep in any AI state)', B: 'Sheet header (+ Keep)', C: 'Sheet header (+ Keep)' },
  { id: 'C5', group: 'Decisions', capability: 'Frame substance: empty frames, restore', A: 'Sheet → Why (reason)', B: 'Sheet → Why (reason)', C: 'Sheet → Why (reason)' },
  { id: 'C6', group: 'Decisions', capability: 'Culling off / cannot run notice', A: 'AI helpers + Photos notice', B: 'Helpers chip turns orange', C: 'Request "Check helpers" step' },
  // Criteria
  { id: 'K1', group: 'Criteria', capability: 'Perspectives: add, edit, activate, reset', A: 'Criteria → Perspectives', B: 'Criteria panel → Perspectives', C: 'Request criteria step (inline); Criteria library (menu)' },
  { id: 'K2', group: 'Criteria', capability: 'Culling profiles, dimensions, level sets, rules', A: 'Criteria → Culling profile; adv: rules', B: 'Criteria panel; adv: rules', C: 'Criteria library; adv: rules' },
  { id: 'K3', group: 'Criteria', capability: 'Save vs save-and-apply, re-decide confirm', A: 'Criteria → Save / Save and apply (+ count)', B: 'Panel → Save / Apply (+ grid highlights)', C: 'Request "Review" step' },
  { id: 'K4', group: 'Criteria', capability: 'Forecast questions, levels, version reuse', A: 'Criteria → Forecast; adv: questions', B: 'Criteria panel → Forecast; adv', C: 'Criteria step; adv in library' },
  { id: 'K5', group: 'Criteria', capability: 'Pipeline on/off per stage, threshold', A: 'Criteria → "What runs" (adv detail)', B: 'Criteria panel → What runs', C: 'Request "What to run" choices' },
  // Providers and models
  { id: 'M1', group: 'AI helpers', capability: 'Who describes / scores; fallback order', A: 'AI helpers; adv: fallback', B: 'Helpers panel; adv', C: 'Request helpers step; AI helpers (menu)' },
  { id: 'M2', group: 'AI helpers', capability: 'Culling model choice, turn on', A: 'AI helpers → Culling (+ built-in default)', B: 'Helpers panel', C: 'Helpers step / AI helpers' },
  { id: 'M3', group: 'AI helpers', capability: 'OpenAI-compatible providers', A: 'adv: AI helpers → Connections', B: 'adv: Helpers panel → Connections', C: 'adv: AI helpers → Connections' },
  { id: 'M4', group: 'AI helpers', capability: 'System One providers', A: 'adv: AI helpers → Connections', B: 'adv: Helpers → Connections', C: 'adv: AI helpers → Connections' },
  { id: 'M5', group: 'AI helpers', capability: 'Models in this app (add, convert)', A: 'adv: AI helpers → On this computer', B: 'adv: Helpers → On this computer', C: 'adv: AI helpers → On this computer' },
  { id: 'M6', group: 'AI helpers', capability: 'Culling gate dialog (fix before running)', A: 'Request sheet blocker → AI helpers → return bar (+)', B: 'Stacked panel over the request (+)', C: 'Inline step inside the request (+)' },
  // Execution
  { id: 'E1', group: 'Running work', capability: 'Analyze: date range, perspectives, force, workers', A: '"Run on…" sheet from Photos / Criteria; adv: workers', B: '"Run on selection" panel; adv', C: 'New request steps; adv in review step' },
  { id: 'E2', group: 'Running work', capability: 'Send by hand', A: 'gone → Keep (+)', B: 'gone → Keep (+)', C: 'gone → Keep (+)' },
  { id: 'E3', group: 'Running work', capability: 'Describe / score one photo', A: 'Sheet → AI', B: 'Sheet → AI', C: 'Sheet → AI' },
  { id: 'E4', group: 'Running work', capability: 'Archive cache build, per-stage runs, similarity preview', A: 'Activity (as preparation); adv: stage runs', B: 'Activity panel; adv', C: 'First request progress; adv in Activity' },
  { id: 'E5', group: 'Running work', capability: 'Write now', A: 'Photos selection → "Write to Lightroom" (+ preview)', B: 'Grid selection → Write (+ preview)', C: 'Request results → Write (+ preview)' },
  { id: 'E6', group: 'Running work', capability: 'Install a model in this app', A: 'Activity entry', B: 'Activity panel entry', C: 'Activity (menu)' },
  // Queue
  { id: 'Q1', group: 'Activity', capability: 'Job list, progress, cancel, retry', A: 'Activity', B: 'Activity panel + status strip', C: 'Home "Your work" list' },
  { id: 'Q2', group: 'Activity', capability: 'Job detail: logs, errors, result', A: 'adv: Activity → job detail', B: 'adv: Activity → detail', C: 'adv: Request → details' },
  { id: 'Q3', group: 'Activity', capability: 'Recovered after restart', A: 'Activity notice', B: 'Status strip notice', C: 'Home "Your work" notice' },
  { id: 'Q4', group: 'Activity', capability: 'Archive unavailable: blocked work', A: 'Activity + banner', B: 'Status strip + banner', C: 'Request "held" reason' },
  // Stacks
  { id: 'G1', group: 'Bursts and near-duplicates', capability: 'Confirm / reject stack pairs', A: 'Photos → Bursts → Confirm pairs', B: 'Grid Bursts view → pairs panel', C: 'Request "Tidy bursts"' },
  { id: 'G2', group: 'Bursts and near-duplicates', capability: 'Similar-photo groups preview', A: 'Photos → Bursts', B: 'Grid Bursts view', C: 'Tidy bursts request' },
  { id: 'G3', group: 'Bursts and near-duplicates', capability: 'Burst window (ms)', A: 'adv: Settings', B: 'adv: Settings', C: 'adv: Settings' },
  // Insights
  { id: 'I1', group: 'Insights', capability: 'KPIs, top scored, next actions, coverage', A: 'gone as a place: counts in Photos, next actions in Activity, top in Rediscover', B: 'gone: counts in filter bar, top in Rediscover view', C: 'gone: Home is the next-action surface' },
  // Identity
  { id: 'D1', group: 'Rediscover', capability: 'Your style (Mirror)', A: 'Rediscover → Your style', B: 'Grid view "Your style"', C: 'Request "Understand my style"' },
  { id: 'D2', group: 'Rediscover', capability: 'Worth showing (Advisor)', A: 'Rediscover → Worth showing', B: 'Grid view "Worth showing"', C: 'Request "Find work worth showing"' },
  // Write-back
  { id: 'W1', group: 'Lightroom marks', capability: 'Write-back switches and copy', A: 'Asked at first write; Settings → Lightroom marks', B: 'Asked at first write; Archive menu', C: 'Asked in the request review step; Settings' },
  { id: 'W2', group: 'Lightroom marks', capability: 'Protections (manual marks, kept by you)', A: 'Sheet → Lightroom', B: 'Sheet → Lightroom', C: 'Sheet → Lightroom' },
  // App
  { id: 'A1', group: 'App', capability: 'Port, version, updates, delete data', A: 'Settings', B: 'Settings (menu)', C: 'Settings (menu)' },
  { id: 'A2', group: 'App', capability: 'Theme', A: 'Sidebar footer', B: 'Top bar', C: 'Top bar' },
  // Outside
  { id: 'X1', group: 'Outside the UI', capability: 'CLI', A: 'Unchanged', B: 'Unchanged', C: 'Unchanged' },
  { id: 'X2', group: 'Outside the UI', capability: 'Retired features', A: 'gone (redirects kept)', B: 'gone (redirects kept)', C: 'gone (redirects kept)' },
]
