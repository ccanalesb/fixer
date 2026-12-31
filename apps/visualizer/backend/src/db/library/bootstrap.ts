/**
 * Create a `library.db`.
 *
 * Fresh databases are created at the current schema version in one script. A
 * database below `OLDEST_UPGRADABLE_VERSION` is not upgraded.
 *
 * `image_descriptions_fts` is external-content (`content='image_descriptions'`),
 * matching production; standalone and external-content forms need opposite delete
 * statements (see `removeDescriptionFtsRow`).
 */
import { mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { openLibraryDb, type Db } from '../connection.js';
import { resourcesRoot } from '../../config.js';
import { nowIsoUtc } from '../../utils/datetime.js';
import { upgradeDefaultProfileSlug } from './cull-default-profile-v18.js';
import { upgradeFolderCatalogSyncColumns } from './folder-catalog-v19.js';
import { upgradeFolderCatalogSidecarSigColumn } from './folder-catalog-v20.js';
import { CULL_USER_ACTIONS_TABLE_SQL, upgradeCullUserActionsSetAside } from './cull-user-actions-v22.js';
import { upgradeCullVerdictSignal } from './cull-verdict-signal-v23.js';
import { upgradeFacePose } from './face-pose-v24.js';
import { upgradeEyeState } from './eye-state-v25.js';
import { upgradeEmotion } from './emotion-v26.js';
import { upgradeAesthetics } from './aesthetics-v27.js';
import { CULL_QUALITY_SQL, upgradeCullQuality } from './cull-quality-v28.js';
import { upgradeCullQualityBucketNullable } from './cull-quality-v29.js';
import { upgradeCullSignalDefaults } from './cull-signal-defaults-v30.js';
import { upgradeSimilaritySeededTable } from './similarity-seeded-v21.js';
import { syncCurrentStagesAfterLibraryWrite } from './cull-sync-stages.js';
import { seedCullingDefaults } from './cull-profiles.js';
import { markdownMarksOptional } from './scores.js';
import { SCORE_FORECAST_QUESTIONS_SQL, seedShippedForecastQuestions } from './score-forecast-questions.js';
import { seedOnboarding } from './onboarding-meta.js';
import { RUN_PHOTOS_SQL } from './run-photos.js';
import { LR_WRITEBACK_WRITES_SQL } from './lr-writeback-writes.js';
import { CRITERION_VERSIONS_SQL } from './criterion-versions-sql.js';
import { perspectivePromptsDir, perspectiveSeedDescription } from './perspective-seeds.js';
import { libraryWrite } from './write.js';

export { perspectivePromptsDir, perspectiveSeedDescription } from './perspective-seeds.js';

/** `PRAGMA user_version` for a database created by this module. */
export const LIBRARY_SCHEMA_VERSION = 30;

/** The oldest version `upgradeLibrarySchema` can bring forward. */
const OLDEST_UPGRADABLE_VERSION = 17;

/** Set after the one-time Lightroom keyword backfill in `catalog_sync`. */
export const KEYWORDS_BACKFILL_META_KEY = 'keywords_backfilled_v1';

/** Set when the first `catalog_cache_build` finishes; the Insights setup screen reads it. */
export const FIRST_CATALOG_IMPORT_META_KEY = 'first_catalog_import_completed';
export const CATALOG_CACHE_BUILT_META_KEY = 'catalog_cache_built_at';
/** Set when a catalog sync first reads the whole catalog or folder to its end. */
export const CATALOG_READ_META_KEY = 'catalog_read_completed';

/**
 * Descriptions and scores made from a vision-cache image that has since been
 * turned. `output` is `description` or `score:<perspective slug>`. A row keeps the
 * old output on show while the describe and score jobs treat it as not done; the
 * write that replaces it deletes the row.
 */
const VISION_STALE_SQL = `
CREATE TABLE IF NOT EXISTS vision_stale (
    image_key TEXT NOT NULL,
    output TEXT NOT NULL,
    PRIMARY KEY (image_key, output)
);
`;

/**
 * Culling: culling profiles and their text versions, stage versions, one answer row per
 * photo per stage version, the per-photo summary jobs and the UI read, the user's actions, and the
 * versioned pipeline setting. See `cull/` and the culling terms in `CONTEXT.md`.
 *
 * A stage is a culling profile at one level set, or the Score forecast. Its version changes with the
 * model or the text the model is asked; a rule or threshold change is a new pipeline-setting version instead,
 * re-decided from the stored answers.
 */
const CULL_SQL = `
CREATE TABLE IF NOT EXISTS cull_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    -- How answers become filtered / passed; not versioned (cull/types.ts ProfileRule).
    rule_json TEXT NOT NULL,
    -- Checked against AI scores; a user's own profile starts unmeasured.
    measured INTEGER NOT NULL DEFAULT 0,
    source_filename TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cull_profile_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id INTEGER NOT NULL REFERENCES cull_profiles(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    definition_json TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    is_current INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    UNIQUE (profile_id, version),
    UNIQUE (profile_id, content_hash)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cull_profile_versions_current
    ON cull_profile_versions(profile_id) WHERE is_current = 1;

CREATE TABLE IF NOT EXISTS cull_stage_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    stage_key TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('culling_profile','score_forecast')),
    profile_slug TEXT,
    level_set TEXT,
    model_id TEXT NOT NULL,
    -- Exactly what the model is asked, by question id.
    questions_json TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    is_current INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    UNIQUE (stage_key, content_hash)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cull_stage_versions_current
    ON cull_stage_versions(stage_key) WHERE is_current = 1;

CREATE TABLE IF NOT EXISTS cull_runs (
    run_id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL CHECK (kind IN ('job','import','redecide')),
    job_id TEXT,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    pipeline_setting_version INTEGER NOT NULL,
    detail_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS cull_stage_answers (
    image_key TEXT NOT NULL,
    stage_version_id INTEGER NOT NULL REFERENCES cull_stage_versions(id),
    -- Every level probability, lowest level first, by dimension or question id.
    answers_json TEXT NOT NULL,
    verdict TEXT NOT NULL CHECK (verdict IN ('filtered','passed')),
    -- The rule or threshold that produced the verdict, and the readout.
    decision_json TEXT NOT NULL,
    pipeline_setting_version INTEGER NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('job','import')),
    produced_by TEXT NOT NULL DEFAULT '',
    image_path TEXT NOT NULL DEFAULT '',
    -- size:mtime of the image the model read, when known.
    image_signature TEXT,
    run_id INTEGER NOT NULL,
    answered_at TEXT NOT NULL,
    decided_at TEXT NOT NULL,
    PRIMARY KEY (image_key, stage_version_id)
);

CREATE INDEX IF NOT EXISTS idx_cull_stage_answers_stage
    ON cull_stage_answers(stage_version_id, verdict);

CREATE TABLE IF NOT EXISTS cull_verdicts (
    image_key TEXT PRIMARY KEY,
    verdict TEXT NOT NULL CHECK (verdict IN ('filtered','passed','pending')),
    filtered_by TEXT CHECK (filtered_by IN ('culling_profile','score_forecast')),
    filtered_by_stage_key TEXT,
    -- The local vision signal that set the photo aside (id@version), when a filter signal decided it.
    filtered_by_signal TEXT,
    sent_by_hand INTEGER NOT NULL DEFAULT 0,
    pending_stages TEXT NOT NULL DEFAULT '[]',
    pending_reason TEXT NOT NULL DEFAULT '',
    score_forecast_off INTEGER NOT NULL DEFAULT 0,
    score_forecast_p8 REAL,
    pipeline_setting_version INTEGER NOT NULL,
    stage_version_ids TEXT NOT NULL DEFAULT '[]',
    run_id INTEGER,
    decided_at TEXT NOT NULL,
    -- What the culling profiles' rules say, whether or not they filter; Lightroom reject follows it.
    culling_profile_verdict TEXT CHECK (culling_profile_verdict IN ('filtered','passed'))
);

CREATE INDEX IF NOT EXISTS idx_cull_verdicts_verdict ON cull_verdicts(verdict, filtered_by);

${CULL_USER_ACTIONS_TABLE_SQL}
CREATE TABLE IF NOT EXISTS cull_pipeline_settings (
    version INTEGER PRIMARY KEY AUTOINCREMENT,
    config_json TEXT NOT NULL,
    is_current INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT ''
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cull_pipeline_settings_current
    ON cull_pipeline_settings(is_current) WHERE is_current = 1;
`;

/** Lightroom write-back switches and per-photo state. */
const LR_WRITEBACK_SQL = `
CREATE TABLE IF NOT EXISTS lr_writeback_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    write_stars INTEGER NOT NULL DEFAULT 0,
    write_reject INTEGER NOT NULL DEFAULT 0,
    stars_profile_slug TEXT
);

INSERT OR IGNORE INTO lr_writeback_settings (id, write_stars, write_reject) VALUES (1, 0, 0);

CREATE TABLE IF NOT EXISTS lr_writeback_state (
    image_key TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('stars', 'reject')),
    status TEXT NOT NULL CHECK (status IN ('pending', 'written', 'skipped', 'undone')),
    before_pick REAL,
    before_rating REAL,
    written_pick REAL,
    written_rating REAL,
    stars_profile_version_id INTEGER,
    updated_at TEXT NOT NULL,
    written_at TEXT,
    PRIMARY KEY (image_key, kind)
);

CREATE INDEX IF NOT EXISTS idx_lr_writeback_state_status
    ON lr_writeback_state(kind, status);
`;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS images (
    key TEXT PRIMARY KEY,
    id TEXT,
    filename TEXT,
    filepath TEXT,
    date_taken TEXT,
    rating INTEGER DEFAULT 0,
    pick INTEGER DEFAULT 0,
    color_label TEXT DEFAULT '',
    keywords TEXT DEFAULT '[]',
    title TEXT DEFAULT '',
    caption TEXT DEFAULT '',
    description TEXT DEFAULT '',
    copyright TEXT DEFAULT '',
    camera_make TEXT DEFAULT '',
    camera_model TEXT DEFAULT '',
    lens TEXT DEFAULT '',
    focal_length TEXT DEFAULT '',
    aperture TEXT DEFAULT '',
    shutter_speed TEXT DEFAULT '',
    iso TEXT DEFAULT '',
    gps_latitude REAL,
    gps_longitude REAL,
    width INTEGER,
    height INTEGER,
    file_size INTEGER,
    instagram_posted INTEGER DEFAULT 0,
    image_hash TEXT,
    analyzed_at TEXT,
    phash TEXT,
    exif TEXT,
    catalog_path TEXT DEFAULT '',
    -- Lightroom's Adobe_images.orientation. Last because version 10 added it with
    -- ALTER TABLE, and column order is the key order of a SELECT * row.
    orientation TEXT,
    catalog_missing_since TEXT,
    catalog_file_mtime REAL,
    catalog_sidecar_sig TEXT
);

CREATE INDEX IF NOT EXISTS idx_images_filepath ON images(filepath);
CREATE INDEX IF NOT EXISTS idx_images_image_hash ON images(image_hash);
CREATE INDEX IF NOT EXISTS idx_images_date_taken ON images(date_taken);
CREATE INDEX IF NOT EXISTS idx_images_instagram_posted ON images(instagram_posted);

CREATE TABLE IF NOT EXISTS vision_cache (
    key TEXT PRIMARY KEY,
    compressed_path TEXT,
    phash TEXT,
    compressed_at TEXT,
    original_mtime REAL,
    -- The orientation code the cached JPEG was turned to. NULL on rows cached
    -- before version 10, which were never turned.
    orientation TEXT
);

${VISION_STALE_SQL}

CREATE TABLE IF NOT EXISTS image_descriptions (
    image_key TEXT PRIMARY KEY,
    image_type TEXT NOT NULL,
    summary TEXT DEFAULT '',
    composition TEXT DEFAULT '{}',
    perspectives TEXT DEFAULT '{}',
    technical TEXT DEFAULT '{}',
    subjects TEXT DEFAULT '[]',
    best_perspective TEXT DEFAULT '',
    model_used TEXT DEFAULT '',
    described_at TEXT,
    dominant_colors TEXT,
    mood_tags TEXT,
    has_repetition INTEGER,
    description_search_document TEXT
);

CREATE INDEX IF NOT EXISTS idx_desc_image_type ON image_descriptions(image_type);

CREATE TABLE IF NOT EXISTS perspectives (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    prompt_markdown TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    source_filename TEXT,
    updated_at TEXT,
    created_at TEXT,
    -- Last, not up beside "active" where it belongs: production got this column
    -- from an ALTER TABLE, and column order is the key order of a SELECT * row.
    -- Moving it would reorder JSON keys the API already emits.
    optional INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS image_scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    image_key TEXT NOT NULL,
    image_type TEXT NOT NULL DEFAULT 'catalog',
    perspective_slug TEXT NOT NULL,
    score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 10),
    rationale TEXT NOT NULL DEFAULT '',
    model_used TEXT NOT NULL DEFAULT '',
    prompt_version TEXT NOT NULL DEFAULT '',
    scored_at TEXT NOT NULL,
    is_current INTEGER NOT NULL DEFAULT 1,
    repaired_from_malformed INTEGER NOT NULL DEFAULT 0,
    not_attempted INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT uq_image_scores_versioned
        UNIQUE (image_key, image_type, perspective_slug, prompt_version)
);

CREATE INDEX IF NOT EXISTS idx_image_scores_perspective_score
    ON image_scores(perspective_slug, score);
CREATE INDEX IF NOT EXISTS idx_image_scores_image
    ON image_scores(image_key, image_type);
CREATE INDEX IF NOT EXISTS idx_image_scores_current
    ON image_scores(image_key, image_type, perspective_slug, is_current);

CREATE TABLE IF NOT EXISTS image_stacks (
    stack_id INTEGER PRIMARY KEY AUTOINCREMENT,
    representative_key TEXT NOT NULL,
    stack_size INTEGER NOT NULL DEFAULT 0,
    user_modified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_image_stacks_representative
    ON image_stacks(representative_key);

CREATE TABLE IF NOT EXISTS image_stack_members (
    stack_id INTEGER NOT NULL
        REFERENCES image_stacks(stack_id) ON DELETE CASCADE,
    image_key TEXT NOT NULL,
    PRIMARY KEY (stack_id, image_key)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_image_stack_members_image_key
    ON image_stack_members(image_key);

CREATE TABLE IF NOT EXISTS catalog_similarity_groups (
    group_id INTEGER PRIMARY KEY AUTOINCREMENT,
    seed_key TEXT NOT NULL,
    candidate_count INTEGER NOT NULL DEFAULT 0,
    best_similarity REAL NOT NULL DEFAULT 0,
    job_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_catalog_similarity_groups_created
    ON catalog_similarity_groups(created_at DESC, group_id DESC);
CREATE INDEX IF NOT EXISTS idx_catalog_similarity_groups_seed
    ON catalog_similarity_groups(seed_key);

CREATE TABLE IF NOT EXISTS catalog_similarity_candidates (
    group_id INTEGER NOT NULL
        REFERENCES catalog_similarity_groups(group_id) ON DELETE CASCADE,
    candidate_key TEXT NOT NULL,
    similarity REAL NOT NULL,
    rank INTEGER NOT NULL,
    why_matched TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (group_id, candidate_key)
);

CREATE INDEX IF NOT EXISTS idx_catalog_similarity_candidates_group_rank
    ON catalog_similarity_candidates(group_id, rank);

CREATE TABLE IF NOT EXISTS catalog_similarity_seeded (
    image_key TEXT PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS catalog_similarity_rejections (
    key_a TEXT NOT NULL,
    key_b TEXT NOT NULL,
    rejected_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (key_a, key_b),
    CHECK (key_a < key_b)
);

CREATE INDEX IF NOT EXISTS idx_catalog_similarity_rejections_rejected_at
    ON catalog_similarity_rejections(rejected_at DESC);

CREATE TABLE IF NOT EXISTS image_frame_substance (
    image_key TEXT PRIMARY KEY,
    verdict TEXT NOT NULL CHECK (verdict IN ('void','illegible','ok','unknown')),
    unknown_reason TEXT NOT NULL DEFAULT '',
    black_frac_25 REAL,
    blown_frac_235 REAL,
    lap_var REAL,
    tile_max REAL,
    entropy REAL,
    detector_version TEXT NOT NULL,
    judged_at TEXT NOT NULL DEFAULT (datetime('now')),
    run_id INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS image_face_pose (
    image_key TEXT PRIMARY KEY,
    face_count INTEGER,
    max_abs_yaw REAL,
    face_x REAL,
    face_y REAL,
    face_w REAL,
    face_h REAL,
    detector_version TEXT NOT NULL,
    judged_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS image_eye_state (
    image_key TEXT PRIMARY KEY,
    left_eye_open REAL,
    right_eye_open REAL,
    detector_version TEXT NOT NULL,
    judged_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS image_emotion (
    image_key TEXT PRIMARY KEY,
    dominant TEXT,
    dominant_prob REAL,
    anger REAL,
    contempt REAL,
    disgust REAL,
    fear REAL,
    happiness REAL,
    neutral REAL,
    sadness REAL,
    surprise REAL,
    detector_version TEXT NOT NULL,
    judged_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS image_aesthetics (
    image_key TEXT PRIMARY KEY,
    score REAL,
    detector_version TEXT NOT NULL,
    judged_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS frame_substance_overrides (
    image_key TEXT PRIMARY KEY,
    overridden_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_frame_substance_overrides_overridden_at
    ON frame_substance_overrides(overridden_at DESC);

CREATE TABLE IF NOT EXISTS frame_substance_runs (
    run_id INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    detector_version TEXT NOT NULL,
    count_void INTEGER NOT NULL DEFAULT 0,
    count_illegible INTEGER NOT NULL DEFAULT 0,
    count_ok INTEGER NOT NULL DEFAULT 0,
    count_unknown INTEGER NOT NULL DEFAULT 0,
    breached INTEGER NOT NULL DEFAULT 0,
    breach_reason TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS library_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

${CULL_SQL}

${CULL_QUALITY_SQL}

${LR_WRITEBACK_SQL}

${LR_WRITEBACK_WRITES_SQL}

${SCORE_FORECAST_QUESTIONS_SQL}

${RUN_PHOTOS_SQL}

${CRITERION_VERSIONS_SQL}
`;

/**
 * The two virtual tables, which `CREATE VIRTUAL TABLE IF NOT EXISTS` supports but
 * which are kept out of `SCHEMA_SQL` because each depends on something the plain
 * DDL does not: the FTS5 table on `image_descriptions` existing first, and the
 * `vec0` one on the sqlite-vec extension being loaded.
 */
const VIRTUAL_TABLE_SQL = `
CREATE VIRTUAL TABLE IF NOT EXISTS image_descriptions_fts USING fts5(
    description_search_document,
    tokenize='porter unicode61',
    content='image_descriptions',
    content_rowid='rowid'
);

CREATE VIRTUAL TABLE IF NOT EXISTS image_clip_embeddings USING vec0(
    embedding float[512] distance_metric=cosine,
    image_key TEXT
);
`;

function tableExists(db: Db, name: string): boolean {
  return (
    db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(name) !== undefined
  );
}

function userVersion(db: Db): number {
  return Number(db.pragma('user_version', { simple: true }));
}

/**
 * Refuse a database that predates the current schema.
 *
 * A missing or empty path is treated as new. An existing `images` table with
 * `user_version` below the current needs legacy upgrade migrations this module
 * does not carry.
 */
function assertNotLegacy(db: Db, path: string): void {
  const version = userVersion(db);
  if (version >= OLDEST_UPGRADABLE_VERSION) return;
  if (!tableExists(db, 'images')) return;
  throw new Error(
    `${path} is at schema version ${version}, below ${OLDEST_UPGRADABLE_VERSION}, ` +
      `the oldest this app upgrades. Start from a new library.db.`,
  );
}

/** Read one `library_meta` row, or `null` when the table or key is absent. */
export function getLibraryMeta(db: Db, key: string): string | null {
  if (!tableExists(db, 'library_meta')) return null;
  const row = db.prepare('SELECT value FROM library_meta WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

/** Upsert one `library_meta` row. Does NOT commit — call inside `libraryWrite`. */
export function setLibraryMeta(db: Db, key: string, value: string): void {
  db.prepare(
    'INSERT INTO library_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(key, value);
}

/** Remove one `library_meta` row. Does NOT commit — call inside `libraryWrite`. */
export function deleteLibraryMeta(db: Db, key: string): void {
  db.prepare('DELETE FROM library_meta WHERE key = ?').run(key);
}

/** Whether the Insights first-run setup should stay hidden. */
export function firstCatalogImportCompleted(db: Db): boolean {
  return getLibraryMeta(db, FIRST_CATALOG_IMPORT_META_KEY) !== null;
}

/** Record the first successful catalog import; idempotent. */
export function markFirstCatalogImportCompleted(db: Db): void {
  if (firstCatalogImportCompleted(db)) return;
  setLibraryMeta(db, FIRST_CATALOG_IMPORT_META_KEY, nowIsoUtc());
}

/** Whether every photo of the catalog has been found at least once; until then its count still grows. */
export function catalogReadCompleted(db: Db): boolean {
  return getLibraryMeta(db, CATALOG_READ_META_KEY) !== null;
}

/**
 * Whether Fixer has read every file of the archive at least once. A library whose first preparation
 * finished before the read was recorded counts as read.
 */
export function archiveFilesRead(db: Db): boolean {
  return catalogReadCompleted(db) || firstCatalogImportCompleted(db);
}

/** Record that a sync read the catalog to its end; idempotent. Does NOT commit — call inside `libraryWrite`. */
export function markCatalogReadCompleted(db: Db): void {
  if (catalogReadCompleted(db)) return;
  setLibraryMeta(db, CATALOG_READ_META_KEY, nowIsoUtc());
}

/** Whether the stack and similarity stages have run over the whole catalog at least once. */
export function catalogCacheBuilt(db: Db): boolean {
  return getLibraryMeta(db, CATALOG_CACHE_BUILT_META_KEY) !== null;
}

/** Record that every cache stage ran to the end, sync through similarity. */
export function markCatalogCacheBuilt(db: Db): void {
  setLibraryMeta(db, CATALOG_CACHE_BUILT_META_KEY, nowIsoUtc());
}

/** The first schema version that records the first finished import itself. */
const FIRST_IMPORT_META_SINCE_VERSION = 18;

/**
 * Libraries that already had photos before the meta key existed are treated as
 * past first run so Insights does not ask for the catalog again.
 *
 * Only for those: a newer library with photos and no mark is one whose first
 * import was interrupted after reading the catalog, and its setup must stay open.
 */
export function backfillFirstCatalogImportMeta(db: Db): void {
  if (firstCatalogImportCompleted(db)) return;
  if (!tableExists(db, 'images')) return;
  const row = db.prepare('SELECT COUNT(*) AS c FROM images').get() as { c: number };
  if (Math.trunc(row.c) <= 0) return;
  libraryWrite(db, () => markFirstCatalogImportCompleted(db));
}

/**
 * Upgrade an existing `library.db` to the current schema version. Idempotent, and
 * a no-op on a database with no tables yet.
 */
export function upgradeLibrarySchema(db: Db): void {
  if (!libraryNeedsUpgrade(db)) {
    assertNotLegacy(db, 'library.db');
    return;
  }
  db.transaction(() => {
    // Read again holding the write lock: a request and a job may open an old library.db at once.
    const version = userVersion(db);
    if (version >= LIBRARY_SCHEMA_VERSION) return;
    if (version < 18) upgradeDefaultProfileSlug(db);
    if (version < 19) upgradeFolderCatalogSyncColumns(db);
    if (version < 20) upgradeFolderCatalogSidecarSigColumn(db);
    if (version < 21) upgradeSimilaritySeededTable(db);
    if (version < 22) upgradeCullUserActionsSetAside(db);
    if (version < 23) upgradeCullVerdictSignal(db);
    if (version < 24) upgradeFacePose(db);
    if (version < 25) upgradeEyeState(db);
    if (version < 26) upgradeEmotion(db);
    if (version < 27) upgradeAesthetics(db);
    if (version < 28) upgradeCullQuality(db);
    if (version < 29) upgradeCullQualityBucketNullable(db);
    if (version < 30) upgradeCullSignalDefaults(db);
    db.pragma(`user_version = ${LIBRARY_SCHEMA_VERSION}`);
    if (version < FIRST_IMPORT_META_SINCE_VERSION) backfillFirstCatalogImportMeta(db);
  }).immediate();
}

/** Whether `upgradeLibrarySchema` has anything to do on this database. */
export function libraryNeedsUpgrade(db: Db): boolean {
  const version = userVersion(db);
  return version >= OLDEST_UPGRADABLE_VERSION && version < LIBRARY_SCHEMA_VERSION;
}

/** Create every table and index at the current version. Idempotent; seeds nothing. */
export function createLibrarySchema(db: Db): void {
  db.exec(SCHEMA_SQL);
  db.exec(VIRTUAL_TABLE_SQL);
  db.pragma(`user_version = ${LIBRARY_SCHEMA_VERSION}`);
}

/**
 * Create (or adopt) `library.db` at `path` with the current schema and the
 * factory perspectives. Idempotent; the caller owns closing the connection.
 */
export function initLibraryDb(path: string): Db {
  // Ensure the parent directory exists so `init --db` into a new path works.
  mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = openLibraryDb(path);
  try {
    assertNotLegacy(db, path);
    // Before the CREATEs: they would stamp the current version on old tables.
    upgradeLibrarySchema(db);
    createLibrarySchema(db);
    const newLibrary = seedPerspectivesFromPromptsDir(db) > 0;
    seedCullingDefaults(db);
    if (newLibrary) {
      seedShippedForecastQuestions(db);
      libraryWrite(db, () => seedOnboarding(db));
    }
    libraryWrite(db, () => syncCurrentStagesAfterLibraryWrite(db));
  } catch (e) {
    db.close();
    throw e;
  }
  return db;
}

/**
 * Title-case each run of letters (not word-boundary regex), so
 * `environmental-context-legibility` becomes `Environmental-Context-Legibility`.
 */
function pythonTitle(s: string): string {
  return s.replace(/\p{L}+/gu, (w) => w[0]!.toUpperCase() + w.slice(1).toLowerCase());
}

/**
 * Insert the factory perspective rows from `prompts/perspectives/*.md` when
 * `perspectives` is empty. Returns how many were inserted.
 *
 * The emptiness check is the whole contract: the seed is a one-time factory
 * default and the database is authoritative afterwards, so an owner who deletes a
 * rubric does not get it back on the next `init`.
 */
export function seedPerspectivesFromPromptsDir(
  db: Db,
  promptsDir: string = perspectivePromptsDir(),
): number {
  const existing = db.prepare('SELECT COUNT(*) AS cnt FROM perspectives').get() as {
    cnt: number;
  };
  if (Number(existing.cnt) > 0) return 0;

  let entries: string[];
  try {
    if (!statSync(promptsDir).isDirectory()) return 0;
    entries = readdirSync(promptsDir).sort();
  } catch {
    return 0;
  }

  const now = nowIsoUtc();
  const insert = db.prepare(
    `INSERT INTO perspectives (
       slug, display_name, description, prompt_markdown,
       active, optional, source_filename, created_at, updated_at
     ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)`,
  );

  let inserted = 0;
  for (const name of entries) {
    if (extname(name).toLowerCase() !== '.md') continue;
    const full = join(promptsDir, name);
    if (!statSync(full).isFile()) continue;

    const slug = name.slice(0, -extname(name).length);
    const text = readFileSync(full, 'utf8');
    insert.run(
      slug,
      pythonTitle(slug.replaceAll('_', ' ')),
      perspectiveSeedDescription(text),
      text,
      markdownMarksOptional(text) ? 1 : 0,
      name,
      now,
      now,
    );
    inserted += 1;
  }
  return inserted;
}
