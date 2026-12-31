// App
export const APP_TITLE = 'Fixer'

/** A count with its noun, grouped by thousands: "1 photo", "42,947 photos". */
export const countOf = (n: number, one: string, many: string): string =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

// Navigation
export const NAV_HOME = 'Home'
export const NAV_PHOTOS = 'Photos'
export const NAV_REDISCOVER = 'Rediscover'
export const REDISCOVER_ROUTE = '/rediscover'
export const NAV_SETTINGS = 'Settings'
export const NAV_AI_HELPERS = 'AI helpers'

// Module navigation (ADR-0024): four pipeline modules over a constant Library.
export const NAV_CULL = 'Cull'
export const NAV_DECIDE = 'Decide'
export const NAV_DESCRIBE = 'Describe'
export const NAV_DELIVER = 'Deliver'
export const NAV_LIBRARY = 'Library'
export const CULL_ROUTE = '/cull'
export const DECIDE_ROUTE = '/decide'
export const DESCRIBE_ROUTE = '/describe'
export const DELIVER_ROUTE = '/deliver'

// Module pages (ADR-0024): one entry per pipeline module.
export const CULL_PAGE_LEAD =
  'The local, offline quality layer. Select photos and run Cull to score them, cut blurred shots, group duplicates and pick the keepers.'

// Cull quality pass — buckets, the gallery's filter/badges and the run panel (ADR-0024 Cull module).
export const CULL_FILTER_BUCKET = 'Cull pick'
export const CULL_BUCKET_ALL = 'Any'
export const CULL_BUCKET_SELECTED = 'Selected'
export const CULL_BUCKET_HIGHLIGHTS = 'Highlights'
export const CULL_BUCKET_MAYBE = 'Maybe'
export const CULL_BUCKET_DUPLICATES = 'Duplicates'
export const CULL_BUCKET_BLURRED = 'Blurred'
export const CULL_BUCKET_CLOSED_EYES = 'Closed eyes'
export const CULL_BUCKET_UNRATED = 'Unrated'
export const CULL_BUCKET_SOFT = 'Soft'
export const CULL_BUCKET_DUPLICATE_RANK = (rank: number, size: number) => `#${rank} of ${size}`
export const CULL_BUCKET_SCORE = (score: number) => `${score.toFixed(1)}`
export const CULL_SETTINGS_PANEL = 'Cull settings'
export const CULL_MODE_LABEL = 'Cull mode'
export const CULL_MODE_AUTO = 'Automated'
export const CULL_MODE_ASSISTED = 'Assisted'
export const CULL_MODE_MANUAL = 'Manual'
export const CULL_MODE_ASSISTED_HINT =
  'Flags blurred, highlighted, closed-eye and duplicate photos; you choose every keeper.'
export const CULL_MODE_MANUAL_HINT =
  'Measures scores, blur cuts and duplicate stacks, but applies no picks, stars or labels.'
export const CULL_CATEGORY_LABEL = 'Shoot category'
export const CULL_CATEGORY_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'weddings', label: 'Weddings' },
  { value: 'engagements', label: 'Engagements' },
  { value: 'portrait_headshots', label: 'Portrait / Headshots' },
  { value: 'family_portraits', label: 'Family Portraits' },
  { value: 'boudoir_photography', label: 'Boudoir' },
  { value: 'sports_photography', label: 'Sports' },
  { value: 'school_portraits', label: 'School Portraits' },
  { value: 'school_events', label: 'School Events' },
  { value: 'newborn_photography', label: 'Newborn' },
  { value: 'other', label: 'Other' },
]
export const CULL_TARGET_LABEL = 'Cull to target'
export const CULL_TARGET_HINT = (pct: number) =>
  `Keeps the best ${pct}% of eligible frames, one best frame per duplicate stack.`
export const CULL_THRESHOLD_LABEL = 'Strictness'
export const CULL_THRESHOLD_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'extreme', label: 'Extreme (strictest)' },
  { value: 'few', label: 'Few selects' },
  { value: 'standard', label: 'Standard' },
  { value: 'more', label: 'More selects' },
]
export const CULL_SETTINGS_SAVE_ERROR = 'Could not save the Cull settings.'
export const CULL_QUALITY_PANEL = 'Cull picks'
export const CULL_QUALITY_RUN_ACTION = (n: number) => `Cull ${n.toLocaleString('en-US')} selected`
export const CULL_QUALITY_RUN_ASSISTED = (n: number) =>
  `Analyze flags for ${n.toLocaleString('en-US')} selected`
export const CULL_QUALITY_RUN_ALL = (n: number) => `Cull all ${n.toLocaleString('en-US')} photos`
export const CULL_QUALITY_RUN_ASSISTED_ALL = (n: number) =>
  `Analyze flags for all ${n.toLocaleString('en-US')} photos`
export const CATALOG_SELECT_PAGE = 'Select all on this page'
export const CATALOG_SELECT_ALL = (n: number) => `Select all ${n.toLocaleString('en-US')} photos`
export const CATALOG_SELECT_ALL_ACTIVE = (n: number) =>
  `All ${n.toLocaleString('en-US')} photos matching the current view are selected`
export const CATALOG_SELECT_ALL_CLEAR = 'Clear selection'
export const CULL_QUALITY_RUN_MANUAL = 'Manual mode — no picks'
export const CULL_QUALITY_RUN_SELECT_FIRST = 'Select photos to cull'
export const CULL_QUALITY_RUN_QUEUED = 'Cull queued — watch Activity.'
export const CULL_QUALITY_NO_RUN = 'No Cull run yet. Select photos and run Cull.'
export const CULL_QUALITY_LAST_RUN = (total: number) => `Last run: ${total.toLocaleString('en-US')} photos checked`
export const CULL_QUALITY_LAST_RUN_SELECTED = (selected: number, total: number) =>
  `Last run: ${selected.toLocaleString('en-US')}/${total.toLocaleString('en-US')} selected`
export const CULL_QUALITY_CUTS = (blur: number, soft: number) => `Blur under ${blur.toFixed(1)} · soft under ${soft.toFixed(1)}`
export const CULL_QUALITY_DUPLICATES = (groups: number) => `Duplicate groups: ${groups}`
export const CULL_RESULT_NO_PICK = 'Checked — no pick made'
export const CULL_RESULT_NOT_CHECKED = 'Cull has not checked this photo yet.'
export const CULL_RESULT_WHY = 'Why this result'
export const CULL_RESULT_RATING = 'Stars'
export const CULL_RESULT_LABEL = 'Color label'
export const CULL_RESULT_CHECKED_AT = (when: string) => `Cull checked this photo ${when}.`

// Decide module — the culling controls the prototype puts in the left panel (ADR-0024).
export const DECIDE_PANEL_PROFILE = 'Decide profile'
export const DECIDE_PANEL_PROFILE_ANSWERS = 'Profile answers'
export const DECIDE_PANEL_PROFILE_SUB = 'questions + rule'
export const DECIDE_PANEL_FILTER_RULE = 'Filter with the rule'
export const DECIDE_PANEL_FORECAST = 'Score forecast'
export const DECIDE_PANEL_FORECAST_SUB = 'P(score ≥ 8)'
export const DECIDE_PANEL_THRESHOLD = 'Threshold'
export const DECIDE_PANEL_VERDICTS = 'Verdicts'
export const DECIDE_PANEL_VERDICT = (n: number, label: string) => `${label} · ${n}`
export const DECIDE_REDECIDE_ACTION = 'Re-decide'
export const DECIDE_REDECIDE_QUEUED = 'Re-decide queued — watch Activity.'
export const DECIDE_PANEL_PASSED = 'Passed'
export const DECIDE_PANEL_SET_ASIDE = 'Set aside'
export const DECIDE_PANEL_CULL = 'Cull'
export const DECIDE_PANEL_CULL_PICK = 'Only what Cull picked'
export const DECIDE_PANEL_CULL_PICK_SUB = 'set aside what Cull left out'
export const DECIDE_PANEL_PENDING = 'Pending'

// Describe module — the heavy-model controls the prototype puts in the left panel (ADR-0024).
export const DESCRIBE_PANEL_MODEL = 'Heavy model'
export const DESCRIBE_PANEL_MODEL_HINT = 'Runs only on photos that passed.'
export const DESCRIBE_PANEL_DESCRIPTION = 'Description'
export const DESCRIBE_PANEL_SCORE = 'AI score'
export const DESCRIBE_PANEL_PERSPECTIVES = 'Perspectives'
export const DESCRIBE_RUN_ACTION = 'Describe photos'

// Deliver module — the write-back controls the prototype puts in the side panel (ADR-0024).
export const DELIVER_PANEL_WRITE_TITLE = 'Write to Lightroom'
export const DELIVER_PANEL_HINT = 'Only with your confirmation.'
export const DELIVER_PANEL_STARS = 'Stars from strong dimensions'
export const DELIVER_PANEL_REJECT = 'Reject where set aside'
export const DELIVER_PANEL_WHAT = 'What would be written'
export const DELIVER_PANEL_WHAT_EMPTY = 'Nothing yet — decide which photos pass first.'
export const DELIVER_PANEL_WHAT_HINT = (stars: number, reject: number) =>
  `${stars} photo${stars === 1 ? '' : 's'} get stars · ${reject} get the reject`
export const DELIVER_PANEL_WRITE_ACTION = 'Write to Lightroom…'
export const DECIDE_PAGE_LEAD =
  'The System One Decide layer: every photo is filtered, passed, or still pending, from the Decide profile and the Score forecast.'
export const DESCRIBE_PAGE_LEAD =
  'Description and AI score. Each photo keeps its model and score; Review and start runs them over many at once.'
export const DELIVER_PAGE_LEAD =
  'Write stars and the reject to Lightroom Classic — always after a preview, never on its own.'

// Tab labels
export const TAB_CATALOG = 'Catalog'
export const TAB_PERSPECTIVES = 'Perspectives'
export const TAB_CATALOG_CACHE = 'Catalog Cache'
export const TAB_SETTINGS = 'Settings'

/** Processing — Perspectives tab subtitle (D-10 / SCORE-06). */
export const NAV_PERSPECTIVES_HELP =
  'Edit critique rubrics in the library database. Reset reloads the markdown file from prompts/perspectives for the selected slug.'

// Placeholders
export const PLACEHOLDER_COMING_SOON = 'Coming soon...'
export const PLACEHOLDER_CATALOG_VIEW = 'Catalog image view coming soon'

// Badge labels (for variant prop values, not display strings)
export const BADGE_MATCHED = 'Matched'
export const BADGE_DESCRIBED = 'Described'
export const BADGE_PROCESSED = 'Processed'

// Date display
export const DATE_NO_DATE = 'No date'
export const DATE_ESTIMATED_SUFFIX = '(est.)'

// Image details
export const IMAGE_DETAILS_DESCRIPTIVE_TECHNICAL = 'Descriptive & technical'
export const IMAGE_DETAILS_PERSPECTIVE_ANALYSIS = 'Perspective analysis'
export const IMAGE_DETAILS_TAB_DECISION = 'Decision'
export const IMAGE_DETAILS_TAB_AI = 'AI'
export const IMAGE_DETAILS_TAB_LIGHTROOM = 'Lightroom'
export const IMAGE_DETAILS_TAB_XMP = 'XMP'
export const IMAGE_DETAILS_TAB_FILE = 'File'
export const IMAGE_DETAILS_TAB_STACK = (n: number) => `Stack · ${n}`
export const IMAGE_DETAILS_FILE = 'File'
export const IMAGE_DETAILS_POSTED = 'Posted'
export const IMAGE_DETAILS_YES = 'Yes'
export const IMAGE_DETAILS_NO = 'No'
export const IMAGE_DETAILS_MODEL = 'Model'
export const IMAGE_DETAILS_MODEL_DEFAULT = 'Default model'
export const IMAGE_DETAILS_GENERATING_DESCRIPTION = 'Generating description…'
export const IMAGE_DETAILS_GENERATE_DESCRIPTION = (exists: boolean) =>
  exists ? 'Regenerate description' : 'Generate description'
export const IMAGE_DETAILS_GENERATE_SCORES = (exists: boolean) =>
  exists ? 'Regenerate scores' : 'Generate scores'
export const IMAGE_DETAILS_PROFILE_READINGS = 'Profile readings'
export const IMAGE_DETAILS_STACK_REPRESENTATIVE = 'Representative'
export const IMAGE_DETAILS_STACK_SELECTED = (name: string) => `Selected: ${name}`
export const IMAGE_DETAILS_STACK_MEMBER_ARIA = (name: string) => `Select ${name}`

// Catalog image modal — critique scores (phase 06-03)
export const SECTION_IMAGE_SCORES = 'Critique scores'
export const ACTION_RUN_SCORING = 'Run scoring'
export const SCORES_LOADING = 'Loading scores…'
export const ACTION_SCORING_IN_PROGRESS = 'Scoring…'
export const LABEL_SCORES_PERSPECTIVES = 'Perspectives'
export const SCORES_LOADING_PERSPECTIVES = 'Loading perspectives…'
export const SCORES_FORCE_SAME_RUBRIC = 'Force re-score same rubric revision'
export const SCORES_EMPTY_HINT =
  'No critique scores for this image yet. Run scoring from the button below or use Review and start to score many photos.'
export const SCORES_VERSION_HISTORY = 'Version history'
export const SCORES_LOADING_HISTORY = 'Loading history…'
export const SCORES_NO_PRIOR_VERSIONS = 'No prior versions.'
export const SCORES_OUTPUT_REPAIRED = 'Output was repaired before save'
export const SCORES_NO_ACTIVE_PERSPECTIVES =
  'No active perspectives to score. Add perspectives in Criteria.'
export const SCORES_FAILED_GENERIC = 'Scoring failed'
export const LABEL_FOLDER = 'Folder'
export const LABEL_SOURCE = 'Source'
export const LABEL_DATE = 'Date'
export const LABEL_IMAGE_HASH_DISPLAY = 'Image Hash'
export const LABEL_TITLE = 'Title'
export const LABEL_PATH = 'Path'
export const LABEL_DIMENSIONS = 'Dimensions'
export const LABEL_CAPTION = 'Caption'
export const LABEL_COPYRIGHT = 'Copyright'
export const LABEL_KEYWORDS = 'Keywords'

// Status Display
export const STATUS_LABELS: Record<string, string> = {
  pending: 'Queued',
  running: 'Running',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
}

export const ERROR_SEVERITY_LABELS: Record<string, string> = {
  warning: 'Warning',
  error: 'Error',
  critical: 'Critical',
}

// Generic Messages
export const MSG_LOADING = 'Loading...'
export const MSG_UNKNOWN_ERROR = 'Unknown error'
export const MSG_NO_JOBS = 'No jobs found. Start a job to see it here.'
export const MSG_CONNECTED = 'Connected'
export const MSG_DISCONNECTED = 'Disconnected'
export const BACKEND_DISCONNECTED_BANNER_TITLE = 'Backend unreachable'
export const BACKEND_DISCONNECTED_BANNER_BODY =
  'Lost connection to the server. New data may not load until the backend responds again. The app will keep retrying in the background.'
export const BACKEND_BUSY_BANNER_TITLE = 'Backend busy'
export const BACKEND_BUSY_BANNER_BODY =
  'A background job is keeping the server busy. Pages may load slowly — cancel the job from Activity if you need the API back sooner. The app will keep retrying.'
export const MSG_ERROR_PREFIX = 'Error:'

// Generic Labels
export const LABEL_ID = 'ID:'
export const LABEL_TYPE = 'Type:'
export const LABEL_STATUS = 'Status:'
export const LABEL_CREATED = 'Created:'
export const LABEL_CONFIGURATION = 'Configuration'
export const LABEL_IMAGES = 'images'
export const LABEL_MATCHES = 'matches'
export const LABEL_DAYS = 'days'
export const LABEL_MB = 'MB'
export const LABEL_CACHED = 'cached'
export const LABEL_MODEL = 'model:'
export const LABEL_SCORE = 'score:'

// Dashboard / Insights home (KPI labels shared with legacy dashboard copy)
export const DASHBOARD_CATALOG_IMAGES = 'Catalog Images'
export const DASHBOARD_MATCHES = 'Matches Found'
export const DASHBOARD_RECENT_JOBS = 'Recent Jobs'
export const DASHBOARD_NO_JOBS = 'No recent jobs'
export const DASHBOARD_TOTAL_CATALOG = 'Total Catalog Images'
export const DASHBOARD_MISSING = 'Missing'

// Home
export const INSIGHTS_PAGE_TITLE = 'Home'
export const INSIGHTS_PAGE_SUBTITLE =
  'Actionable catalog signals — top highlights, next steps, and shortcuts to Rediscover and Criteria.'
export const INSIGHTS_SECTION_SCORES = 'Scores & style'
export const INSIGHTS_SECTION_NEXT_ACTIONS = 'Next actions'
export const INSIGHTS_SECTION_PERSPECTIVE_COVERAGE = 'Perspective coverage'
export const INSIGHTS_SECTION_EXPLORE = 'Explore'
export const INSIGHTS_FOOTER_TIMEZONE =
  'Timestamps on catalog images follow Lightroom Classic capture metadata where available.'
export const INSIGHTS_FOOTER_TIMEZONE_FOLDER =
  "Timestamps follow each file's capture date, else its modification date."
export const INSIGHTS_QUICK_REDISCOVER_TITLE = 'Rediscover'
export const INSIGHTS_QUICK_REDISCOVER_DESC =
  'Strong photos you haven’t posted, and what your best photos have in common.'
export const INSIGHTS_QUICK_CRITERIA_TITLE = 'Criteria'
export const INSIGHTS_QUICK_CRITERIA_DESC = 'Decide profiles, the Forecast and perspectives, with every version kept.'
export const INSIGHTS_KPI_CATALOG_DESC = 'Lightroom Classic catalog entries'
export const INSIGHTS_KPI_CATALOG_DESC_FOLDER = 'Photos in the folder'
export const CATALOG_FILTER_LABEL_MIN_SCORE_ACTIVE = 'Min score (any active perspective)'
export const INSIGHTS_KPI_SCORING_9_PLUS = 'Scoring 9+'
export const INSIGHTS_KPI_SCORING_9_PLUS_DESC = 'Best on an active perspective'
export const INSIGHTS_KPI_BURST_STACKS = 'Burst stacks to cull'
export const INSIGHTS_KPI_BURST_STACKS_DESC = 'Pick a keeper, reject the rest'
export const INSIGHTS_KPI_UNSCORED_ACTIVE = 'Unscored on active perspectives'
export const INSIGHTS_KPI_UNSCORED_ACTIVE_DESC = 'Missing at least one active lens'
export const INSIGHTS_ACTION_CULL_BURST = 'Cull a burst stack'
export const INSIGHTS_ACTION_CULL_BURST_DESC =
  'Stacks grouped by capture time. Open a representative, pick the keeper, reject the rest.'
export const INSIGHTS_ACTION_CONFIRM_STACKS = 'Stacks to confirm'
export const INSIGHTS_ACTION_CONFIRM_STACKS_DESC =
  'Visual matches that capture time missed — review pairs and confirm or reject.'
export const INSIGHTS_ACTION_FRAME_SUBSTANCE = 'Flagged frames'
export const INSIGHTS_ACTION_FRAME_SUBSTANCE_DESC =
  'Void or illegible frames withheld from ranking (net of overrides).'
export const INSIGHTS_ACTION_FRAME_SUBSTANCE_BREACH =
  'Latest detector run breached blast-radius guard'
const FRAME_UNJUDGED_REASONS: Record<string, string> = {
  never_judged: 'not checked yet',
  no_cache_row: 'no preview yet',
  cache_file_missing: 'preview file missing',
  oversized_sentinel: 'too large to preview',
  decode_failed: 'preview could not be read',
}
export const FRAME_UNJUDGED_REASON = (reason: string) => FRAME_UNJUDGED_REASONS[reason] ?? 'reason not recorded'
export const INSIGHTS_LINK_CONFIRM_STACKS = '/stacks/confirm'
export const STACK_SUGGESTIONS_PAGE_TITLE = 'Stacks to confirm'
export const STACK_SUGGESTIONS_PAGE_SUBTITLE =
  'Catalog similarity found images that belong together but were never grouped by capture time.'
export const STACK_SUGGESTIONS_EMPTY =
  'No pending stack suggestions. Run catalog similarity from Settings → Catalog cache when new images are embedded.'
export const STACK_SUGGESTIONS_ACCEPT = 'Confirm stack'
export const STACK_SUGGESTIONS_REJECT = 'Reject'
export const STACK_SUGGESTIONS_TIME_GAP_SECONDS = (seconds: number) =>
  seconds < 60 ? `${seconds}s apart` : `${Math.round(seconds / 60)}m apart`

// First-run setup (Insights catalog import)
export const FIRST_RUN_WELCOME_TITLE = 'Welcome to Fixer'
export const FIRST_RUN_WELCOME_SUBTITLE =
  'Fixer works on a folder of photos or a Lightroom Classic catalog. Two steps and your photos are here.'
export const FIRST_RUN_STEP_CATALOG_TITLE = 'Choose where your photos are'
export const FIRST_RUN_FOLDER_CARD_TITLE = 'A folder of photos'
export const FIRST_RUN_FOLDER_CARD_BODY =
  'Any folder on this Mac or a drive. Fixer looks in every folder inside and reads the pixels and EXIF.'
export const FIRST_RUN_LRCAT_CARD_TITLE = 'A Lightroom Classic catalog'
export const FIRST_RUN_LRCAT_CARD_BODY =
  'The .lrcat file, usually in Pictures › Lightroom. Brings ratings, picks and keywords too.'
export const FIRST_RUN_CHOOSE_FOLDER = 'Choose folder…'
export const FIRST_RUN_CHOOSE_LRCAT = 'Choose .lrcat…'
export const FIRST_RUN_MANUAL_PATH_DISCLOSURE = 'Enter a path manually'
export const FIRST_RUN_MANUAL_PATH_LABEL = 'Folder or catalog path'
export const SETTINGS_CATALOG_MANUAL_PATH_HINT =
  'A path on the Mac running Fixer. In Finder, ⌥⌘C copies it.'
export const FIRST_RUN_REMOTE_CATALOG_HINT =
  'Only on the Mac running Fixer. Open Fixer there to choose a folder or a Lightroom catalog; from here you can browse what has been imported.'
export const SETTINGS_CATALOG_REMOTE_HINT =
  'The catalog is chosen on the Mac running Fixer.'
export const FIRST_RUN_USE_PATH = 'Use this path'
export const FIRST_RUN_KIND_FOLDER = 'Folder'
export const FIRST_RUN_KIND_LRCAT = 'Lightroom catalog'
export const FIRST_RUN_FOLDER_STATS = (photos: number, folders: number) =>
  `${countOf(photos, 'photo', 'photos')} in ${countOf(folders, 'folder', 'folders')}`
export const FIRST_RUN_LRCAT_STATS = (photos: number) =>
  `${countOf(photos, 'photo', 'photos')} in the catalog`
export const FIRST_RUN_CHANGE_CATALOG = 'Change…'
export const FIRST_RUN_STEP_IMPORT_TITLE = 'Import it'
export const FIRST_RUN_STEP_IMPORT_HINT_FOLDER =
  'Reads every photo in the folder and the folders inside it, then prepares them for Decide. Large folders take a while.'
export const FIRST_RUN_STEP_IMPORT_HINT_LRCAT =
  'Reads your photos, then prepares them for Decide. Large catalogs take a while.'
export const FIRST_RUN_IMPORT_PHOTOS = (count: number) =>
  `Import ${countOf(count, 'photo', 'photos')}`
export const FIRST_RUN_IMPORT_WHILE_BUSY = 'Importing…'
export const FIRST_RUN_IMPORT_KEEP_USING = 'You can keep using Fixer, or quit it: preparation picks up where it stopped.'
export const FIRST_RUN_STAGE_READ_FOLDER = 'Reading the folder'
export const FIRST_RUN_STAGE_READ_CATALOG = 'Reading the catalog'
export const FIRST_RUN_STAGE_EMBEDDINGS = 'Preparing previews and image features'
export const FIRST_RUN_STAGE_BURST_STACKS = 'Finding bursts'
export const FIRST_RUN_STAGE_NEAR_DUPLICATES = 'Grouping near-duplicates'
/** What the photographer can already do while each preparation step runs. */
export const FIRST_RUN_STAGE_NOW_POSSIBLE = {
  sync: 'Your photos appear in Photos when this step finishes.',
  embed: 'Your photos are in Photos; previews fill in as they are made.',
  stack: 'Your photos and previews are ready. Next, each burst shows as one photo.',
  similarity: 'Bursts are stacked. Next, near-duplicates are grouped so you can compare them.',
} as const
export const FIRST_RUN_IMPORT_RESUMED =
  'Fixer was closed while preparing your photos. Preparation is continuing from where it stopped; nothing done so far is lost.'
export const FIRST_RUN_IMPORT_RESUMED_DISMISS = 'OK'
export const FIRST_RUN_SOURCE_MISSING_TITLE = 'Import it — waiting for your photos'
export const FIRST_RUN_SOURCE_MISSING = (path: string) => `Fixer can't find ${path}.`
export const FIRST_RUN_SOURCE_MISSING_HINT =
  'Is the drive or NAS connected? Nothing done so far is lost, and photos already read stay in Photos.'
export const FIRST_RUN_SOURCE_RETRY = 'Retry'
export const FIRST_RUN_SOURCE_CHOOSE_ANOTHER = 'Choose another location…'
export const FIRST_RUN_LIBRARY_EMPTY_TITLE = 'Your library is empty'
export const FIRST_RUN_GO_TO_SETUP = 'Go to setup'
export const FIRST_RUN_PHOTOS_EMPTY_HINT =
  'Choose a folder or your Lightroom Classic catalog to browse your photos.'
export const FIRST_RUN_REDISCOVER_EMPTY_HINT =
  'Rediscover is built from scores on your photos. Start by choosing where your photos are.'
export const FIRST_RUN_READING_CATALOG =
  'Reading your photos… they appear here when that step finishes.'
export const FIRST_RUN_IMPORT_STILL_RUNNING = 'Import still running —'
export const FIRST_RUN_SEE_PROGRESS = 'see progress'
export const FIRST_RUN_SETUP_ROUTE = '/'
export const FIRST_RUN_STEP_IMPORT_STOPPED = 'Import it — stopped'
export const FIRST_RUN_RETRY_IMPORT = 'Retry import'
export const FIRST_RUN_SEE_JOB_LOG = 'See it in Activity'
export const FIRST_RUN_PHOTOS_KEPT_IN_PHOTOS = (count: number) =>
  count === 1
    ? 'Your 1 photo was read and is in Photos.'
    : `Your ${count.toLocaleString('en-US')} photos were read and are in Photos.`

export const CLIP_CONFIRM_TITLE_IMPORT = 'Before you import'
export const CLIP_CONFIRM_TITLE_JOB = 'Download image model'
export const CLIP_CONFIRM_CANCEL = 'Cancel'
export const CLIP_CONFIRM_DOWNLOAD_IMPORT = 'Download and import'
export const CLIP_CONFIRM_DOWNLOAD_START = 'Download and start'
export const CLIP_CONFIRM_CREDIT =
  'Fixer downloads CLIP ViT-B/32 (OpenAI, MIT license) from Hugging Face.'
export const CLIP_CONFIRM_IMPORT_READS_CATALOG =
  'Fixer reads your catalog. Your photos stay where they are.'
export const CLIP_CONFIRM_IMPORT_DOWNLOADS_MODEL =
  'The first import downloads an image model from huggingface.co — about 350 MB, once.'
export const CLIP_CONFIRM_IMPORT_NEEDS_INTERNET = 'That step needs an internet connection.'
export const CLIP_CONFIRM_JOB_IF_EMBED =
  'If there are photos to embed, this downloads an image model from huggingface.co — about 350 MB, once.'
export const CLIP_CONFIRM_JOB_NEEDS_INTERNET = 'That step needs an internet connection.'
export const INSIGHTS_ACTION_FINISH_PASS = 'Not scored yet'
export const INSIGHTS_ACTION_FINISH_PASS_DESC = 'Photos with no score yet, described or not. Score them from Review and start.'
export const INSIGHTS_COVERAGE_INACTIVE = 'Inactive'
export const INSIGHTS_LINK_CATALOG = '/decide'
export const INSIGHTS_LINK_SCORING_9_PLUS = '/decide?min_score_on_active=9'
export const INSIGHTS_LINK_BURST_STACKS = '/decide?burst_stack=true'
export const INSIGHTS_LINK_FRAME_SUBSTANCE_FLAGGED = '/decide?flagged=true'
export const INSIGHTS_LINK_SCORE_JOB = '/review-and-start'

// Actions
export const ACTION_CANCEL = 'Cancel'
export const ACTION_CANCELLING = 'Cancelling...'

export const MSG_FAILED_START_JOB = 'Failed to start job'

// API
export const API_DEFAULT_URL = '/api'
export const WS_DEFAULT_URL = ''

// Messages
export const MSG_NO_EXIF_DATA = 'No EXIF data available'
export const MSG_CLICK_FOR_DETAILS = 'Click for details'
export const MSG_PAGE_OF = 'Page {current} of {total}'
export const MSG_SHOWING_RANGE = 'Showing {start}-{end} of {total}'

/** Shared summary phrasing for paginated grids ("Showing 50 of 12,345 images"). */
export function msgShowingOf(shown: number, total: number, noun = 'items'): string {
  return `Showing ${shown.toLocaleString()} of ${total.toLocaleString()} ${noun}`
}

// Modal
export const MODAL_TITLE_IMAGE_DETAILS = 'Image Details'
export const MODAL_CLOSE = 'Close'

// Metadata Sections
export const META_SECTION_BASIC_INFO = 'Basic Information'
export const META_SECTION_IMAGE_ANALYSIS = 'Image Analysis'
export const META_SECTION_EXIF_DATA = 'EXIF Data'
export const META_SECTION_CAPTION = 'Caption'
export const META_SECTION_FILE_LOCATION = 'File Location'

// Metadata Labels
export const LABEL_FILENAME = 'Filename'
export const LABEL_MEDIA_KEY = 'Media Key'
export const LABEL_SOURCE_FOLDER = 'Source Folder'
export const LABEL_DATE_FOLDER = 'Date Folder'
export const LABEL_ADDED = 'Added'
export const LABEL_VISUAL_HASH = 'Visual Hash (pHash)'
export const LABEL_GPS_COORDINATES = 'GPS Coordinates'
export const LABEL_DATE_TAKEN = 'Date Taken'
export const LABEL_CAMERA = 'Camera'
export const LABEL_LENS = 'Lens'
export const LABEL_ISO = 'ISO'
export const LABEL_APERTURE = 'Aperture'
export const LABEL_SHUTTER_SPEED = 'Shutter Speed'

// Hash explanation
export const HASH_EXPLANATION = 'This hash is used to detect visually identical images across your collection.'

// Pagination
export const PAGINATION_PREVIOUS = '← Previous'
export const PAGINATION_NEXT = 'Next →'

// Filters
export const FILTER_ALL_DATES = 'All dates'
export const FILTER_CLEAR = 'Clear'

/** FilterBar — primary reset (D-17); Catalog migration uses this label. */
export const FILTER_CLEAR_ALL = 'Clear all'

/** aria-label for per-chip remove control (D-16). */
export const FILTER_CHIP_REMOVE_ARIA = (filterLabel: string) => `Remove ${filterLabel} filter`

// Catalog tab — filters (extracted from CatalogTab.tsx during plan 04-04 migration)
export const CATALOG_FILTER_LABEL_STATUS = 'Status'
export const CATALOG_FILTER_LABEL_ANALYZED = 'Analyzed'
export const CATALOG_FILTER_LABEL_MONTH = 'Month'
export const CATALOG_FILTER_LABEL_KEYWORD = 'Keyword'
export const CATALOG_FILTER_LABEL_MIN_RATING = 'Min rating'
export const CATALOG_FILTER_LABEL_FROM = 'From'
export const CATALOG_FILTER_LABEL_TO = 'To'
export const CATALOG_FILTER_LABEL_DATE_RANGE = 'Date'
export const CATALOG_FILTER_LABEL_COLOR = 'Color label'
export const CATALOG_FILTER_LABEL_SCORE_PERSPECTIVE = 'Score perspective'
export const CATALOG_FILTER_LABEL_MIN_SCORE = 'Min score'
export const CATALOG_FILTER_LABEL_SORT_SCORE = 'Sort by score'
export const FILTER_LABEL_SORT_DATE = 'Sort by date'
export const FILTER_SORT_DATE_NONE = 'None'
export const FILTER_SORT_DATE_NEWEST = 'Newest first'
export const FILTER_SORT_RANKED = 'Ranked, as in Rediscover'
export const FILTER_SORT_DATE_OLDEST = 'Oldest first'

export const CATALOG_FILTER_POSTED_ALL = 'All Images'
export const CATALOG_FILTER_PRESENCE_ALL = 'All'
export const CATALOG_FILTER_POSTED = 'Posted'
export const CATALOG_FILTER_NOT_POSTED = 'Not Posted'

export const IMAGE_DETAIL_POSTED_LABEL = 'Mark as posted'
export const IMAGE_DETAIL_POSTED_ARIA = 'Mark whether this photo has been posted'

export const CATALOG_FILTER_ANALYZED_ALL = 'All'
export const CATALOG_FILTER_ANALYZED_ONLY = 'Analyzed only'
export const CATALOG_FILTER_NOT_ANALYZED = 'Not analyzed'

export const CATALOG_FILTER_LABEL_FILE = 'File'
export const CATALOG_FILTER_LABEL_CATALOG = 'Catalog'
export const CATALOG_FILTER_FILE_PRESENT = 'Present'
export const CATALOG_FILTER_FILE_MISSING = 'Missing'
export const CATALOG_FILTER_CATALOG_IN = 'In catalog'
export const CATALOG_FILTER_CATALOG_REMOVED = 'Removed'
export const CATALOG_CHIP_FILE_MISSING = 'File missing'
export const CATALOG_CHIP_NOT_IN_CATALOG = 'Not in catalog'
export const CATALOG_CHIP_REJECTED = '✕ Rejected'

export const CATALOG_MIN_RATING_EMPTY_INTRO = (min: number) =>
  `No photo has ${min}★ or more. No photo in this catalog has a rating yet: ratings come from `
export const CATALOG_MIN_RATING_EMPTY_SOURCE_FOLDER =
  "each file's .xmp or its embedded XMP."
export const CATALOG_MIN_RATING_EMPTY_SOURCE_LIGHTROOM = 'Lightroom Classic.'
export const CATALOG_MIN_RATING_CLEAR = 'Clear Min rating'
export const FILE_MISSING_STATUS_TITLE = 'File missing'
export const FILE_MISSING_STATUS_BODY = (path: string, since: string) =>
  `Not found at ${path} since ${since}. If the file comes back, or turns up moved with the same size and capture time, it is this photo again. Its descriptions, scores and Decide decisions are kept.`
export const LR_MISSING_STATUS_TITLE = 'Not in the catalog'
export const LR_MISSING_STATUS_BODY = (since: string) =>
  `Removed from the Lightroom Classic catalog since ${since}. Its descriptions, scores and Decide decisions are kept.`

export const CATALOG_FILTER_MIN_RATING_ANY = 'Any'
export const CATALOG_FILTER_SCORE_ANY = 'Any'
export const CATALOG_FILTER_SORT_NONE = 'None'
export const CATALOG_FILTER_SORT_HIGH_LOW = 'High → Low'
export const CATALOG_FILTER_SORT_LOW_HIGH = 'Low → High'

export const CATALOG_FILTER_KEYWORD_PLACEHOLDER = 'Search…'
export const CATALOG_FILTER_KEYWORD_ARIA = 'Keyword search'
export const FILTER_DESCRIPTION_SEARCH_LABEL = 'Description search'
export const FILTER_DESCRIPTION_SEARCH_PLACEHOLDER = 'Search AI description…'
export const FILTER_DESCRIPTION_SEARCH_ARIA =
  'Search AI-generated description (summary and subjects), not Lightroom Classic keywords'
export const FILTER_DESCRIPTION_SEARCH_ARIA_FOLDER =
  'Search AI-generated description (summary and subjects), not the keywords in your files'
export const CATALOG_FILTER_COLOR_PLACEHOLDER = 'e.g. Red'
export const CATALOG_FILTER_COLOR_ARIA = 'Color label'

export const CATALOG_FILTER_LABEL_FRAME_SUBSTANCE = 'Flagged frames'
export const CATALOG_FILTER_FRAME_SUBSTANCE_ONLY = 'Flagged only'

export const FRAME_SUBSTANCE_LABEL = 'Frame substance'
export const FRAME_SUBSTANCE_NO_RUN = 'Not judged yet — no detection run has recorded a verdict for this image.'
export const FRAME_SUBSTANCE_MOUNT_SHARE =
  'Preview unavailable — mount the share and re-run frame substance detection.'
export const FRAME_SUBSTANCE_DECODE_FAILED =
  'Preview could not be decoded — this file is broken and will not fix itself.'
export const FRAME_SUBSTANCE_OK = 'Judged OK by the pixel detector.'
// Deliberately not the OK message: an unknown verdict means the detector
// could not read the image, which is not the same as reading it and
// finding it fine.
export const FRAME_SUBSTANCE_UNKNOWN_UNSPECIFIED =
  'Not judged — the detector could not read this image, for a reason it did not record.'
export const FRAME_SUBSTANCE_PIXEL_VOID = 'Pixel detector: void frame (Tier A — excluded from scoring).'
export const FRAME_SUBSTANCE_PIXEL_ILLEGIBLE =
  'Pixel detector: illegible frame (Tier B — ranked with existing scores).'
export const FRAME_SUBSTANCE_STALE =
  'This verdict was judged against an older preview. Re-run detection to refresh it.'
export const FRAME_SUBSTANCE_ADVISORY_LABEL =
  'Advisory excusal hint — all optional lenses scored not attempted. No automatic exclusion.'
export const FRAME_SUBSTANCE_OVERRIDE_RESTORE = 'Restore to ranking'
export const FRAME_SUBSTANCE_OVERRIDE_RESCORE_WARN =
  'Restoring this void frame will return it to ranking after the next scoring run.'
export const FRAME_SUBSTANCE_RESTORED = 'Restored to ranking via your override.'
export const FRAME_SUBSTANCE_CHIP = (verdict?: string | null) =>
  verdict === 'illegible' ? 'Illegible frame' : 'Void frame'

// Phase 06 — stack expand/collapse (STACK-03). On-demand similarity copy was removed in Phase 9 (SIM-02 pivoted to job-driven materialized groups).
export const CATALOG_STACK_SHOW = 'Show stack'
export const CATALOG_STACK_HIDE = 'Hide stack'
export const CATALOG_STACK_MEMBERS_ERROR = 'Couldn’t load stack members'
export const CATALOG_STACK_MEMBERS_LOADING = 'Loading…'
export const CATALOG_STACK_MEMBERS_REGION_ARIA = 'Stack members'
export const ACTION_UNDO = 'Undo'
export const CATALOG_STACK_SPLIT_OUT = 'Split out'
export const CATALOG_STACK_MAKE_REPRESENTATIVE = 'Make representative'
export const CATALOG_STACK_MERGE_INTO = 'Merge stack into this'
export const CATALOG_STACK_MERGE_SOURCE_ARIA = 'Source stack ID to merge'
export const CATALOG_STACK_MERGE_PLACEHOLDER = 'e.g. 12'
export const CATALOG_STACK_MERGE_RUN = 'Merge'
export const CATALOG_STACK_CONFIRM_SPLIT_TITLE = 'Remove from stack?'
export const CATALOG_STACK_CONFIRM_SPLIT_BODY =
  'This photo will leave the burst stack. You can re-group it later with stack detection.'
export const CATALOG_STACK_CONFIRM_REP_TITLE = 'Change representative?'
export const CATALOG_STACK_CONFIRM_REP_BODY =
  'The grid thumbnail for this stack will switch to this photo.'
export const CATALOG_STACK_CONFIRM_MERGE_TITLE = 'Merge stacks?'
export const CATALOG_STACK_CONFIRM_MERGE_BODY =
  'All photos from the source stack join this one. The source stack row is removed.'
export const CATALOG_STACK_TOAST_REP_UPDATED = 'Representative updated'

export function formatStackCountBadge(n: number): string {
  return `${n} in stack`
}

// Config
export const ITEMS_PER_PAGE = 48

// Job Details Modal
export const JOB_DETAILS_TITLE = 'Job Details'
export const JOB_DETAILS_PROGRESS = 'Progress'
export const JOB_DETAILS_CURRENT_STEP = 'Current Step'
export const JOB_DETAILS_METADATA = 'Metadata'
// Metadata is truncated to a preview by default (mirrors the logs tail/expand
// pattern). The header switches to a "(N of M lines)" label and a
// "Show full metadata" button reveals the complete payload.
export const JOB_DETAILS_METADATA_TRUNCATED_HEADER = (shown: number, total: number) =>
  `Metadata (${shown} of ${total} lines)`
export const JOB_DETAILS_METADATA_SHOW_ALL = (total: number) =>
  `Show full metadata (${total} lines)`
export const JOB_DETAILS_METADATA_COLLAPSE = 'Collapse metadata'
export const JOB_DETAILS_RESULT = 'Result'
// Result follows the same pattern as metadata — large JSON payloads get a
// preview by default with an explicit "Show full result" affordance.
export const JOB_DETAILS_RESULT_TRUNCATED_HEADER = (shown: number, total: number) =>
  `Result (${shown} of ${total} lines)`
export const JOB_DETAILS_RESULT_SHOW_ALL = (total: number) =>
  `Show full result (${total} lines)`
export const JOB_DETAILS_RESULT_COLLAPSE = 'Collapse result'
export const JOB_DETAILS_ERROR = 'Error'
export const JOB_DETAILS_LOGS = 'Logs'
export const JOB_DETAILS_LOGS_TRUNCATED_HEADER = (shown: number, total: number) =>
  `Logs (${shown} of ${total})`
export const JOB_DETAILS_LOGS_SHOW_ALL = (total: number) => `Show all ${total} logs`
export const JOB_DETAILS_LOGS_SHOW_ALL_LOADING = 'Loading…'
export const JOB_DETAILS_LOADING_ARIA = 'Loading job details'
export const JOB_DETAILS_FETCH_ERROR =
  'Could not refresh job details. Showing the last known summary.'
export const JOB_DETAILS_EMBED_DIAGNOSTICS_TITLE = 'Embed diagnostics'
export const JOB_SKIP_MISSING_FILE = "Missing file"
export const JOB_SKIP_EMPTY_PATH = "Empty path"
export const JOB_SKIP_NO_DB_ROW = "No DB row"

// Activity
export const JOB_QUEUE_PAGINATION_RANGE = (start: number, end: number, total: number) =>
  `Showing ${start}–${end} of ${total}`

// Job Configuration Display
export const JOB_CONFIG_METHOD = 'Matching Method'
export const JOB_CONFIG_DATE_WINDOW = 'Date Window'
export const JOB_CONFIG_VISION_MODEL = 'Vision Model'
export const JOB_CONFIG_THRESHOLD = 'Match Threshold'
export const JOB_CONFIG_WEIGHTS = 'Scoring Weights'

// Job Config Labels
export const JOB_WEIGHT_PHASH = 'pHash:'
export const JOB_WEIGHT_DESC = 'Description:'
export const JOB_WEIGHT_VISION = 'Vision:'

// Matching Page Advanced Options
export const ADVANCED_OPTIONS_TITLE = 'Advanced Options'
export const ADVANCED_DATE_ALL = 'All time'
export const ADVANCED_DATE_1MONTH = 'Last month'
export const ADVANCED_DATE_2MONTHS = 'Last 2 months'
export const ADVANCED_DATE_3MONTHS = 'Last 3 months'
export const ADVANCED_DATE_6MONTHS = 'Last 6 months'
export const ADVANCED_DATE_9MONTHS = 'Last 9 months'
export const ADVANCED_DATE_12MONTHS = 'Last 12 months'
export const ADVANCED_DATE_18MONTHS = 'Last 18 months'
export const ADVANCED_DATE_24MONTHS = 'Last 24 months'
export const ADVANCED_DATE_YEAR_2026 = '2026 only'
export const ADVANCED_DATE_YEAR_2025 = '2025 only'
export const ADVANCED_DATE_YEAR_2024 = '2024 only'
export const ADVANCED_DATE_YEAR_2023 = '2023 only'

export const ADVANCED_WORKERS_LABEL = 'Parallel Workers'
export const ADVANCED_WORKERS_DESCRIPTION = 'Process multiple images in parallel (higher = faster, more load)'
export const ADVANCED_WORKERS_MIN = '1 (sequential)'
export const ADVANCED_WORKERS_MAX = '4 (parallel)'

// Rediscover
export const REDISCOVER_PAGE_TITLE = 'Rediscover'
export const REDISCOVER_PAGE_SUBTITLE =
  'Strong work you haven’t shown, and what your best photos have in common.'
export const REDISCOVER_OPEN_IN_PHOTOS = 'Open in Photos'
export const REDISCOVER_BACK = 'Rediscover'
export const REDISCOVER_SHOW_ALL_PHOTOS = 'All photos'
export const WORTH_SHOWING_TITLE = 'Worth showing'
export const WORTH_SHOWING_INTRO = 'Strong photos you haven’t posted, ranked by your perspectives.'
export const WORTH_SHOWING_HOME_INTRO = 'Strong photos you haven’t posted, by your perspectives.'
export const WORTH_SHOWING_EMPTY = 'Nothing to suggest yet. Photos appear here once they are scored.'
export const WORTH_SHOWING_MARK_POSTED = 'Mark as posted'
export const WORTH_SHOWING_MARK_POSTED_ARIA = (filename: string) => `Mark ${filename} as posted`
export const WORTH_SHOWING_MARKED = (n: number) =>
  `${n} marked as posted; ${n === 1 ? 'it leaves' : 'they leave'} this list.`
export const WORTH_SHOWING_UNDO = 'Undo'
export const WORTH_SHOWING_LOAD_MORE = 'Load more'
export const YOUR_STYLE_TITLE = 'Your style'
export const YOUR_STYLE_INTRO = 'What recurs in your strongest work.'
export const YOUR_STYLE_EMPTY =
  'Not enough scored photos yet. Your style appears once photos are scored on at least two perspectives.'
export const YOUR_STYLE_STRONGEST_SHARE = (name: string, winPct: number, chancePct: number) =>
  `${name} is the perspective your photos score highest on in ${winPct}% of them, against about ${chancePct}% by chance.`
export const YOUR_STYLE_NEVER_HIGHEST = (name: string, chancePct: number) =>
  `None of your photos score highest on ${name}, against about ${chancePct}% by chance.`
export const YOUR_STYLE_NONE_LEADS =
  'No perspective leads yet: your scored photos score about the same on each one.'
export const YOUR_STYLE_NOTES_MENTION = (words: string) => `The notes on these photos often mention ${words}.`
export const YOUR_STYLE_EVEN =
  'No perspective stands out yet; your strengths are fairly even. This is simply the one that leads.'
export const YOUR_STYLE_LOW_COVERAGE = (pct: number) => `Only about ${pct}% of your photos are scored on it`
export const YOUR_STYLE_OTHER = 'Other perspectives'
export const YOUR_STYLE_OTHER_SUMMARY = 'Perspectives that don’t stand out in your work. Expand to see their strongest photos.'
export const YOUR_STYLE_WHY_HERE = 'Why it’s here'
export const YOUR_STYLE_HOME_SENTENCE = (names: string) =>
  `${names} ${names.includes(' and ') ? 'are your strongest perspectives' : 'is your strongest perspective'}.`
export const PHOTOS_LIST_WORTH_SHOWING = 'Worth showing'
export const PHOTOS_LIST_STRONGEST_FOR = (name: string) => `Your style: ${name}`
export const IDENTITY_LABEL_AGGREGATE = 'Aggregate'
export const IDENTITY_LABEL_PEAK = 'Peak'
export const IDENTITY_LABEL_PERSPECTIVES_COVERED = 'Perspectives scored'
export const IDENTITY_COL_PERSPECTIVE = 'Perspective'
export const IDENTITY_COL_SCORE = 'Score'
export const IDENTITY_COL_PROMPT_VERSION = 'Prompt version'
export const IDENTITY_COL_MODEL = 'Model'
export const IDENTITY_FINGERPRINT_CHART_TITLE = 'Mean score by perspective (1–10)'
export const IDENTITY_FINGERPRINT_DISTRIBUTION = 'Aggregate score distribution'
export const IDENTITY_FINGERPRINT_TOKENS = 'Top rationale tokens'
export const IDENTITY_FINGERPRINT_EVIDENCE = 'Example images'
export const IDENTITY_FINGERPRINT_EMPTY =
  'Not enough scored catalog data to chart. Score images across active perspectives.'
export const IDENTITY_FINGERPRINT_LOW_DATA = 'Some perspectives have no scores yet.'

// Cache Status
export const CACHE_TITLE = 'Vision Cache'
export const CACHE_PREPARE_BUTTON = 'Prepare Catalog'
export const CACHE_PREPARING = 'Preparing...'
export const CACHE_STATUS_LOADING = 'Loading cache status...'
export const CACHE_STATUS_CACHED = 'cached'
export const CACHE_STATUS_OF = 'of'
export const CACHE_STATUS_IMAGES = 'images'
export const CACHE_SIZE_LABEL = 'Cache size'
export const CACHE_TOTAL_CATALOG_IMAGES = 'Total Catalog Images'
export const CACHE_MISSING = 'Missing'
export const CACHE_PERCENT_CACHED = (pct: number) => `${pct}% cached`
export const CACHE_REFRESH_BUTTON = 'Refresh'
export const CACHE_JOB_RUNNING = 'Cache preparation in progress...'
export const CACHE_JOB_COMPLETED = 'Cache preparation completed!'
export const CACHE_WARNING_NOT_READY = 'Not every photo has a preview yet. AI steps make the missing ones first, so they take longer.'
export const PROCESSING_EMBED_CATALOG_TITLE = 'Embed catalog images'
export const PROCESSING_EMBED_CATALOG_BODY =
  'Generate visual embeddings for catalog photos so similarity search can run without missing-embedding errors.'
export const PROCESSING_EMBED_CATALOG_START = 'Run Embed images job'
export const PROCESSING_EMBED_CATALOG_STARTING = 'Starting Embed images job…'
export const PROCESSING_EMBED_CATALOG_QUEUED =
  'Embed images job queued. Open Activity to follow it.'
export const PROCESSING_EMBED_CATALOG_FAILED_PREFIX = 'Couldn’t start Embed images job:'
export const PROCESSING_OPEN_ACTIVITY = 'Open Activity'
export const ACTIVITY_ROUTE = '/activity'
/** One run's results page. */
export const RUN_RESULT_ROUTE = (runId: string) => `/activity/${encodeURIComponent(runId)}`
export const PROCESSING_SETTINGS_ROUTE = '/settings'
export const CATALOG_CACHE_SECTION_ID = 'catalog-cache'
export const PROCESSING_CATALOG_CACHE_ROUTE = `/settings#${CATALOG_CACHE_SECTION_ID}`

/** Catalog Cache tab — composite pipeline + Advanced stage triggers (Phase 08 / CACHE-01). */
export const CATALOG_CACHE_BUILD_CTA = 'Build catalog cache'
export const CATALOG_CACHE_BUILD_SUCCESS =
  'Catalog cache build started! Follow it in Activity.'
export const CATALOG_CACHE_CARD_TITLE = 'Catalog Vision Cache'
/** Shown when the jobs health endpoint reports no library without a specific reason. */
export const CATALOG_LIBRARY_UNAVAILABLE =
  "Fixer can't open the library for your photos, so work on photos can't start yet."
export const CATALOG_LIBRARY_UNAVAILABLE_TITLE = "Your photos aren't available"
export const CATALOG_LIBRARY_UNAVAILABLE_SETTINGS = 'Choose where your photos are in Settings'
export const TECHNICAL_DETAILS = 'Technical details'
export const CATALOG_CACHE_INTRO_BODY =
  'The vision cache stores previews of your Lightroom Classic catalog images, which every AI step reads instead of the originals. Rebuilding the cache will process all catalog images and may take several minutes.'
export const CATALOG_CACHE_INTRO_BODY_FOLDER =
  'The vision cache stores previews of the photos in the folder, which every AI step reads instead of the originals. Rebuilding the cache will process every photo in the folder and may take several minutes.'
export const CATALOG_CACHE_STAT_TOTAL_LABEL = 'Total Images'
export const CATALOG_CACHE_STAT_TOTAL_HELPER = 'Images in Lightroom Classic catalog'
export const CATALOG_CACHE_STAT_TOTAL_HELPER_FOLDER = 'Photos in the folder'
export const CATALOG_CACHE_STAT_CACHED_LABEL = 'Cached Images'
export const CATALOG_CACHE_STAT_CACHED_HELPER = 'Previews ready for AI'
export const CATALOG_CACHE_STAT_MISSING_LABEL = 'Missing'
export const CATALOG_CACHE_STAT_MISSING_HELPER = 'Not yet cached'
export const CATALOG_CACHE_STAT_SIZE_LABEL = 'Cache Size'
export const CATALOG_CACHE_STAT_SIZE_HELPER = 'Disk space used'
export const CATALOG_CACHE_PROGRESS_LABEL = 'Cache Progress'
export const CATALOG_CACHE_LOCATION_PREFIX = 'Cache Location:'
export const CATALOG_CACHE_NAS_TROUBLESHOOTING =
  'Network share (NAS) paths must be mounted and readable on this Mac. If preparing your photos skips most of them, check that the photos in your catalog open from this Mac.'
export const CATALOG_CACHE_NAS_TROUBLESHOOTING_LINK_LABEL = 'Storage & mount troubleshooting'
export const CATALOG_CACHE_NAS_TROUBLESHOOTING_DOC_URL =
  'https://github.com/ccanalesb/fixer/blob/master/docs/STORAGE_MOUNT_REQUIREMENTS.md'
/** Advanced — embed catalog rows only (`image_type: catalog`). */
/** Disclosure label for the catalog cache pipeline section.
 *
 * Distinct from `ADVANCED_OPTIONS_TITLE` (matching-only) because the cache tab
 * exposes pipeline triggers, not vision matching weights/provider/thresholds.
 */
export const CATALOG_CACHE_PIPELINE_TITLE = 'Pipeline stages'
export const CATALOG_CACHE_SYNC_LABEL = 'Sync catalog'
export const CATALOG_CACHE_SYNC_HELPER =
  'Pull newly imported catalog images into library.db (additions only — does not update ratings or remove stale rows).'
export const CATALOG_CACHE_EMBED_CATALOG_LABEL = 'Embed catalog images'
export const CATALOG_CACHE_STACK_DETECT_LABEL = 'Run stack detection'
export const CATALOG_CACHE_SIMILARITY_LABEL = 'Run catalog similarity'
export const CATALOG_CACHE_PREPARE_CATALOG_TITLE = 'Pre-compress catalog images'

/** One-sentence explanations shown next to each pipeline trigger so users
 * understand what the job does before clicking. Kept short (≤ ~20 words). */
export const CATALOG_CACHE_EMBED_CATALOG_HELPER =
  'Compute CLIP visual embeddings for every catalog image so catalog similarity can find related shots. Catalog file paths must be readable on this Mac — mount NAS shares before running.'
export const CATALOG_CACHE_PIPELINE_JOB_QUEUED = (label: string) =>
  `${label} job queued. Open Activity to follow it.`
export const CATALOG_CACHE_STACK_DETECT_HELPER =
  'Group burst-shot catalog images into stacks by date so only the representative frame is described and scored.'
export const CATALOG_CACHE_SIMILARITY_HELPER =
  'Find groups of similar photos across the archive.'

/** Last-run badge labels rendered next to each trigger.
 *
 * The status itself is already shown via a coloured `Badge`, so the inline
 * text only repeats the relative time. Format intentionally omits punctuation
 * so it reads cleanly next to the status pill (e.g. `completed · Last run
 * 5 minutes ago`). */
export const CATALOG_CACHE_LAST_RUN_NEVER = 'Never run'
export const CATALOG_CACHE_LAST_RUN_LABEL = (ago: string) => `Last run ${ago}`
export const CATALOG_CACHE_PREPARE_CATALOG_HELPER =
  "Decodes and compresses every catalog image (RAW → JPEG) so Decide, description, and scoring jobs don't pay decode cost on the hot path. Optional — runs lazily on first use if skipped."

// Descriptions Page
export const DESC_PAGE_TITLE = 'AI Descriptions'
export const DESC_PAGE_TAB_ALL = 'All'
export const DESC_PAGE_TAB_CATALOG = 'Catalog'
export const DESC_PAGE_BATCH_CATALOG = 'Generate Catalog Descriptions'
export const DESC_PAGE_BATCH_ALL = 'Generate All Descriptions'
export const DESC_PAGE_BATCH_RUNNING = 'Generating...'
export const DESC_PAGE_MODEL_LABEL = 'Vision Model'
export const DESC_PAGE_SOURCE_CATALOG = 'Source: catalog file'
export const DESC_PAGE_FILTER_ALL = 'All time'
export const DESC_PAGE_FILTER_3M = 'Last 3 months'
export const DESC_PAGE_FILTER_6M = 'Last 6 months'
export const DESC_PAGE_FORCE = 'Force regenerate'
export const DESC_PAGE_GENERATE = 'Generate'
export const DESC_PAGE_REGENERATE = 'Regenerate'
export const DESC_PAGE_GENERATING = 'Generating...'
export const DESC_PAGE_NO_DESCRIPTION = 'No description yet'
export const DESC_PAGE_EMPTY = 'No images found.'

export const DESC_BATCH_JOB_STARTED = (idPrefix: string) => `Job started (ID: ${idPrefix})`
export const DESC_BATCH_VIEW_IN_JOBS = 'See it in Activity'
export const DESC_BATCH_FAILED_PREFIX = 'Failed:'

// Description Panel
export const DESC_PANEL_TITLE = 'AI Description'
export const DESC_PANEL_SUMMARY = 'Summary'
export const DESC_PANEL_COMPOSITION = 'Composition'
export const DESC_PANEL_TECHNICAL = 'Technical'
export const DESC_PANEL_SUBJECTS = 'Subjects'
export const DESC_PANEL_MODEL = 'Model'
export const DESC_PANEL_NO_DESCRIPTION = 'No AI description available'

export const DESC_COMPOSITION_DEPTH = 'Depth:'
export const DESC_COMPOSITION_BALANCE = 'Balance:'
export const DESC_TECHNICAL_MOOD = 'Mood:'
export const DESC_TECHNICAL_LIGHTING = 'Lighting:'
export const DESC_TECHNICAL_TIME = 'Time:'
export const DESC_TECHNICAL_COLORS = 'Colors:'

// Providers Page
export const NAV_PROVIDERS = 'Providers'
export const PROVIDER_TITLE = 'Provider Configuration'
export const PROVIDER_STATUS_AVAILABLE = 'Available'
export const PROVIDER_STATUS_NEEDS_KEY = 'Needs a key'
export const PROVIDER_STATUS_CHECKING = 'Checking…'
export const PROVIDER_MODELS_HEADING = 'Models'
export const PROVIDER_FALLBACK_HEADING = 'Fallback Order'
export const PROVIDER_FALLBACK_DESCRIPTION = 'When a provider fails, requests cascade in this order.'
export const PROVIDER_SOURCE_CONFIG = 'built-in'
export const PROVIDER_SOURCE_USER = 'user-added'
export const PROVIDER_NO_MODELS = 'No models available'
export const PROVIDER_NO_MODELS_OFFERED = (count: number) =>
  `None added yet. Its server offers ${count === 1 ? 'one' : count.toLocaleString('en-US')}; pick ${count === 1 ? 'it' : 'one'} below.`
export const PROVIDER_COL_MODEL = 'Model'
export const PROVIDER_COL_VISION = 'Vision'
export const PROVIDER_COL_SOURCE = 'Source'
export const PROVIDER_COL_ACTIONS = 'Actions'
export const PROVIDER_SELECT_LABEL = 'Provider'
export const PROVIDER_MODEL_SELECT_LABEL = 'Model'
export const PROVIDER_AUTO_DEFAULT = 'Auto (default)'
export const PROVIDER_MODEL_AUTO_FIRST = 'Auto (first available)'
export const PROVIDER_MOVE_UP = 'Move provider up in fallback order'
export const PROVIDER_MOVE_DOWN = 'Move provider down in fallback order'
export const PROVIDER_REMOVE_MODEL = 'Remove user-added model'
export const PROVIDER_ADD_MODEL_OFFERED = 'Its server offers'
export const PROVIDER_ADD_MODEL_ID_LABEL = 'Model ID'
export const PROVIDER_ADD_MODEL_NAME_LABEL = 'Display name'
export const PROVIDER_ADD_MODEL_VISION_LABEL = 'Supports vision'
export const PROVIDER_ADD_MODEL_SUBMIT = 'Add model'
export const PROVIDER_ADD_MODEL_SUBMITTING = 'Adding…'
export const PROVIDER_ADD_MODEL_ERROR = 'Could not add model. Please try again.'
export const PROVIDER_MODEL_NO_IMAGES = "Doesn't take images"
export const PROVIDER_MODEL_TRY_AGAIN = 'Try again'

// Generic Buttons
export const BTN_DISMISS = 'Dismiss'
export const BTN_RETRY = 'Retry'

// Provider Inline Labels
export const PROVIDER_STATUS_SUFFIX_UNAVAILABLE = '(unavailable)'
export const PROVIDER_STATUS_SUFFIX_NOT_IN_USE = '(not in use)'
export const PROVIDER_PARK_SWITCH_LABEL = 'Use this provider'
export const PROVIDER_MENU_LABEL = 'Provider actions'
export const PROVIDER_REMOVE_ACTION = 'Remove…'
export const PROVIDER_REMOVE_CONFIRM_TITLE = 'Remove this provider?'
export const PROVIDER_REMOVE_CONFIRM_SWITCH_HINT =
  'To keep its address and models but leave it out of jobs, turn it off with the switch above instead.'
export const PROVIDER_REMOVE_CONFIRM_CANCEL = 'Keep it'
export const PROVIDER_REMOVE_CONFIRM_OK = 'Remove it'
export const PROVIDER_JOB_NOTE_RUNNING = (count: number, nextName: string) =>
  `${count} running job${count === 1 ? '' : 's'} continue${count === 1 ? 's' : ''} on ${nextName}`
export const PROVIDER_JOB_NOTE_QUEUED = (count: number, nextName: string) =>
  `${count} queued job${count === 1 ? '' : 's'} will run on ${nextName}`
export const PROVIDER_DESCRIPTIONS_WILL_NOT_RUN =
  'No provider left that can read a photo. Descriptions will not run until you add one.'

// Description Generation Errors
export const DESC_ERROR_RATE_LIMIT = 'Rate limited — try a different provider or wait.'
export const DESC_ERROR_AUTH = 'Authentication failed — check your API key.'
export const DESC_ERROR_UNAVAILABLE = 'Provider unavailable — try a different provider.'
export const DESC_ERROR_GENERIC = 'Description generation failed.'

// Analyze (Processing → Analyze tab, Phase 3 / JOB-06)
export const ANALYZE_PRIMARY_BUTTON_STARTING = 'Starting…'

// Decisions: Keep and Set aside, in Photos and the photo's Decision tab
export const PHOTOS_TITLE = 'Photos'
export const PHOTOS_ROUTE = '/photos'
export const DECISION_KEPT = 'Kept'
export const DECISION_KEPT_BY_YOU = 'Kept by you'
export const DECISION_SET_ASIDE = 'Set aside'
export const DECISION_SET_ASIDE_BY_YOU = 'Set aside by you'
export const DECISION_NOT_CHECKED = 'Not checked yet'
export const DECISION_KEEP = 'Keep'
export const DECISION_SET_ASIDE_ACTION = 'Set aside'
export const DECISION_KEEP_N = (n: number) => `Keep ${n.toLocaleString('en-US')}`
export const DECISION_SET_ASIDE_N = (n: number) => `Set aside ${n.toLocaleString('en-US')}`
export const DECISION_CLEAR_SELECTION = 'Clear'
export const DECISION_SELECTED = (n: number) => `${countOf(n, 'photo', 'photos')} selected`
export const DECISION_SELECT_PHOTO = (name: string) => `Select ${name}`
export const DECISION_WHY = 'Why'
export const DECISION_REASON_YOU_KEPT = 'You kept it.'
export const DECISION_REASON_YOU_SET_ASIDE = 'You set it aside.'
export const DECISION_REASON_FORECAST = 'Forecast: predicted not to reach 8 on any perspective'
export const DECISION_REASON_PROFILE = (name: string | null) =>
  name ? `Decide profile “${name}”: below its bar` : 'Decide profile: below its bar'
export const DECISION_REASON_PROFILE_LOW_ON = (name: string | null, dims: readonly string[]) =>
  `Decide profile${name ? ` “${name}”` : ''}: low on ${dims.join(', ')}`
export const DECISION_REASON_SIGNAL_SHARPNESS = (cut: number | null) =>
  `Sharpness: too blurred${cut === null ? '' : ` (cut ${cut})`}`
export const DECISION_REASON_SIGNAL_FACES_POSE = (cut: number | null) =>
  `Faces & pose: face turned${cut === null ? '' : ` (cut ${cut}°)`}`
export const DECISION_REASON_SIGNAL_EYE_STATE = (cut: number | null) =>
  `Eye state: eyes closed${cut === null ? '' : ` (cut ${cut})`}`
export const DECISION_REASON_SIGNAL_CULL_NOT_SELECTED = 'Cull: not among the photos Cull picked'
export const DECISION_REASON_SIGNAL_OTHER = (id: string, cut: number | null) =>
  `Set aside by ${id}${cut === null ? '' : ` (cut ${cut})`}`
export const DECISION_REASON_PASSED = 'Fixer kept it: it passed every active check.'
export const DECISION_REASON_NOT_CHECKED = 'Fixer has not checked this photo yet.'
export const DECISION_OVERRULE_HINT =
  "Keep or Set aside overrules Fixer. Fixer records this; it doesn't learn from it yet."
export const DECISION_OVERRULED =
  "Your decision overrules Fixer’s. Fixer records this; it doesn't learn from it yet."
export const DECISION_KEPT_BY_YOU_NOTE =
  'Kept by you: Fixer will not mark it as rejected, and later re-decides keep it.'
export const DECISION_SET_ASIDE_BY_YOU_NOTE =
  'Set aside by you: later re-decides keep it set aside. Fixer never gives it stars; it gets a reject only when you write a run to Lightroom, after the preview.'
export const DECISION_DESCRIPTION_WAITS =
  'Its description and score wait for an AI helper; they follow once one can read photos.'
export const DECISION_DESCRIPTION_QUEUED = 'Fixer is describing and scoring it.'
export const DECISION_KEPT_RESULT = (kept: number, waiting: number, queued: boolean) =>
  `Kept ${countOf(kept, 'photo', 'photos')}.` +
  (waiting > 0
    ? ` ${waiting === 1 ? 'A description waits' : `${waiting.toLocaleString('en-US')} descriptions wait`} for an AI helper.`
    : queued
      ? ' Missing descriptions and scores are on their way.'
      : '')
export const DECISION_SET_ASIDE_RESULT = (n: number) =>
  `Set aside ${countOf(n, 'photo', 'photos')}. Nothing was written to Lightroom.`
export const DECISION_FORECAST_VERSION = (version: number | null) =>
  version === null ? 'Forecast' : `Forecast v${version}`
export const DECISION_PROFILE_VERSION = (name: string | null, version: number | null) =>
  `${name ? `Decide profile “${name}”` : 'Decide profile'}${version === null ? '' : ` v${version}`}`
export const DECISION_DECIDED_BY = (criterion: string) => `Decided by ${criterion}.`
export const DECISION_CRITERION_HISTORY = (version: number | null) =>
  version === null ? 'See its history' : `See v${version} in its history`
export const DECISION_EARLIER_VERSION = 'This is an earlier version; the current one may decide differently.'
export const DECISION_OPEN_CRITERION = (criterion: string) => `Open ${criterion}`
export const DECISION_CLOSE_CRITERION = (criterion: string) => `Hide ${criterion}`
export const DECISION_CRITERION_TEXT_UNKNOWN = 'The text of this version is no longer stored.'
export const DECISION_EDIT_CRITERIA = 'Edit criteria in Criteria'
export const PHOTOS_FILTER_DECISION = 'Decision'
export const PHOTOS_FILTER_WHY = 'Why'
export const PHOTOS_FILTER_KEPT_BY_YOU = 'Kept by you'
export const PHOTOS_FILTER_ANY = 'Any'
export const PHOTOS_FILTER_ALL = 'All'
export const PHOTOS_WHY_YOU = 'You'
export const PHOTOS_WHY_PROFILE = 'Decide profile'
export const PHOTOS_WHY_FORECAST = 'Forecast'
export const PHOTOS_WHY_SIGNAL = 'Signal'

export const CULL_PROFILES_SECTION = 'Decide profiles'
export const CULL_ADD_PROFILE = 'Add profile'
export const CULL_DUPLICATE = 'Duplicate'
export const CULL_NOT_MEASURED = 'Not measured against AI scores'
export const CULL_SAVE = 'Save and apply'
export const CULL_SAVE_ONLY = 'Save only'
export const CULL_SAVE_AND_QUEUE = 'Save and queue Decide job'
export const CULL_RULE_SAVE_NOTE =
  'Saving re-checks every photo from stored answers (no new model run).'
export const CULL_REDECIDE_CONFIRM_BODY =
  'A re-decide job starts: every photo is checked again from its stored answers. No model runs; verdicts and Lightroom Classic stars may change when it finishes.'
export const CULL_REDECIDE_CONFIRM_BODY_FOLDER =
  'A re-decide job starts: every photo is checked again from its stored answers. No model runs; verdicts and the stars written into your files may change when it finishes.'
export const CULL_RULE_SAVE_CONFIRM_TITLE = 'Save the rule?'
export const CULL_RULE_SAVE_CONFIRM = 'Save and start job'
export const CULL_PROFILE_ACTIVATE_CONFIRM_TITLE = 'Activate this profile?'
export const CULL_PROFILE_ACTIVATE_CONFIRM = 'Activate and start job'
export const CULL_PROFILE_DEACTIVATE_CONFIRM_TITLE = 'Deactivate this profile?'
export const CULL_PROFILE_DEACTIVATE_CONFIRM = 'Deactivate and start job'
export const CULL_SAVED_NO_JOB = 'Saved'
export const CULL_SCORE_FORECAST = 'Score forecast'
export const CULL_MODAL_PREV = 'Prev'
export const CULL_MODAL_NEXT = 'Next'
export const CULL_PROFILE_MODEL = 'Model'
export const CULL_PROFILE_ADD_LEVEL = 'Add level'
export const CULL_RULE_SENTENCE_START = 'Set a photo aside when'
export const CULL_RULE_SUBJECT_ARIA = 'Which aspects score low'
export const CULL_RULE_SUBJECT_N = (n: number, total: number) =>
  n === 1 ? 'any aspect scores' : n >= total ? `all ${total} aspects score` : `${n} or more aspects score`
export const CULL_RULE_SUBJECT_THESE = 'these aspects all score'
export const CULL_RULE_SUBJECT_AVERAGE = 'the average of the aspects scores'
export const CULL_RULE_LOW = 'low'
export const CULL_RULE_HIGH = 'high'
export const CULL_RULE_UNLESS_HIGH = 'unless one scores high'
export const CULL_RULE_ON = 'on'
export const CULL_RULE_COMBINE_ARIA = 'Which scales'
export const CULL_RULE_SCALE_EITHER = 'either scale'
export const CULL_RULE_SCALE_BOTH = 'both scales'
export const CULL_RULE_WHAT_COUNTS = 'What counts as'
export const CULL_RULE_MOVE_HINT = 'click a level to move the line'
export const CULL_RULE_SCALE = (levels: number) => `${levels}-level scale`
export const CULL_RULE_LEVEL_ARIA = (level: number, levels: number, band: string | null) =>
  `Level ${level} of ${levels}${band ? `: ${band}` : ''}`
export const CULL_PROFILE_UNMEASURED_HINT =
  'Not measured against AI scores — check what it sets aside in Photos, with the Set aside filter.'
export const CULL_PROFILE_TEXT_SAVE_IMPACT = (photos: number, hours: number) =>
  `Saving text re-answers every catalog photo (~${hours.toFixed(2)} h, ${photos} photos × 2 s).`
export const CULL_PROFILE_ACTIVE = 'Active'
export const CULL_PROFILE_INACTIVE = 'Inactive'
export const CULL_PROFILE_ACTIVATE = 'Activate'
export const CULL_PROFILE_DEACTIVATE = 'Deactivate'
export const CULL_PROFILES_HELP = 'How Decide decides which photos pass.'
export const CULL_PROFILES_SUMMARY = (count: number, activeNames: string[]) =>
  `${count} profile${count === 1 ? '' : 's'} · ${activeNames.length ? `${activeNames.join(', ')} active` : 'none active'}`
export const PERSPECTIVES_SUMMARY = (count: number, active: number) =>
  `${count} perspective${count === 1 ? '' : 's'} · ${active} active`
export const CULL_PROFILE_NAME = 'Name'
export const CULL_PROFILE_TAB_DIMENSIONS = 'Dimensions'
export const CULL_PROFILE_TAB_LEVELS = 'Levels'
export const CULL_PROFILE_TAB_RULE = 'Rule'
export const CULL_PROFILE_DIMENSION_NAME = 'Dimension name'
export const CULL_PROFILE_QUESTION = 'Question'
export const CULL_PROFILE_LEVEL_SET = 'Level set'
export const CULL_PROFILE_LEVEL_COUNT = (n: number) => `${n} levels`
export const CULL_PROFILE_LEVEL = (n: number) => `Level ${n}`
export const CULL_PROFILE_EMPTY_COUNT = (n: number) => `${n} empty`
export const CULL_PROFILE_ADD_LEVEL_TOP = '+ Add level at the top'
export const CULL_PROFILE_INSERT_HINT = 'or hover between two levels to insert'
export const CULL_PROFILE_INSERT_HERE = '+ insert level here'
export const CULL_PROFILE_INSERT_ABOVE = (level: number) => `Insert a level above level ${level}`
export const CULL_PROFILE_INSERT_BETWEEN = (below: number) => `Insert a level between ${below} and ${below + 1}`
export const CULL_PROFILE_NEW_LEVEL_TITLE = (level: number, top: boolean) =>
  `New level ${level} ${top ? '(top)' : `(between ${level - 1} and ${level})`}`
export const CULL_PROFILE_NEW_LEVEL_PLACEHOLDER = (level: number) => `What level ${level} looks like`
export const CULL_PROFILE_FILL_ALL = (n: number) => `fill all ${n} to add`
export const CULL_PROFILE_REMOVE_LEVEL = (level: number) => `Remove level ${level} from all dimensions`
export const CULL_PROFILE_MIN_LEVELS = 'A level set needs at least 2 levels.'
export const CULL_PROFILE_EMPTY_PLACEHOLDER = (level: number, dim: string) => `Empty — describe level ${level} for ${dim}`
export const CULL_PROFILE_ADDED_LEVEL = (level: number, dims: number) => `Added level ${level} to all ${dims} dimensions.`
export const CULL_PROFILE_REMOVED_LEVEL = (level: number, dims: number, shifted: boolean) =>
  `Removed level ${level} from all ${dims} dimensions${shifted ? '; levels above it moved down one.' : '.'}`
export const CULL_PROFILE_EMPTY_LEVELS = (n: number) =>
  `${n} empty level text${n === 1 ? '' : 's'} — fill ${n === 1 ? 'it' : 'them'} to save.`
export const CULL_PROFILE_ADD_LEVEL_SET_BUTTON = '+ Add level set'
export const CULL_PROFILE_NEW_SET = 'New level set'
export const CULL_PROFILE_NEW_SET_LEVELS = 'Levels'
export const CULL_PROFILE_NEW_SET_FROM = 'Start from'
export const CULL_PROFILE_NEW_SET_EMPTY = 'empty levels'
export const CULL_PROFILE_NEW_SET_COPY = (id: string) => `a copy of set ${id} (trimmed or padded)`
export const CULL_PROFILE_NEW_SET_NAME = (id: string) => `It will be called “Level set ${id}”.`
export const CULL_PROFILE_CREATE = 'Create'
export const CULL_PROFILE_CANCEL = 'Cancel'
export const CULL_PROFILE_CREATED_SET = (id: string, n: number, from: string | null) =>
  `Created level set ${id} with ${n} levels${from ? ` copied from set ${from}` : ''}.`
export const CULL_PROFILE_REMOVE_SET = (id: string) => `Remove set ${id}`
export const CULL_PROFILE_LAST_SET = 'The last level set cannot be removed'
export const CULL_PROFILE_REMOVE_SET_TITLE = (id: string) => `Remove level set ${id}?`
export const CULL_PROFILE_REMOVE_SET_BODY = (dims: number) =>
  `Its level texts for all ${dims} dimensions and what counts as low and high on it are removed from the profile.`
export const CULL_PROFILE_REMOVE = 'Remove'
export const CULL_PROFILE_REMOVED_SET = (id: string) => `Removed level set ${id}.`
export const CULL_PROFILE_DEFINITION_CHANGED =
  'Text or levels changed: the model has to answer again. Save them from Dimensions or Levels with “Save only” or “Save and queue Decide job”.'

// Lightroom Classic write-back
export const LR_WRITEBACK_SECTION = 'Lightroom Classic'
export const LR_WRITEBACK_SECTION_LEAD =
  'What Fixer may write to your Lightroom Classic catalog. Allowing a kind writes nothing by itself: every write is a step you take from a results page, after a preview, and can be undone. Which level set gives stars is set in each Decide profile (Perspectives).'
export const LR_WRITEBACK_STARS_SWITCH = 'Allow stars in Lightroom Classic'
export const LR_WRITEBACK_STARS_HELP =
  "Stars from the Decide profile's strong dimensions: 1 strong ★, 2 strong ★★, 3 or more ★★★. Only photos with no rating; photos you rated are never touched. Void frames get none. Marked with the keyword lrt-auto-stars."
export const LR_WRITEBACK_REJECT_SWITCH = 'Allow the reject flag in Lightroom Classic'
export const LR_WRITEBACK_REJECT_HELP =
  'Photos the Decide profile filtered, and void frames, get the reject flag, only when they have no flag; flags you set are never touched. Photos filtered by the Score forecast are not flagged. Marked with the keyword lrt-auto-reject.'
export const LR_WRITEBACK_STARS_PROFILE = 'Decide profile for stars'
export const LR_WRITEBACK_STATUS_TITLE = 'Lightroom Classic write-back'
export const LR_WRITEBACK_STATUS_HELP =
  'Nothing is written on its own. Write from a run’s results page, or write what is pending here; each time you see what changes first. Lightroom Classic has to be closed while Fixer writes.'
export const LR_WRITEBACK_PENDING = 'photos pending'
export const LR_WRITEBACK_WRITTEN = 'photos written'
export const LR_WRITEBACK_LR_OPEN = 'Lightroom Classic is open'
export const LR_WRITEBACK_LR_CLOSED = 'Lightroom Classic is closed'
export const LR_WRITEBACK_WRITE_TO_LR = 'Write what’s pending…'
export const LR_WRITEBACK_CLOSE_LR = 'Close Lightroom Classic to write'
export const LR_WRITEBACK_WRITE_RESULT = (n: number) =>
  `Wrote ${n.toLocaleString('en-US')} photos to Lightroom Classic`
export const LR_WRITEBACK_WRITING_PROGRESS = 'Writing to Lightroom Classic… ·'
export const LR_WRITEBACK_WRITING_JOB_LINK = 'Activity'
export const LR_WRITEBACK_STOP_WRITING_TITLE = 'Stop writing to Lightroom Classic?'
export const LR_WRITEBACK_STOP_WRITING_BODY =
  'The running write-back job is cancelled. Photos already written keep their stars or reject flag; you can undo them from each photo.'
export const LR_WRITEBACK_STOP_WRITING_CANCEL = 'Keep writing'
export const LR_WRITEBACK_STOP_WRITING_CONFIRM = 'Stop and turn off'
export const LR_WRITEBACK_STARS_STRONG_FROM = 'Count a dimension as strong when it is'
export const LR_WRITEBACK_STARS_STRONG_FROM_HELP = 'Used for the stars written to Lightroom Classic.'
export const LR_WRITEBACK_STARS_STRONG_FROM_HELP_FOLDER = 'Used for the stars written into your photo files.'
export const LR_WRITEBACK_STRONG_FROM_7 = '7-level set'
export const LR_WRITEBACK_STRONG_FROM_10 = '10-level set'
export const LR_WRITEBACK_STRONG_FROM_EVERY = 'Strong in every level set (7 and 10)'
export const LR_WRITEBACK_STRONG_FROM_ANY = 'Strong in any level set (7 or 10)'
export const LR_WRITEBACK_DETAIL_SECTION = 'Lightroom Classic'
export const LR_WRITEBACK_RATING = 'Rating'
export const LR_WRITEBACK_FLAG = 'Flag'
export const LR_WRITEBACK_KEYWORDS = 'Keywords'
export const LR_WRITEBACK_UNDO = 'Undo'
export const LR_WRITEBACK_BEFORE_NO_RATING = 'before: no rating'
export const LR_WRITEBACK_USER_CHANGED = 'You changed this in Lightroom Classic after the app wrote it.'
export const FOLDER_WRITEBACK_WRITTEN_DETAIL = (fileLabel: string, whenLabel: string) =>
  `Written to ${fileLabel} · ${whenLabel}`
export const LR_WRITEBACK_APP_KEYWORDS = 'App keywords'
export const LR_WRITEBACK_PICK = 'Pick'
export const LR_WRITEBACK_REJECT = 'Reject'
export const LR_WRITEBACK_UNDO_STARS_ROW = 'Stars written by the app'
export const LR_WRITEBACK_UNDO_REJECT_ROW = 'Reject written by the app'
export const XMP_DETAIL_SECTION = 'XMP and IPTC'
export const XMP_NO_METADATA_HINT =
  'This file has no rating, label or keywords. They are read from its .xmp or from inside the file, as your editor writes them.'
export const XMP_SECONDARY_SIDECAR = (basename: string, readAfter: string) =>
  `Also next to it: ${basename} (older, read after ${readAfter})`
export const XMP_REJECT_LABEL = 'Reject'
export const XMP_WRITEBACK_LOAD_ERROR = 'Could not read what the app wrote into this file:'
export const XMP_FILE_MISSING =
  'The photo file is missing, so its XMP and IPTC cannot be read from disk.'
export const LABEL_COLOR = 'Label'
export const LR_WRITEBACK_LOADING = 'Loading Lightroom Classic write-back…'

export const FOLDER_WRITEBACK_SECTION = 'Your photo files'
export const FOLDER_WRITEBACK_SECTION_LEAD =
  'What Fixer may write into your photo files, where Lightroom, darktable, digiKam and other editors read it. Allowing a kind writes nothing by itself: every write is a step you take from a results page, after a preview, and can be undone. Which level set gives stars is set in each Decide profile (Perspectives).'
export const FOLDER_WRITEBACK_STARS_SWITCH = 'Allow stars in the photo files'
export const FOLDER_WRITEBACK_STARS_HELP =
  "Stars from the Decide profile's strong dimensions: 1 strong ★, 2 strong ★★, 3 or more ★★★. Only photos whose file has no rating; ratings you set are never touched. Void frames get none. Marked with the keyword lrt-auto-stars."
export const FOLDER_WRITEBACK_REJECT_SWITCH = 'Allow the reject in the photo files'
export const FOLDER_WRITEBACK_REJECT_HELP =
  'Photos the Decide profile filtered, and void frames, are marked rejected (rating −1, as Lightroom and darktable read it), only when the file has no rating; ratings and rejects you set are never touched. Photos filtered by the Score forecast are not marked. Marked with the keyword lrt-auto-reject.'
export const FOLDER_WRITEBACK_STATUS_TITLE = 'Write-back to your photo files'
export const FOLDER_WRITEBACK_STATUS_HELP =
  'Nothing is written on its own. Write from a run’s results page, or write what is pending here; each time you see what changes first. A file that is read-only, or that changed while Fixer was writing, is skipped and stays pending.'
export const FOLDER_WRITEBACK_WRITE = 'Write what’s pending…'
export const FOLDER_WRITEBACK_WRITE_RESULT = (n: number) =>
  `Wrote ${n.toLocaleString('en-US')} photos to your files`
export const FOLDER_WRITEBACK_WRITING_PROGRESS = 'Writing to your photo files… ·'
export const FOLDER_WRITEBACK_LOADING = 'Loading write-back settings…'
export const FOLDER_WRITEBACK_SKIPPED = 'skipped'
export const FOLDER_WRITEBACK_TURN_ON_TITLE = (what: 'stars' | 'reject') =>
  `Allow ${what === 'stars' ? 'stars' : 'the reject'} in your photo files?`
export const FOLDER_WRITEBACK_TURN_ON_LEAD = (root: string) =>
  `Fixer may then change files in ${root}, each time after you see a preview and confirm it:`
export const FOLDER_WRITEBACK_STOP_WRITING_TITLE = 'Stop writing to your photo files?'
export const FOLDER_WRITEBACK_STOP_WRITING_BODY =
  'The running write-back job is cancelled. Photos already written keep their stars or reject; you can undo them from each photo.'
export const FOLDER_WRITEBACK_TURN_ON_CANCEL = 'Cancel'
export const FOLDER_WRITEBACK_TURN_ON_CONFIRM = 'Allow'

// Processing → Settings → Decide models
export const CULLING_MODELS_SECTION = 'Decide'
export const CULLING_MODELS_SECTION_LEAD =
  'How Decide decides. Which model answers each stage is chosen in AI helpers.'
export const CULLING_MODEL_SUMMARY = (model: string | null, where: string) =>
  `Model: ${model ?? '—'} on ${where}`
export const CULLING_CHANGE_IN_PROVIDERS = 'change in AI helpers'
export const CULLING_MODEL_NOT_READY = "Its model isn't ready"
export const CULLING_FIX_IN_PROVIDERS_LINK = 'fix it in AI helpers'
export const TASK_ASSIGNMENTS_HEADING = 'Who answers each task'
export const TASK_ASSIGNMENTS_LEAD =
  'Pick a provider and one of its models. Decide stages are turned on under Decide models.'
export const TASK_DESCRIPTIONS = 'Descriptions'
export const TASK_DESCRIPTIONS_SUB = 'Also used by AI score'
export const TASK_CULLING_STAGE_SUB = 'Decide stage'
export const TASK_FALLBACK_LABEL = 'If it fails, try next'
export const TASK_OFF_IN_SETTINGS = 'Off under Decide models'
export const TASK_TURN_ON_IN_SETTINGS = 'Turn on'
export const THIS_APP_CARD_TITLE = 'This app'
export const THIS_APP_CARD_LEAD =
  'What this app serves on its own System One endpoint. Add a SenseNova GGUF model (model .gguf and mmproj .gguf), as a folder or a Hugging Face id; Fixer downloads it in the background. ' +
  'Other models can be converted to ONNX: add one as a folder in Hugging Face format (model.safetensors, processor/, config) or a Hugging Face id, which needs the uv tool installed on this Mac. ' +
  'Today only SmolVLM (Idefics3) models with a decision head convert.'
export const THIS_APP_BUILT_IN = 'Built in'
export const THIS_APP_USED_BY = (names: string) => `Used by ${names}`
export const THIS_APP_UNUSED = 'No task uses it'
export const CULLING_MODELS_LOADING = 'Loading Decide models…'
export const CULLING_MODELS_SAVED = 'Saved'
export const CULLING_MODELS_SAVE = 'Save'
export const CULLING_MODELS_CANCEL = 'Cancel'
export const CULLING_MODELS_NOT_SAVED = 'Not saved'
export const CULLING_PROFILE_STAGE = 'Decide profile'
export const CULLING_PROFILE_STAGE_HELP =
  "Every photo answers the Decide profile's questions. It gives the stars and reject written to Lightroom Classic."
export const CULLING_PROFILE_STAGE_HELP_FOLDER =
  "Every photo answers the Decide profile's questions. It gives the stars and reject written into your photo files."
export const CULLING_PROFILE_FILTER = "Filter with the Decide profile's rule"
export const CULLING_PROFILE_FILTER_ON = 'On — a photo its rule filters is not described or scored.'
export const CULLING_PROFILE_FILTER_OFF =
  'Off — the rule still gives the reject written to Lightroom Classic, but filters nothing.'
export const CULLING_PROFILE_FILTER_OFF_FOLDER =
  'Off — the rule still gives the reject written into your photo files, but filters nothing.'
export const CULLING_PROFILE_FILTER_UNAVAILABLE = 'Available while the Decide profile is on.'
export const SCORE_FORECAST_STAGE = 'Score forecast'
export const SCORE_FORECAST_STAGE_HELP =
  'When on, every photo answers it, and a photo below the threshold is not described or scored. Stars and reject do not change.'
export const SCORE_FORECAST_HOW_TITLE = 'How the Score forecast works'
export const SCORE_FORECAST_HOW = (level: number) =>
  `Before the big model, the forecast model answers the Score forecast questions (usually one per perspective): how likely is an AI score of ${level} or more? A photo passes when any answer reaches the threshold; the rest are filtered and not described or scored. Decide still gives stars and reject.`
export const SCORE_FORECAST_NO_QUESTIONS_HOW =
  'You have no Score forecast questions yet. They can be created from your active perspectives (a script, no model involved): one question per perspective, plus an "applies?" question for each optional one. You can change them freely afterwards.'
export const SCORE_FORECAST_CREATE_FROM_PERSPECTIVES = 'Create questions from my perspectives'
export const SCORE_FORECAST_WRITE_THEM = 'Write them myself'
export const SCORE_FORECAST_QUESTION_COUNT = (count: number, fromPerspectives: boolean) =>
  `${count} Score forecast question${count === 1 ? '' : 's'}${fromPerspectives ? ' created from your perspectives' : ''}.`
export const SCORE_FORECAST_EDIT_QUESTIONS = 'Edit them in Perspectives → Score forecast questions'
export const SCORE_FORECAST_SKIPPED = (names: string[]) =>
  `Not created, their scoring bands could not be read: ${names.join(', ')}.`
export const STAGE_NO_QUESTIONS = 'no Score forecast questions yet'
/** Criteria, opened at the Forecast. */
export const SCORE_FORECAST_QUESTIONS_ROUTE = '/criteria#forecast'
export const CULLING_PROFILES_ROUTE = '/criteria#culling-profiles'

// Perspectives → Score forecast questions
export const SFQ_SECTION = 'Score forecast questions'
export const SFQ_SUMMARY = (count: number, optional: number, version: number) =>
  count === 0
    ? 'No questions yet'
    : `${count} question${count === 1 ? '' : 's'} · ${optional} ask${optional === 1 ? 's' : ''} whether ${optional === 1 ? 'it applies' : 'they apply'} · v${version}`
export const SFQ_HELP =
  "What the Score forecast's model answers before the big model: how likely is an AI score of the level set in Settings or more. A photo passes when any question reaches the threshold."
export const SFQ_TAB_QUESTIONS = 'Questions'
export const SFQ_TAB_LEVELS = 'Levels'
export const SFQ_NAME = 'Name'
export const SFQ_REMOVE = 'Remove'
export const SFQ_REMOVE_TITLE = 'Remove question'
export const SFQ_PERSPECTIVE = 'Perspective'
export const SFQ_PERSPECTIVE_NONE = 'None'
export const SFQ_PERSPECTIVE_HINT = 'Recommended, not required'
export const SFQ_QUESTION = 'Question'
export const SFQ_OPTIONAL = 'Optional — ask first whether it applies; when it does not, the question is left out'
export const SFQ_APPLIES = 'Applies?'
export const SFQ_ADD = 'Add question'
export const SFQ_NEW_NAME = 'New question'
export const SFQ_NONE = 'No questions yet.'
export const SFQ_LEVEL = (n: number, name: string) => `Level ${n} · ${name}`
export const SFQ_VERSION_NOTE =
  "Changing a question's text makes a new version. Photos answered with the earlier text keep those answers; going back to it reuses them."
export const SCORE_FORECAST_DOES_NOT_APPLY = 'does not apply'
/** How a sentence names a stage: "turn the Decide profile off". */
export const STAGE_IN_SENTENCE = { culling_profile: 'the Decide profile', score_forecast: 'the Score forecast' } as const
export const STAGE_ENDPOINT = 'Endpoint'
export const STAGE_ENDPOINT_THIS_APP = 'This app'
export const STAGE_ENDPOINT_PARKED = '(parked)'
export const STAGE_PROVIDERS_LINK = 'Add or edit System One providers'
/** AI helpers: who answers each task; providers and models sit in its advanced part. */
export const AI_HELPERS_ROUTE = '/ai-helpers'
export const AI_HELPERS_ADVANCED_ID = 'providers'
export const AI_HELPERS_ADVANCED_ROUTE = `${AI_HELPERS_ROUTE}#${AI_HELPERS_ADVANCED_ID}`
export const AI_HELPERS_SYSTEM_ONE_ROUTE = `${AI_HELPERS_ROUTE}#system-one-providers`
export const THIS_APP_SECTION_ID = 'this-app'
export const AI_HELPERS_THIS_APP_ROUTE = `${AI_HELPERS_ROUTE}#${THIS_APP_SECTION_ID}`
/** AI helpers, advanced part, scrolled to a Decide stage row in Who answers each task. */
export const AI_HELPERS_STAGE_ROUTE = (stage: 'culling_profile' | 'score_forecast') =>
  `${AI_HELPERS_ROUTE}#task-${stage}`
/** AI helpers, advanced part, scrolled to a Decide stage's row in Decide models. */
export const AI_HELPERS_CULLING_MODEL_ROUTE = (stage: 'culling_profile' | 'score_forecast') =>
  `${AI_HELPERS_ROUTE}#stage-${stage}`
export const PROVIDERS_GROUP_OPENAI = 'For descriptions and AI score · OpenAI-compatible'
export const PROVIDERS_GROUP_SYSTEM_ONE = 'For Decide · System One'
export const PROVIDERS_GROUP_SYSTEM_ONE_EMPTY =
  'None. Decide uses this app unless you add a System One endpoint.'
export const PROVIDERS_ADD_SYSTEM_ONE = 'Add a System One endpoint'
export const PROVIDERS_SYSTEM_ONE_MODELS_LABEL = 'Models'
export const PROVIDERS_SYSTEM_ONE_MODELS_HINT = 'Model ids, comma-separated'
export const PROVIDERS_SYSTEM_ONE_USED_BY = (names: string) => `Used by ${names}`
export const PROVIDERS_SYSTEM_ONE_UNUSED = 'No Decide stage uses it'
export const PROVIDERS_ADDRESS_CHANGE_WARNING = (
  photos: number,
  stages: string,
) =>
  `Changing the address makes ${photos.toLocaleString('en-US')} photo${photos === 1 ? '' : 's'} on ${stages} be answered again on the next cull pass (a new address is a new model identity).`
export const STAGE_MODEL_NONE_FOR_PROVIDER = 'No models in this provider yet'
export const STAGE_URL = 'URL'
export const STAGE_URL_PLACEHOLDER = 'http://localhost:11434'
export const STAGE_CHECK = 'Check'
export const STAGE_CHECKING = 'Checking…'
export const STAGE_CHECK_ANSWERS = (models: number) => `Answers · ${models} models`
export const STAGE_CHECK_NO_ANSWER = 'No answer'
export const STAGE_API_KEY = 'API key'
export const STAGE_API_KEY_OPTIONAL = 'Optional'
export const STAGE_API_KEY_SAVED = 'Saved · type a new one to replace'
export const STAGE_API_KEY_REMOVE = 'Remove'
export const STAGE_MODEL = 'Model'
export const STAGE_MODEL_CHOOSE = 'Choose a model…'
export const STAGE_MODEL_NONE_IN_APP = 'No models in this app yet'
export const STAGE_MODEL_CHECK_FIRST = 'Check the URL first'
export const STAGE_MODEL_CONVERTING = (model: string) => `${model} (preparing)`
export const STAGE_ADD_MODEL = 'Add a model to this app'
export const STAGE_THIS_APP = 'this app'
export const STAGE_OFF = 'Off'
export const STAGE_OFF_WITH = (model: string, where: string) => `Off · ${model} on ${where}`
export const STAGE_RUNS = (model: string, where: string) => `${model} on ${where}`
export const STAGE_NO_MODEL = (stage: string) =>
  `No model chosen — jobs won't start until you choose one or turn ${stage} off`
export const STAGE_PARKED = (name: string, stage: string) =>
  `${name} is parked — jobs won't start until you turn it back on, choose another endpoint, or turn ${stage} off`
export const STAGE_REMOVED = (stage: string) =>
  `Its endpoint was removed — jobs won't start until you choose one or turn ${stage} off`
export const STAGE_TURN_PROVIDER_BACK_ON = (name: string) => `Turn ${name} back on`
export const STAGE_CONVERTING = (model: string) => `${model} on this app — `
export const STAGE_STILL_CONVERTING = 'still being prepared'
export const MODEL_CHANGE_TITLE = (stage: string, model: string) => `${stage} now uses ${model}.`
export const MODEL_CHANGE_ANSWERED = (photos: number, previous: string, model: string) =>
  `${photos.toLocaleString('en-US')} ${photos === 1 ? 'photo was' : 'photos were'} answered by ${previous}. Check them again with ${model}? Review and start shows what is redone before anything runs; until then their verdicts stay as they are.`
export const MODEL_CHANGE_UNANSWERED = (stage: string, total: number) =>
  `No photo has been answered by ${stage} yet. Check the ${total.toLocaleString('en-US')} photos? Review and start shows what runs before anything starts.`
export const MODEL_CHANGE_PROCESS = 'Check again with the new model…'
export const MODEL_CHANGE_LATER = 'Later'

// A culling stage that is on but cannot run: Culling tab notes and the dialog before a job starts
export const CULLING_CHECKING = 'Checking Decide models…'
export const CULLING_OPEN_SETTINGS = 'Open Decide models'
export const CULLING_OPEN_PROVIDERS = 'Open AI helpers'
export const CULLING_FIX_IN_SETTINGS = 'Fix in Settings'
export const CULLING_FIX_IN_PROVIDERS = 'Fix in AI helpers'
export const CULLING_CREATE_QUESTIONS = 'Create questions'
export const CULLING_CANCEL = 'Cancel'
export const CULLING_TURN_OFF = { culling_profile: 'Turn Decide profile off', score_forecast: 'Turn Score forecast off' } as const
export const CULLING_PROFILE_OFF_NOTE = 'Decide profile is off.'
export const CULLING_PROFILE_OFF_SUB =
  'Photos get no stars or reject, and only the Score forecast (if on) filters before the big model.'
export const CULLING_PROFILE_UNUSABLE = {
  no_model: () => 'The Decide profile is on but has no model.',
  converting: () => "The Decide profile's model is still being prepared.",
  parked: (name: string) => `${name} is parked.`,
  removed: () => 'Its endpoint was removed.',
} as const
export const CULLING_PROFILE_UNUSABLE_SUB = 'Fix it in AI helpers, or turn the Decide profile off.'
export const CULLING_PROFILE_CONVERTING_SUB = 'It can be used once its install job finishes.'
export const SCORE_FORECAST_UNUSABLE = (why: string) => `Score forecast is on but ${why}.`
export const SCORE_FORECAST_WHY = {
  no_model: 'has no model',
  converting: 'its model is still being prepared',
  parked: (name: string) => `${name} is parked`,
  removed: 'its endpoint was removed',
  no_questions: 'has no questions yet',
} as const
export const STAGE_UNUSABLE_TITLE = {
  no_model: (stage: string) => `${stage} has no model`,
  converting: (stage: string) => `${stage}'s model is still being prepared`,
  parked: (name: string) => `${name} is parked`,
  removed: () => 'Its endpoint was removed',
  no_questions: () => 'Score forecast has no questions',
} as const
export const STAGE_DIALOG_TURN_BACK_ON = 'Turn it back on'
/** How the dialog says what runs the stage, by what is being started. */
export const STAGE_DIALOG_RUNS = {
  start: (stage: string) => `This job runs ${stage} before the big model.`,
  send: (stage: string) => `Sending starts a job that runs ${stage} first.`,
  cull: (stage: string) => `This job runs ${stage}.`,
} as const
export const STAGE_DIALOG_FIX = (stage: string, verb: 'start' | 'send') =>
  `Fix it, or turn ${stage} off and ${verb} without it.`
export const STAGE_DIALOG_WITHOUT_PROFILE = 'Without it, no stars or reject are given.'
export const STAGE_DIALOG_WITHOUT_ANY = (inRange: boolean) =>
  `Without it, every photo${inRange ? ' in the range' : ''} goes to the big model and no stars or reject are given.`
export const STAGE_DIALOG_WITHOUT_FORECAST_RULE = "Without it, the Decide profile's rule decides what goes to the big model."
export const STAGE_DIALOG_WITHOUT_FORECAST_ALL = (inRange: boolean) =>
  `Without it, every photo${inRange ? ' in the range' : ''} goes to the big model.`
export const STAGE_DIALOG_TURN_OFF = { start: 'Turn off and start', send: 'Turn off and send' } as const
export const SCORE_FORECAST_LEVEL = 'Score forecast level'
export const SCORE_FORECAST_LEVEL_LABEL = 'Passes when the chance of an AI score ≥'
export const SCORE_FORECAST_THRESHOLD = 'Score forecast threshold'
export const SCORE_FORECAST_THRESHOLD_LABEL = 'is at least'
export const SCORE_FORECAST_THRESHOLD_INVALID = 'A number from 0 to 1'

// AI helpers → Providers and models → This app card
export const APP_MODELS_SECTION = 'This app'
export const APP_MODELS_LOADING = 'Loading models…'
export const APP_MODELS_EMPTY = 'No models yet.'
export const APP_MODEL_READY = 'Ready'
export const APP_MODEL_CONVERTING = 'Preparing'
export const APP_MODEL_VIEW_JOB = 'View job'
export const APP_MODEL_ADD = 'Add a model'
export const APP_MODEL_ADD_HINT = 'Folder or Hugging Face id'
export const APP_MODEL_NOT_ADDED = '— not added'
export const APP_MODEL_CHOOSE = 'Choose…'
export const APP_MODEL_CHOOSING = 'Choosing…'
export const APP_MODEL_MANUAL = 'Enter a path or Hugging Face id manually'
export const APP_MODEL_INPUT_LABEL = 'Model folder or Hugging Face id'
export const APP_MODEL_INPUT_PLACEHOLDER = 'owner/vision-model'
export const APP_MODEL_ADD_BUTTON = 'Add'
export const APP_MODEL_ADDING = 'Adding…'
export const APP_MODEL_ADD_COST_TITLE = 'Add this model?'
export const APP_MODEL_ADD_COST_BODY =
  'The model’s files are downloaded from Hugging Face, or copied from the folder, into this app’s models folder. ' +
  'A SenseNova GGUF model runs in the SenseNova engine and needs no conversion. Another model is converted once, ' +
  'in the background: Fixer downloads the conversion tools (about 200 MB) the first time, and converting needs the uv tool, ' +
  'an internet connection, and room for the model (a SmolVLM model can need about 4 GB of memory).'
export const APP_MODEL_ADD_COST_CONFIRM = 'Add model'
export const APP_MODEL_ADD_COST_CANCEL = 'Cancel'
export const APP_MODEL_MENU_LABEL = 'Model actions'
export const APP_MODEL_REMOVE_ACTION = 'Remove model…'
export const APP_MODEL_REMOVE_TITLE = (name: string) => `Remove ${name}?`
export const APP_MODEL_REMOVE_CONFIRM = 'Remove model'
export const APP_MODEL_REMOVE_CANCEL = 'Keep it'
export const APP_MODEL_REMOVE_DEPENDENTS = (dependents: string[], name: string) =>
  `${dependents.join(' and ')} ${dependents.length === 1 ? 'reads' : 'read'} its vision tower from ${name}. ` +
  `Remove ${dependents.length === 1 ? dependents[0] : dependents.join(' and ')} first, or keep ${name}.`
export const APP_MODEL_REMOVE_STAGES = (stages: string[], name: string) =>
  `${stages.join(' and ')} ${stages.length === 1 ? 'uses' : 'use'} ${name} today. ` +
  `${stages.length === 1 ? 'It' : 'They'} will have no model until you choose another in Decide models, ` +
  `and runs that need ${stages.length === 1 ? 'it' : 'them'} won’t start.`
export const APP_MODEL_REMOVE_CONVERTING = 'Its install job is cancelled and the files written so far are removed.'
export const APP_MODEL_REMOVE_FILES = (name: string, size: string) =>
  `Its files are deleted from this Mac’s models folder (models/${name}, ${size}).`
export const APP_MODEL_REMOVE_READD_SENSENOVA = (size: string) =>
  `Adding it again downloads ${size} from Hugging Face again.`
export const APP_MODEL_REMOVE_READD_ONNX = 'Adding it again converts the folder or Hugging Face id again (needs uv).'
export const APP_MODEL_REMOVE_BLOCKED = (name: string) =>
  `Blocked: remove the model that reads ${name}’s vision tower first.`
export const APP_MODEL_REMOVED = (name: string) => `${name} was removed.`

// Processing → Settings → About
export const SETTINGS_ABOUT_HEADING = 'About'
export const SETTINGS_ABOUT_VERSION_LABEL = 'Version'
export const SETTINGS_ABOUT_LICENSES_LINK = 'Open source licenses'
export const SETTINGS_ABOUT_LICENSES_UNAVAILABLE =
  'Open source license notices are not available in this build.'
export const SETTINGS_ABOUT_ADOBE_ATTRIBUTION =
  'Adobe and Lightroom Classic are either registered trademarks or trademarks of Adobe in the United States and/or other countries.'
export const SETTINGS_ABOUT_CHECK_UPDATES = 'Check for updates'
export const SETTINGS_ABOUT_UPDATES_UP_TO_DATE = 'You’re on the latest version.'
export const SETTINGS_ABOUT_UPDATES_CHECK_FAILED = "Couldn't check for updates"
export const SETTINGS_ABOUT_NOT_AFFILIATED =
  'Fixer is not affiliated with or endorsed by Adobe.'

// Processing → Settings → Delete all data (packaged app only)
export const SETTINGS_DELETE_ALL_HEADING = 'Delete all data and quit'
export const SETTINGS_DELETE_ALL_DESCRIPTION =
  'Remove everything Fixer stored on this computer — its data folder, logs and web browser data — then quit. Your Lightroom Classic catalog, anything written to it, and your photos are not touched.'
export const SETTINGS_DELETE_ALL_DESCRIPTION_FOLDER =
  'Remove everything Fixer stored on this computer — its data folder, logs and web browser data — then quit. Your photo files, and the ratings Fixer wrote into them, are not touched.'
export const SETTINGS_DELETE_ALL_BUTTON = 'Delete all data and quit…'
export const SETTINGS_DELETE_ALL_CONFIRM_TITLE = 'Delete all data and quit?'
export const SETTINGS_DELETE_ALL_CONFIRM_BODY =
  'This removes Fixer’s data folder, log files and web browser data from this computer, then quits the app. Your Lightroom Classic catalog, ratings and keywords in it, and your photo files are not changed.'
export const SETTINGS_DELETE_ALL_CONFIRM_BODY_FOLDER =
  'This removes Fixer’s data folder, log files and web browser data from this computer, then quits the app. Your photo files and the ratings Fixer wrote into them are not changed.'
export const SETTINGS_DELETE_ALL_CONFIRM_BUTTON = 'Delete and quit'
export const SETTINGS_DELETE_ALL_WORKING = 'Deleting…'

// Review and start: the one way to start work on many photos
export const REVIEW_AND_START_ROUTE = '/review-and-start'
/** `?return=` on a place Review and start sends the photographer to fix something. */
export const REVIEW_AND_START_RETURN_PARAM = 'return'
export const REVIEW_AND_START_RETURN_VALUE = 'review-and-start'
const withReturn = (route: string) => {
  const [path, hash] = route.split('#')
  const sep = path!.includes('?') ? '&' : '?'
  return `${path}${sep}${REVIEW_AND_START_RETURN_PARAM}=${REVIEW_AND_START_RETURN_VALUE}${hash ? `#${hash}` : ''}`
}
export const REVIEW_AND_START_AI_HELPERS_ROUTE = withReturn(AI_HELPERS_ROUTE)
export const REVIEW_AND_START_CULLING_CRITERIA_ROUTE = withReturn('/criteria#culling-profiles')
export const REVIEW_AND_START_PERSPECTIVES_ROUTE = withReturn('/criteria#perspectives')
/** Where a started run is followed: its results page in Activity. */
export const runResultsRoute = (jobId: string) => RUN_RESULT_ROUTE(jobId)

export const REVIEW_AND_START_TITLE = 'Review and start'
export const REVIEW_AND_START_OPEN = 'Review and start…'
export const REVIEW_AND_START_LEAD =
  'What Fixer will do, on which photos, with which models and criteria, and how long it takes. Your choices are kept if you leave.'
export const REVIEW_AND_START_LEAD_LAST = 'Your choices from last time. Change anything before you start.'
export const REVIEW_AND_START_LEAD_DRAFT = 'As you left it. Change anything before you start.'
export const REVIEW_AND_START_LEAD_SAME = 'Same choices as last time. Change anything before you start.'
export const REVIEW_AND_START_DISCARD = 'Discard changes'
export const REVIEW_AND_START_LOADING = 'Loading your request…'

// Home: a new shoot found on sync
export const NEW_SHOOT_OFFER = (count: number, when: string | null) =>
  `${count.toLocaleString('en-US')} new ${count === 1 ? 'photo' : 'photos'}${when ? ` from ${when}` : ''}. Review ${count === 1 ? 'it' : 'them'}?`
export const NEW_SHOOT_FOUND = (archive: 'folder' | 'catalog', folderName: string | null) =>
  `Found when Fixer synced your ${archive}${folderName ? ` · ${folderName}` : ''}`
export const NEW_SHOOT_BADGE = 'New'
export const NEW_SHOOT_SAME_CHOICES = 'Same choices as last time; change anything before starting.'
export const NEW_SHOOT_OPENING = 'Opening…'

export const RS_PHOTOS = 'Photos'
export const RS_SCOPE_ALL = 'The whole archive'
export const RS_SCOPE_FOLDER = 'A folder'
export const RS_SCOPE_DATES = 'A date range'
export const RS_SCOPE_SELECTION = (n: number, label: string | null) =>
  `${label ?? 'The photos you chose'} (${n.toLocaleString('en-US')})`
export const RS_FOLDER_LABEL = 'Folder'
export const RS_FOLDER_CHOOSE = 'Choose a folder'
export const RS_DATES_LABEL = 'Dates'
export const RS_PHOTO_COUNT = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'photo' : 'photos'}`
export const RS_PHOTO_COUNT_PENDING = 'Counting…'

export const RS_FIXER_WILL = 'Fixer will'
export const RS_CAP_CULL = 'Set aside frames'
export const RS_CAP_DESCRIBE = 'Describe'
export const RS_CAP_SCORE = 'Score through perspectives'
export const RS_CULL_FROM_CRITERIA = 'Runs first on every photo, as set in Criteria.'
export const RS_CULL_OFF = 'Off in Criteria: nothing is set aside.'
export const RS_PROFILES_FOR_RUN = 'Decide profiles for this run'
export const RS_PROFILES_FOR_RUN_NOTE = 'Starts with your active profiles; choosing here changes only this run.'
export const RS_PROFILE_ACTIVE = 'active'
export const RS_CULL_CRITERIA = (
  profiles: { name: string; version: number }[],
  forecast: boolean,
  forecastVersion: number | null = null,
) =>
  [
    ...profiles.map((p) => `${p.name} v${p.version}`),
    forecast ? (typeof forecastVersion === 'number' ? `Forecast v${forecastVersion}` : 'Forecast') : null,
  ]
    .filter(Boolean)
    .join(' · ') || 'No Decide profile'
export const RS_CULL_COUNTS = (reused: number, fresh: number, left: number) =>
  `${reused.toLocaleString('en-US')} already decided under these criteria · ${fresh.toLocaleString('en-US')} to check` +
  (left > 0 ? ` · ${left.toLocaleString('en-US')} not checked by this run` : '')
export const RS_DESCRIBE_COUNTS = (reused: number, fresh: number) =>
  `${reused.toLocaleString('en-US')} already described · ${fresh.toLocaleString('en-US')} to describe`
export const RS_SCORE_COUNTS = (reused: number, fresh: number) =>
  `${reused.toLocaleString('en-US')} already scored · ${fresh.toLocaleString('en-US')} to score`
export const RS_REDO_CULL = 'Check every photo again'
export const RS_REDO_DESCRIBE = 'Describe every photo again'
export const RS_REDO_SCORE = 'Score every photo again'
export const RS_MODEL = 'Model'
export const RS_CRITERIA = 'Criteria'
export const RS_MODEL_NAME = (model: string | null, provider: string | null) =>
  model ? `${model}${provider ? ` on ${provider}` : ''}` : 'No model'
export const RS_MODEL_FOR_THIS_RUN = 'for this run only'
export const RS_MODEL_CHANGE = 'Change for this run only'
export const RS_MODEL_USE_DEFAULT = 'Use the model from AI helpers'
export const RS_MODEL_SHARED_NOTE = 'Scoring uses the same model as describing.'
export const RS_PERSPECTIVES_CHANGE = 'Choose perspectives'
export const RS_PERSPECTIVES_ALL = 'Every active perspective'
export const RS_READY = 'Ready'
export const RS_FIX_IN_AI_HELPERS = 'Fix in AI helpers'
export const RS_FIX_IN_CRITERIA = 'Open Criteria'
export const RS_TURN_BACK_ON = 'Turn it back on'
export const RS_CHECKING = 'Checking…'

export const RS_TAKES_ABOUT = 'Takes about'
export const RS_ESTIMATE_MEASURED = 'From your recent runs.'
export const RS_ESTIMATE_TYPICAL = 'A typical estimate; it follows your own runs once some have finished.'
export const RS_ESTIMATE_CULL_NOTE = 'Less if photos are set aside first.'
export const RS_NOTHING_TO_DO = 'Nothing to do: every photo in scope already has this work.'

export const RS_ADVANCED = 'Advanced'
export const RS_MIN_RATING = 'Only photos rated at least'
export const RS_MIN_RATING_ANY = 'Any rating'
export const RS_BACKFILL = 'Only add colours and moods to existing descriptions'
export const RS_BACKFILL_HINT = 'Describes again only photos whose description predates colours and moods.'
export const RS_SEPARATE = 'Run one part on its own'
export const RS_SEPARATE_CULL = 'Set aside frames only'
export const RS_SEPARATE_DESCRIBE = 'Describe only'
export const RS_SEPARATE_SCORE = 'Score only'

export const RS_START = 'Start'
export const RS_STARTING = 'Starting…'
export const RS_BLOCKED = 'Fix the lines marked above, or leave that part out of this run.'
export const RS_STARTED = (n: number) => `Started on ${RS_PHOTO_COUNT(n)}. You can leave this page.`
export const RS_FOLLOW_RUN = 'Follow this run'
export const RS_RETURN_NOTICE = 'Your Review and start choices are kept.'
export const RS_RETURN_BACK = 'Back to Review and start'
export const RS_LIGHTROOM_NOTE = 'Nothing is written to Lightroom or the files from here.'

/** About how long `seconds` takes, rounded the way a person says it. */
export function formatEstimate(seconds: number): string {
  if (seconds < 60) return 'under a minute'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
  const hours = Math.round(minutes / 6) / 10
  return `about ${hours.toLocaleString('en-US')} ${hours === 1 ? 'hour' : 'hours'}`
}
// Activity and run results
export const ACTIVITY_TITLE = 'Activity'
export const ACTIVITY_SUBTITLE =
  'What Fixer is doing and has done. Work carries on while you use the rest of Fixer, and after you close and reopen it.'
export const ACTIVITY_RUNNING_NOW = 'Running now'
export const ACTIVITY_NOTHING_RUNNING = 'Nothing is running.'
export const ACTIVITY_PAST_RUNS = 'Past runs'
export const ACTIVITY_NO_PAST_RUNS = 'Nothing has run yet. Runs you start, and preparing your photos, show here.'
export const ACTIVITY_SHOW_MORE = 'Show more'
export const ACTIVITY_LOAD_FAILED = 'Could not load Activity:'
export const RUN_FIELD_PHOTOS = 'Photos'
export const RUN_FIELD_DOES = 'Fixer will'
export const RUN_FIELD_AI = 'AI'
export const RUN_FIELD_SO_FAR = 'So far'
export const RUN_FIELD_WHEN = 'When'
export const RUN_STOP = 'Stop'
export const RUN_RESUME = 'Resume'
export const RUN_OPEN_RESULT = 'Open result'
export const RUN_OPEN_SO_FAR = 'Open what’s done'
export const RUN_BACK_TO_ACTIVITY = '‹ Activity'
export const RUN_TECHNICAL_DETAILS = 'Technical details'
export const RUN_TECHNICAL_DETAILS_OPEN = (what: string) => `Log and data of ${what}`
const isAre = (n: number) => (n === 1 ? 'is' : 'are')
export const RUN_STOPPED_KEEPS = (done: number) =>
  `The ${countOf(done, 'photo', 'photos')} already done ${isAre(done)} kept; Resume continues with the same request.`
/** On a run whose other photos were already done: how many it works on itself, or worked on once it finished. */
export const RUN_CHECKED_FEWER = (checked: number, photos: number, decides: boolean, finished: boolean) => {
  const rest = photos - checked
  const verb = rest === 1 ? 'was' : 'were'
  const does = decides ? (finished ? 'checked' : 'checks') : finished ? 'worked on' : 'works on'
  const already = decides ? 'already decided' : 'already done'
  return `It ${does} ${countOf(checked, 'photo', 'photos')}; the other ${rest.toLocaleString('en-US')} ${verb} ${already}.`
}
/** Of the photos still to do, the ones the run kept and has not finished with: "3 of them kept and not described yet". */
export const RUN_KEPT_NOT_YET = (kept: number, toDo: number, made: string) =>
  `${kept === toDo ? 'all of them' : `${kept.toLocaleString('en-US')} of them`} kept and not ${made} yet`
/** A follow-up of a run, such as a write to Lightroom from its page. */
export const RUN_FOLLOW_UP = (what: string, status: string) => `Then: ${what} · ${status}`
export const RUN_STILL_TO_DO = (n: number) => `${n.toLocaleString('en-US')} still to do`
export const RUN_FILLING_IN = 'Filling in'
/** While Fixer still reads the files, `total` is the photos found so far. */
export const RUN_PREPARED_OF = (prepared: number, total: number, reading: boolean) =>
  reading
    ? `Your photos: ${prepared.toLocaleString('en-US')} prepared of ${total.toLocaleString('en-US')} found so far.`
    : `Your photos: ${prepared.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} prepared.`
/** `total` is null while the run's photos are still being found. */
export const RUN_CHECKED_OF = (checked: number, total: number | null) =>
  total === null
    ? `Checked ${checked.toLocaleString('en-US')} so far.`
    : `Checked ${checked.toLocaleString('en-US')} of ${total.toLocaleString('en-US')}.`
export const RUN_ARCHIVE_PREPARED_OF = (prepared: number, total: number, reading: boolean) =>
  reading
    ? `The whole archive: ${prepared.toLocaleString('en-US')} prepared of ${total.toLocaleString('en-US')} found so far; Fixer is still reading your files. It goes on being prepared after this run; Home offers the rest when it is ready.`
    : `The whole archive: ${prepared.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} prepared. It goes on being prepared after this run; Home offers the rest when it is ready.`
export const RUN_DONE_OF = (done: number, total: number) =>
  `${done.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} done; these are below.`
export const RUN_RUNNING_NOW = 'running now.'
export const RUN_NOT_FOUND = 'This run is not in Activity any more.'
export const RUN_NO_PHOTOS = 'This run does not work on a set of photos, so it has no photos to show.'
export const RUN_CHOOSING_PHOTOS = 'Fixer is choosing the photos for this run; they show here once it starts on them.'
export const RUN_STOPPED_BEFORE_PHOTOS = 'This run stopped before it chose its photos.'
export const RUN_DISAGREE_HINT = 'Disagree with a decision? Open the photo to see why.'
export const RUN_TAB_ALL = 'All'
export const RUN_TAB_KEPT = 'Kept'
export const RUN_TAB_SET_ASIDE = 'Set aside'
export const RUN_TAB_TO_DO = 'Still to do'
export const RUN_GRID_EMPTY = 'No photos here.'
export const RUN_NOTICE_OPEN_RESULT = 'Open result'
export const RUN_NOTICE_OPEN_ACTIVITY = 'Open Activity'
export const RUN_NOTICE_DISMISS = 'Dismiss'
export const RUN_NOTICE_RECOVERED = 'Fixer reopened and is continuing the work it was doing.'

// Lightroom marks: Settings, the write preview, and what a run wrote
export const SETTINGS_ROUTE = '/settings'
export const SETTINGS_TITLE = 'Settings'
export const SETTINGS_LEAD = 'The archive, the app and what Fixer may write to Lightroom.'
export const SETTINGS_GENERAL = 'General'
export const SETTINGS_GENERAL_LEAD = 'The catalog and application preferences.'
export const SETTINGS_CATALOG_CACHE = 'Catalog cache'
export const LIGHTROOM_MARKS_SECTION = 'Lightroom marks'
export const LIGHTROOM_MARKS_LEAD =
  'Nothing changes in Lightroom or your files unless you allow it here, and then only after you see a preview.'
export const LIGHTROOM_MARKS_OPEN_SETTINGS = 'Settings → Lightroom marks'
export const WRITE_TO_LIGHTROOM = 'Write to Lightroom…'
export const WRITE_TO_FILES = 'Write to the files…'
export const WRITE_PREVIEW_TITLE_LR = 'Write to Lightroom Classic?'
export const WRITE_PREVIEW_TITLE_FILES = 'Write to your photo files?'
export const WRITE_PREVIEW_LOADING = 'Reading what Lightroom has now…'
export const WRITE_PREVIEW_LOADING_FILES = 'Reading what your files have now…'
export const WRITE_PREVIEW_READ_FAILED_LR = 'Fixer could not read Lightroom Classic, so it cannot tell what would change:'
export const WRITE_PREVIEW_READ_FAILED_FILES = 'Fixer could not read your photo files, so it cannot tell what would change:'
export const WRITE_PREVIEW_STARS = (n: number) => `${countOf(n, 'photo gets', 'photos get')} stars`
export const WRITE_PREVIEW_STARS_REMOVED = (n: number) => `${countOf(n, 'photo loses', 'photos lose')} the stars Fixer wrote`
export const WRITE_PREVIEW_REJECT = (n: number) => `${countOf(n, 'photo gets', 'photos get')} the reject`
export const WRITE_PREVIEW_REJECT_SET_ASIDE_BY_YOU = (n: number) =>
  `${n === 1 ? 'One of them is a photo' : `${n.toLocaleString('en-US')} of them are photos`} you set aside yourself; Fixer never gives ${n === 1 ? 'it' : 'them'} stars.`
export const WRITE_PREVIEW_REJECT_REMOVED = (n: number) => `${countOf(n, 'photo loses', 'photos lose')} the reject Fixer wrote`
export const WRITE_PREVIEW_NOTHING = 'Nothing would change: every photo already has these marks, or has your own.'
export const WRITE_PREVIEW_OF = (changed: number, photos: number) =>
  `${countOf(changed, 'photo', 'photos')} of ${photos.toLocaleString('en-US')} change:`
export const WRITE_PREVIEW_PROTECTED = (n: number) =>
  `${countOf(n, 'photo is', 'photos are')} protected: you marked ${n === 1 ? 'it' : 'them'} yourself, and Fixer leaves ${n === 1 ? 'it' : 'them'} as ${n === 1 ? 'it is' : 'they are'}.`
export const WRITE_PREVIEW_PROTECTED_KIND = (kind: 'stars' | 'reject') =>
  kind === 'stars' ? 'your rating' : 'your flag'
export const WRITE_PREVIEW_NOT_FOUND = (n: number) => `${countOf(n, 'photo is', 'photos are')} no longer in the catalog.`
export const WRITE_PREVIEW_UNDO_NOTE = 'Each change can be undone from the photo, or all together from the results page.'
export const WRITE_PREVIEW_CLOSE_LR = 'Lightroom Classic has to be closed while Fixer writes.'
export const WRITE_PREVIEW_CONFIRM = (n: number) => `Write ${countOf(n, 'photo', 'photos')}`
export const WRITE_PREVIEW_CANCEL = 'Cancel'
export const WRITE_PREVIEW_STARS_SAMPLE = (stars: number) => `gets ${'★'.repeat(Math.max(1, stars))}`
export const WRITE_PREVIEW_REJECT_SAMPLE = 'gets the reject'
export const WRITE_PREVIEW_STARS_REMOVED_SAMPLE = 'loses its stars'
export const WRITE_PREVIEW_REJECT_REMOVED_SAMPLE = 'loses the reject'
export const RUN_LIGHTROOM_NOT_ALLOWED_LR = 'Nothing is written to Lightroom. To allow it, open'
export const RUN_LIGHTROOM_NOT_ALLOWED_FILES = 'Nothing is written to your files. To allow it, open'
export const RUN_LIGHTROOM_NOTHING_YET_LR = 'Nothing written to Lightroom yet.'
export const RUN_LIGHTROOM_NOTHING_YET_FILES = 'Nothing written to your files yet.'
export const RUN_LIGHTROOM_WROTE_LR = (n: number, when: string) =>
  `Written to Lightroom ${when}: ${countOf(n, 'photo', 'photos')} still have what this run wrote.`
export const RUN_LIGHTROOM_WROTE_FILES = (n: number, when: string) =>
  `Written to your files ${when}: ${countOf(n, 'photo', 'photos')} still have what this run wrote.`
export const RUN_LIGHTROOM_UNDONE_LR = 'Undone: Lightroom has what it had before this run wrote to it.'
export const RUN_LIGHTROOM_UNDONE_FILES = 'Undone: your files have what they had before this run wrote to them.'
export const RUN_LIGHTROOM_WRITING = 'Writing…'
export const UNDO_RUN = 'Undo everything this run wrote…'
export const UNDO_RUN_TITLE = 'Undo everything this run wrote?'
export const UNDO_RUN_LOADING = 'Reading what is there now…'
export const UNDO_RUN_LEAD = (n: number) =>
  `This run wrote to ${countOf(n, 'photo', 'photos')} that still have its marks. Undo puts back what was there before:`
export const UNDO_RUN_STARS = (n: number) => `${countOf(n, 'photo gets', 'photos get')} its earlier rating back`
export const UNDO_RUN_REJECT = (n: number) => `${countOf(n, 'photo gets', 'photos get')} its earlier flag back`
export const UNDO_RUN_CHANGED_SINCE = (n: number) =>
  `${countOf(n, 'photo was', 'photos were')} changed by you since; Fixer leaves ${n === 1 ? 'it' : 'them'} as you have ${n === 1 ? 'it' : 'them'}.`
export const UNDO_RUN_FAILED = (n: number) => `${countOf(n, 'photo', 'photos')} could not be undone; try again.`
export const UNDO_RUN_CONFIRM = (n: number) => `Undo ${countOf(n, 'photo', 'photos')}`
export const UNDO_RUN_NOTHING = 'Nothing to undo: every photo this run wrote was changed since.'
export const WRITTEN_BY_FIXER_LR = 'Written to Lightroom'
export const WRITTEN_BY_FIXER_FILE = 'Written to the file'
export const WRITTEN_BY_FIXER_NOTHING = 'Fixer has written nothing to this photo. Nothing is written without a preview.'
export const WRITTEN_BY_FIXER_STARS = 'Stars'
export const WRITTEN_BY_FIXER_REJECT = 'Reject'
export const WRITTEN_BY_FIXER_RUN = 'by'
export const WRITTEN_BY_FIXER_EARLIER_RUN = 'before runs were recorded'
export const LIGHTROOM_READ_FAILED = 'Fixer could not read Lightroom Classic for this photo:'
export const KEEP_REMOVE_REJECT_LABEL = 'Fixer wrote a reject on this photo in Lightroom.'
export const KEEP_REMOVE_REJECT_LABEL_FILES = 'Fixer wrote a reject into this photo’s file.'
export const KEEP_REMOVE_REJECT = 'Also remove the reject Fixer wrote…'

// AI helpers: who answers each task, its last test, Test again and what failed
export const AI_HELPERS_TITLE = 'AI helpers'
export const AI_HELPERS_LEAD =
  'Who answers each task. Test again sends one of your photos and shows the answer, or names what failed.'
/** The tasks the describe model answers where it is shown: both on AI helpers, the chosen ones in setup. */
export type VisionTasks = { describe: boolean; score: boolean }
export const BOTH_VISION_TASKS: VisionTasks = { describe: true, score: true }
/** "describing and scoring", "describing" or "scoring". */
export const visionTasksDoing = (t: VisionTasks) =>
  t.describe && t.score ? 'describing and scoring' : t.describe ? 'describing' : 'scoring'
export const AI_HELPERS_DESCRIBE = (t: VisionTasks = BOTH_VISION_TASKS) =>
  t.describe && t.score ? 'Describe and score' : t.describe ? 'Describe' : 'Score'
export const AI_HELPERS_DESCRIBE_LEAD = (t: VisionTasks = BOTH_VISION_TASKS) =>
  t.describe && t.score
    ? 'Writes what is in each photo, then scores it through your perspectives. Both use this model.'
    : t.describe
      ? 'Writes what is in each photo with this model.'
      : 'Scores each photo through your perspectives with this model.'
export const AI_HELPERS_SET_ASIDE = 'Set aside frames'
export const AI_HELPERS_SET_ASIDE_LEAD = 'Sets aside frames not worth your time, before anything else runs on a photo.'
export const AI_HELPERS_ONLINE = 'Photos sent online'
export const AI_HELPERS_ONLINE_LEAD =
  'Fixer sends a photo to an online service only after you agree. You can withdraw it at any time; runs that need it then pause.'
export const AI_HELPERS_ONLINE_NONE = 'No online service is set up. Your photos stay on this Mac and your network.'
export const AI_HELPERS_ADVANCED = 'Providers and models'
export const AI_HELPERS_ADVANCED_LEAD = 'The services and models in this app, fallback order, and which Decide model answers each stage.'
export const AI_HELPERS_MODEL = 'Model'
export const AI_HELPERS_LAST_TEST = 'Last test'
export const AI_HELPERS_NOT_TESTED = 'Not tested yet with one of your photos.'
export const AI_HELPERS_NO_MODEL = (t: VisionTasks = BOTH_VISION_TASKS) =>
  `No AI helper is connected for ${visionTasksDoing(t)} photos yet. Connect the server that runs your model here, add the model, then test it.`
export const AI_HELPERS_ADD_MODEL_TO = (provider: string) => `Add the model ${provider} runs`
export const AI_HELPERS_TEST_AGAIN = 'Test again'
export const AI_HELPERS_TESTING = 'Sending a photo…'
export const AI_HELPERS_TEST_NOTE = 'Sends one of your photos and shows what the model answers.'
export const AI_HELPERS_ANSWERED = (when: string) => `It answered, ${when}.`
export const AI_HELPERS_FAILED = (when: string) => `It did not answer, ${when}.`
export const AI_HELPERS_PROBLEM_WITH = 'Problem with:'
export const AI_HELPERS_CHANGE_MODEL = 'Use another model'
export const AI_HELPERS_CHOOSE_MODEL = 'Choose a model…'
export const AI_HELPERS_TEST_AND_USE = 'Test and use it'
export const AI_HELPERS_SAVED = 'It answered. Saved: describing and scoring use it from now on.'
export const AI_HELPERS_NOT_SAVED = 'Not saved. The model in use stays as it was.'
export const AI_HELPERS_CONSENT = (name: string) =>
  `I agree that my photos are sent to ${name} to describe and score them. I can withdraw this here.`
export const AI_HELPERS_CONSENT_GIVEN = (when: string) => `Agreed ${when}`
export const AI_HELPERS_CONSENT_NOT_GIVEN = 'Not agreed: no photo is sent'
export const AI_HELPERS_AGREE = 'Agree'
export const AI_HELPERS_WITHDRAW = 'Withdraw'
export const AI_HELPERS_IN_USE = 'describes and scores'
export const AI_HELPERS_CHECK_AGAIN = 'Check again'
export const AI_HELPERS_STAGE_READY = 'Ready'
export const AI_HELPERS_STAGE_OFF = 'Off'
export const AI_HELPERS_WHERE = { this_mac: 'On this Mac', your_network: 'On your network', online: 'Online' } as const
export const AI_HELPERS_PARKED = 'Turned off'
/** What failed, by layer. */
export const AI_LAYER_LABEL: Record<string, string> = {
  address: 'Address',
  not_answering: 'Not answering',
  key: 'Key',
  billing: 'Billing',
  model: 'Model',
  limit: 'Limit',
  consent: 'Your agreement',
  photo: 'Photo',
  answer: 'Answer',
}

// A run that paused on an AI failure, or waits for a limit or an AI helper
export const RUN_PAUSE_KEPT = (done: number, toDo: number) =>
  `The ${countOf(done, 'photo', 'photos')} already done ${isAre(done)} kept. The ${countOf(toDo, 'photo', 'photos')} still to do ${toDo === 1 ? 'waits' : 'wait'} here.`
export const RUN_RETRY = 'Retry'
export const RUN_RETRY_WHEN_LIMIT_RESETS = 'Retry when the limit resets'
export const RUN_SWITCH_MODEL = 'or switch model for this run:'
export const RUN_SWITCH_MODEL_CONTINUE = 'Continue with it'
export const RUN_SWITCH_MODEL_NOTE = 'Only this run uses it; AI helpers keeps the model you chose for every run.'
export const RUN_OPEN_AI_HELPERS = 'Open AI helpers'
export const RUN_WAIT_LIMIT = (name: string, left: string) =>
  `${name} lets your key send a set number of photos in a while. Fixer continues on its own in ${left}; nothing is lost.`
export const RUN_WAIT_AI_HELPER =
  'These photos get their description and score once an AI helper can read photos. Fixer continues on its own.'
/** `found` is the archive's photos found so far; null when not known. */
export const RUN_WAIT_READING = (found: number | null) =>
  found === null
    ? 'Waiting for Fixer to finish reading your files'
    : `Waiting for Fixer to finish reading your files (${found.toLocaleString('en-US')} found so far)`
export const RUN_WAIT_CULLING_MODEL = (model: string | null) =>
  `Waiting for ${model ?? 'the Decide model'} to finish preparing on this Mac. Nothing runs on a photo before it sets aside frames; this goes on by itself.`

// Criteria: culling profiles, the Forecast and perspectives, each saved as a version for the next run
export const NAV_CRITERIA = 'Criteria'
export const CRITERIA_ROUTE = '/criteria'
export const CRITERIA_TITLE = 'Criteria'
export const CRITERIA_LEAD =
  'Starting criteria from Fixer, not learned from you. Edit them anytime; changes apply from the next run.'
export const CRITERIA_PROFILES = 'Decide profiles'
export const CRITERIA_PROFILES_LEAD =
  'Questions the Decide model answers for every photo, and the rule that sets photos aside.'
export const CRITERIA_PROFILE_ACTIVE = (name: string) => `${name} active`
export const CRITERIA_ACTIVE = 'Active'
export const CRITERIA_OFF = 'Off'
export const CRITERIA_NOT_MEASURED = 'Not measured against AI scores'
export const CRITERIA_EDIT = 'Edit'
export const CRITERIA_EDIT_RUBRIC = 'Edit rubric'
export const CRITERIA_DUPLICATE = 'Duplicate'
export const CRITERIA_HISTORY = 'History'
export const CRITERIA_PROFILE_SUMMARY = (questions: number, saved: string) =>
  `${questions} ${questions === 1 ? 'question' : 'questions'} · saved ${saved}`
export const CRITERIA_CULLING_ON = 'Use Decide profiles'
export const CRITERIA_CULLING_SETS_ASIDE = 'Decide sets photos aside (otherwise it only marks them)'
export const CRITERIA_DUPLICATE_HINT = 'Duplicate a profile to try a variation; several can be active at once.'
export const CRITERIA_NEW_BLANK_PROFILE = 'New blank profile'
export const CRITERIA_NEW_PROFILE_NAME = 'New Decide profile'
export const CRITERIA_COMBINE_TITLE = 'With several profiles active'
export const CRITERIA_COMBINE_ANY = 'Set aside if any active profile says so'
export const CRITERIA_COMBINE_ALL = 'Set aside only if all active profiles say so'
export const CRITERIA_FOLLOWS_RUBRIC = (perspective: string) => `Follows the ${perspective} rubric`
export const CRITERIA_WRITTEN_BY_YOU = 'Written by you'
export const CRITERIA_UNLINK_NOTE =
  'Editing a question by hand unlinks it: Fixer then no longer offers to update it from its rubric.'
export const CRITERIA_FOLLOW_TITLE = 'Its forecast question'
export const CRITERIA_FOLLOW_ASK = (name: string) => `Update the ${name} forecast question to match the new rubric?`
export const CRITERIA_FOLLOW_BEFORE = 'Before'
export const CRITERIA_FOLLOW_AFTER = 'After'
export const CRITERIA_FOLLOW_UPDATE = 'Update it too'
export const CRITERIA_FOLLOW_KEEP = 'Keep the current question'
export const CRITERIA_FOLLOW_CHOOSE = 'Choose whether to update its forecast question before saving.'
export const CRITERIA_FOLLOW_HAND_WRITTEN = (name: string) =>
  `You wrote the ${name} forecast question by hand, so Fixer leaves it as it is. Edit it under Forecast.`
export const CRITERIA_FOLLOW_LEVEL = (level: number, text: string) => `Level ${level}: ${text}`
export const CRITERIA_SAVED_WITH_FORECAST = (what: string, forecastVersion: number) =>
  `${what} and Forecast v${forecastVersion} saved. They apply from the next run; photos already checked keep their decision.`
export const CRITERIA_FORECAST = 'Forecast'
export const CRITERIA_FORECAST_LEAD =
  'A pre-check on photos the Decide profile keeps. Photos not likely to reach the score on any active perspective are set aside before they are described.'
export const CRITERIA_FORECAST_ON = 'Use the Forecast'
export const CRITERIA_FORECAST_SUMMARY = (level: number, threshold: number) =>
  `Keep photos with at least a ${Math.round(threshold * 1000) / 10}% chance of reaching ${level}+ on one active perspective.`
export const CRITERIA_FORECAST_OFF = 'The Forecast is off: photos the Decide profile keeps all go on to be described.'
export const CRITERIA_FORECAST_LEVEL = 'Aims at'
export const CRITERIA_FORECAST_THRESHOLD = 'Keeps photos with at least this chance (%)'
export const CRITERIA_PERSPECTIVES = 'Perspectives'
export const CRITERIA_PERSPECTIVES_LEAD = 'The lenses each kept photo is scored through, 1 to 10. Each one has a rubric.'
export const CRITERIA_PERSPECTIVE_NAME = 'Name'
export const CRITERIA_PERSPECTIVE_DESCRIPTION = 'Description'
export const CRITERIA_RUBRIC = 'Rubric (markdown)'
export const CRITERIA_SAVE = 'Save'
export const CRITERIA_SAVING = 'Saving…'
export const CRITERIA_CANCEL = 'Cancel'
export const CRITERIA_RESTORE_FIXER = 'Restore Fixer’s version'
export const CRITERIA_RESTORED_FIXER = 'Restored Fixer’s version'
export const CRITERIA_WENT_BACK = (version: number) => `Went back to v${version}`
export const CRITERIA_LOADED_NOTE = (note: string) =>
  `${note}: loaded into the editor. Save to keep it as a new version; nothing is deleted.`
export const CRITERIA_SAVE_NOTE =
  'Saving makes a new version and applies from the next run. Photos already checked keep their decision until you apply it to them.'
export const CRITERIA_SAVED = (what: string) =>
  `${what} saved. It applies from the next run; photos already checked keep their decision.`
export const CRITERIA_SAVED_OFF = (what: string) => `${what} saved. It is off: it applies from the first run after you turn it on.`
export const CRITERIA_SAVED_SETUP = 'Saved. It applies from the next run; photos already checked keep their decision.'
export const CRITERIA_APPLY = 'Apply to photos already checked…'
export const CRITERIA_CLOSE = 'Close'
export const CRITERIA_UNSAVED = 'You have unsaved changes to your criteria. Leave without saving?'
export const CRITERIA_LOAD_FAILED = 'Could not load Criteria:'
export const CRITERIA_IMPACT_TITLE = (scope: string, photos: number) =>
  `If you apply this to ${scope} (${photos} ${photos === 1 ? 'photo' : 'photos'} already checked)`
export const CRITERIA_IMPACT_PENDING = 'Working out what this would change…'
export const CRITERIA_IMPACT_NONE_CHECKED = 'No photo has been checked yet, so nothing changes now.'
export const CRITERIA_NO_AI = 'No AI · instant'
export const CRITERIA_NEEDS_AI = 'Needs AI'
export const CRITERIA_IMPACT_NO_CHANGE = 'No photo would change decision.'
export const CRITERIA_IMPACT_INSTANT = (scope: string, toKept: number, toSetAside: number) =>
  `In ${scope}: ${toKept} set aside would be kept and ${toSetAside} kept would be set aside.`
export const CRITERIA_IMPACT_NO_AI_NEEDED = 'No AI needed.'
export const CRITERIA_IMPACT_RUBRIC_UNCHANGED = 'The rubric text is unchanged, so scores stay as they are.'
export const CRITERIA_IMPACT_LATER = 'How many photos change decision is known once the AI has answered the changed questions.'
export const CRITERIA_IMPACT_ANSWERS = (photos: number) =>
  `Needs new answers from the AI for ${photos} ${photos === 1 ? 'photo' : 'photos'}.`
export const CRITERIA_IMPACT_SCORES = (photos: number) =>
  `Needs new scores from the AI for ${photos} ${photos === 1 ? 'photo' : 'photos'}.`
export const CRITERIA_IMPACT_TIME = (estimate: string) => `Takes ${estimate} on this Mac, only when you apply it.`
export const CRITERIA_CHECKED_TITLE = 'Photos already checked'
export const CRITERIA_CHECKED_LEAD = 'Each keeps the decision it was made under until you apply newer criteria to it.'
export const CRITERIA_CHECKED_NONE = 'No photo has been checked yet.'
export const CRITERIA_CHECKED_SCOPE = (name: string, photos: number) => `${name} · ${photos} ${photos === 1 ? 'photo' : 'photos'}`
export const CRITERIA_CHECKED_DEFAULT_NAME = 'Photos checked last'
export const CRITERIA_NEWER_SAVED = 'Newer criteria saved'
export const CRITERIA_OTHER_CRITERIA = 'Made under other criteria'
export const CRITERIA_UP_TO_DATE = 'Up to date'
export const CRITERIA_COSTS_TITLE = 'What a change costs'
export const CRITERIA_COSTS_INSTANT =
  'Changing a rule, the Forecast’s chance or level, or which profiles are active re-decides from answers Fixer already has.'
export const CRITERIA_COSTS_AI = 'Changing a question, its levels or a rubric needs new answers or scores from the AI.'
export const CRITERIA_COSTS_LIGHTROOM = 'Either way, Lightroom gets nothing until you have seen a preview.'
export const CRITERIA_HISTORY_TITLE = (name: string) => `${name}: history`
export const CRITERIA_HISTORY_LEAD = 'Every save is a version. Going back to one saves it again as a new version.'
export const CRITERIA_FIXERS_VERSION = 'Fixer’s version'
export const CRITERIA_CURRENT = 'Current'
export const CRITERIA_FULL_TEXT = 'Full text'
export const CRITERIA_GO_BACK = (version: number) => `Go back to v${version}…`
export const CRITERIA_HISTORY_LOADING = 'Loading history…'
export const CRITERIA_VERSION_DATE = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
/** `Default Decide profile v3 · Forecast v2`. */
export const CRITERIA_REFS = (refs: readonly { name: string; version: number }[]) =>
  refs.length ? refs.map((r) => `${r.name} v${r.version}`).join(' · ') : 'no Decide criteria'
export const CRITERIA_MADE_UNDER = (madeUnder: string, current: string) => `Made under ${madeUnder}; current is ${current}.`
export const CRITERIA_MADE_UNDER_CURRENT = (madeUnder: string) => `Made under ${madeUnder}, the current criteria.`
export const CRITERIA_MADE_UNDER_LATEST = (madeUnder: string) => `Made under ${madeUnder}, each at its latest version.`
export const CRITERIA_DECIDED_CULLING_OFF = (current: string) => `Decided while Set aside frames was off; current is ${current}.`
export const CRITERIA_DECIDED_CULLING_STILL_OFF = 'Decided while Set aside frames was off, so nothing was set aside.'
/** `Decide profiles: Street, Weddings · set aside if any says so · chosen for this run`. */
export const RUN_CULLING_PROFILES = (p: { names: readonly string[]; combine: 'any' | 'all'; chosen_for_run: boolean }) =>
  `Decide profiles: ${p.names.join(', ')}` +
  (p.names.length > 1 ? (p.combine === 'any' ? ' · set aside if any says so' : ' · set aside only if all say so') : '') +
  (p.chosen_for_run ? ' · chosen for this run' : '')
export const CRITERIA_REDECIDE = 'Re-decide (no AI)'
export const CRITERIA_RUN_AGAIN = (current: string) => `Run again with ${current}`
export const CRITERIA_ROUTE_PROFILES = '/criteria#culling-profiles'
export const CRITERIA_ROUTE_FORECAST = '/criteria#forecast'
export const CRITERIA_ROUTE_PERSPECTIVES = '/criteria#perspectives'
/** The Criteria page with one version of a criterion open, read only. */
export const criterionVersionRoute = (kind: string, subject: string, version: number | null) =>
  `/criteria?history=${encodeURIComponent(`${kind}:${subject}`)}${version === null ? '' : `&version=${version}`}`
export const RS_REDECIDE_ONLY = 'Only decide again from stored answers (no AI)'
export const RS_REDECIDE_COUNTS = (redecided: number, answersNeeded: number) =>
  `${redecided} re-decided from stored answers, no AI` +
  (answersNeeded ? ` · ${answersNeeded} need new answers and are left to do` : '')
export const RS_REDECIDE_TAKES = 'A few seconds. No AI needed.'

// Setup on Home
export const SETUP_TITLE = 'Setup'
export const SETUP_LEAD =
  'Fixer goes through your archive with criteria you can read and edit. It sets aside frames not worth your time, describes and scores the rest through perspectives you choose, and brings back strong work you’ve overlooked. Nothing changes in Lightroom unless you allow it.'
export const SETUP_CHANGE = 'Change…'
export const SETUP_CONTINUE = 'Continue'
export const SETUP_WELCOME_BACK = (step: number) => `Welcome back. Your choices are kept and you are on step ${step}.`
export const SETUP_WELCOME_BACK_PREPARING = (percent: number) =>
  `Preparation is continuing from where it stopped (${percent}%).`
export const SETUP_OK = 'OK'
export const SETUP_REOPENED_NOTICE = 'Setup, reopened with your current choices. What you change here applies from the next run.'
export const SETUP_REOPENED_CLOSE = 'Close setup'
export const SETUP_REOPEN = 'Reopen setup'
export const SETUP_ARCHIVE_TITLE = 'Choose where your photos are'
export const SETUP_ARCHIVE_PREPARING = (percent: number) => `Preparing your photos · ${percent}%. You can carry on setting up.`
export const SETUP_ARCHIVE_PREPARED = 'Your photos are prepared.'
export const SETUP_ARCHIVE_PHOTOS = (n: number) => `${n.toLocaleString('en-US')} photos`

export const SETUP_CAPABILITIES_TITLE = 'Choose what Fixer does for you'
export const SETUP_CAPABILITIES_LEAD =
  'Each one works on its own. Untick what you don’t want; you can turn any of them on later.'
export const SETUP_EXAMPLE = 'Example'
export const SETUP_EXAMPLE_FROM_YOUR_MODEL = 'From your model, on one of your photos'
export const SETUP_NEEDS = 'Needs:'
export const SETUP_NOTHING_CHOSEN = 'Nothing chosen'
export const SETUP_TURN_ON_SCORING = 'Turn on scoring to use it.'
export type SetupCapabilityId = 'cull' | 'describe' | 'score' | 'rediscover'
export const SETUP_CAPABILITIES: readonly {
  id: SetupCapabilityId
  title: string
  body: string
  needs: string
  example: string
  requires?: SetupCapabilityId
}[] = [
  {
    id: 'cull',
    title: 'Set aside frames not worth your time',
    body: 'Answers your Decide questions for every photo and sets aside the ones your rule says fail, before anything else runs. You can keep any of them.',
    needs: 'a Decide model that runs on this Mac; no photo leaves it.',
    example:
      'Set aside · Point of tension: "people or objects present, but nothing between them" · Connotation: "nothing suggested beyond what is shown". Your rule sets aside photos low on both.',
  },
  {
    id: 'describe',
    title: 'Describe',
    body: 'Writes a description of each kept photo: subject, light, composition, mood. Descriptions are searchable.',
    needs: 'a vision model, on this Mac or online.',
    example:
      '"Night street scene: a figure seen from behind in front of a cinema mural; warm light from the left, deep shadow on the right. Quiet, a little lonely."',
  },
  {
    id: 'score',
    title: 'Score through your perspectives',
    body: 'Scores each kept photo from 1 to 10 through every perspective you choose, with the reasons behind each score.',
    needs: 'a vision model, on this Mac or online. It can be the same one that describes.',
    example:
      'Street · 8/10: "the gesture and the mural answer each other; the bright sign on the right pulls the eye away." Framing · 6/10: "the horizon tilts without purpose."',
  },
  {
    id: 'rediscover',
    title: 'Rediscover your archive',
    body: 'Brings back strong photos you haven’t posted and shows what recurs across your best work.',
    needs: 'no AI of its own: it reads the scores.',
    requires: 'score',
    example:
      '"14 photos from 2019 score 8 or more on Street and were never posted." "Night, a single figure and strong side light recur across your best work."',
  },
]
export const SETUP_CULL_NEEDS_MODEL = (o: { name: string; download_mb: number; licence: string }) =>
  `${o.name}, a Decide model downloaded once from Hugging Face: about ${o.download_mb} MB. It runs on this Mac; no photo leaves it. Licence ${o.licence}.`
export const SETUP_CULL_NEEDS_OWN = 'a Decide model you add. Fixer has none it can offer yet.'

export const SETUP_AI_TITLE = 'Connect the AI each one needs'
export const SETUP_AI_CULL = 'Set aside frames'
export const SETUP_AI_DECIDE_MODEL_SUBTITLE = (name: string) =>
  `${name} answers your Decide questions and the Forecast, on this Mac.`
export const SETUP_AI_DECIDE_MODEL_ADD = 'Download'
export const SETUP_AI_DECIDE_MODEL_SIZE = (mb: number) => `About ${mb} MB`
export const SETUP_AI_DECIDE_MODEL_SOURCE = (repository: string) => `From ${repository} on Hugging Face.`
export const SETUP_AI_DECIDE_MODEL_LICENCE = (licence: string, terms: string) => `Licence ${licence}: ${terms}`
export const SETUP_AI_DECIDE_MODEL_BACKGROUND =
  'Downloading it takes a while and carries on in the background; you can continue now. Setting aside waits for it, photo by photo.'
export const SETUP_AI_DECIDE_MODEL_PREPARING = 'Downloading on this Mac…'
export const SETUP_AI_DECIDE_MODEL_READY = 'Ready on this Mac'
export const SETUP_AI_DECIDE_MODEL_FAILED = (error: string) => `Downloading it stopped: ${error}`
export const SETUP_AI_DECIDE_MODEL_RETRY = 'Try again'
export const SETUP_AI_NO_CULL_MODEL = 'This needs a Decide model. There isn’t one Fixer can offer yet.'
export const SETUP_AI_ADD_OWN = 'Add your own Decide model…'
export const SETUP_AI_WITHOUT_CULL = 'Continue without it'
export const SETUP_AI_CULL_OWN_READY = 'Your Decide models are set.'
export const SETUP_AI_NEEDS_DESCRIBE = (t: VisionTasks) =>
  `Continue unlocks when ${visionTasksDoing(t)} ${t.describe && t.score ? 'have' : 'has'} a model that answers its test.`
export const SETUP_AI_NEEDS_CULL = 'Continue unlocks once the Decide model is downloading, or set aside frames is unticked.'
export const SETUP_AI_SUMMARY_CULL = (model: string, preparing: boolean) =>
  `Set aside: ${model}${preparing ? ' (preparing on this Mac)' : ''}`
export const SETUP_AI_OWN_CULL_MODEL = 'your own Decide model'
export const SETUP_AI_SUMMARY_DESCRIBE = (model: string, t: VisionTasks) => `${AI_HELPERS_DESCRIBE(t)}: ${model}`

export const SETUP_CRITERIA_TITLE = 'Read and edit your criteria'
export const SETUP_STARTING_CRITERIA =
  'Starting criteria from Fixer, not learned from you. Edit them anytime; changes apply from the next run.'
export const SETUP_CRITERIA_SUMMARY = 'Starting criteria from Fixer'

export const SETUP_SCOPE_TITLE = 'Choose which photos to start with'
export const SETUP_SCOPE_TITLE_REOPENED = 'Choose which photos to run on'
export const SETUP_SCOPE_LEAD =
  'Start small to see a result in minutes. Fixer prepares these photos first. The rest of your archive is offered afterwards, with what it will take.'
export const SETUP_SCOPE_LEAD_REOPENED = 'Your choices apply from the next run. Pick photos to run on now, or save without running.'
export const SETUP_SCOPE_PHOTOS = (n: number) => `${n.toLocaleString('en-US')} photos`
export const SETUP_SCOPE_OTHER = 'Choose another folder or dates in Review and start…'
export const SETUP_SCOPE_EMPTY = 'No photos here yet. Choose another.'

export const SETUP_REVIEW_TITLE = 'Review and start'
export const SETUP_REVIEW_PHOTOS = 'Photos'
export const SETUP_REVIEW_FIXER_WILL = 'Fixer will'
export const SETUP_REVIEW_AI = 'AI'
export const SETUP_REVIEW_CRITERIA = 'Criteria'
export const SETUP_REVIEW_NO_CRITERIA = 'None: describing does not use criteria.'
export const SETUP_REVIEW_STILL_PREPARING = 'Still preparing'
export const SETUP_REVIEW_PREPARING_PHOTOS = (percent: number, n: number) =>
  `your photos (${percent}%; these ${n.toLocaleString('en-US')} come first)`
export const SETUP_REVIEW_PREPARING_CULL = (model: string) =>
  `${model} (setting aside waits for it, and nothing else runs on a photo before it)`
export const SETUP_REVIEW_TAKES = 'Takes about'
export const SETUP_REVIEW_LIGHTROOM = 'Lightroom'
export const SETUP_REVIEW_FILES = 'Files'
export const SETUP_REVIEW_NOTHING_WRITTEN = 'Nothing is written. You decide after seeing the result.'
export const SETUP_REVIEW_CHANGED = 'changed'
export const SETUP_START = 'Start'
export const SETUP_STARTING = 'Starting…'
export const SETUP_START_WHILE_PREPARING = 'You can start now. The result page fills in as photos are ready.'
export const SETUP_SAVE_AND_START = (scope: string) => `Save and start on ${scope}`
export const SETUP_SAVE_WITHOUT_RUNNING = 'Save without running'

// Home after the first result
export const HOME_FIRST_RESULT = 'Your first result'
export const HOME_FIRST_RESULT_LINE = (photos: number, kept: number, setAside: number, culls: boolean) =>
  culls
    ? `${photos.toLocaleString('en-US')} photos · ${kept.toLocaleString('en-US')} kept · ${setAside.toLocaleString('en-US')} set aside`
    : `${photos.toLocaleString('en-US')} photos`
export const HOME_OPEN_RESULT = 'Open'
export const HOME_ARCHIVE_REST_TITLE = 'The rest of your archive'
export const HOME_ARCHIVE_REST = (photos: number, takes: string) =>
  `${photos.toLocaleString('en-US')} photos not checked yet. Running the same on them takes ${takes}.`
export const HOME_ARCHIVE_REST_CHECKING = 'Working out what the rest of your archive would take…'
export const HOME_ARCHIVE_REST_REVIEW = 'Review and start…'
