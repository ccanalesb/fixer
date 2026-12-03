/**
 * Criterion versions: every save of a culling profile, the Forecast or a perspective's rubric, with its
 * full text. Going back to a version or restoring Fixer's is a save like any other, so it makes a new one.
 *
 * The tables a criterion lives in stay authoritative; a version here is a copy of what they held right
 * after a save. A criterion saved before its history began has one version: what it held then.
 */
import { FACTORY_QUESTIONS } from '../../app-models/factory-questions.js';
import {
  FORECAST_SUBJECT,
  matchesFixer,
  sameContent,
  type CriterionContentByKind,
  type CriterionKind,
  type ForecastContent,
  type PerspectiveContent,
  type ProfileContent,
} from '../../criteria/content.js';
import { describeChange } from '../../criteria/describe-change.js';
import { DEFAULT_SCORE_FORECAST, parsePipelineSetting } from '../../cull/default-pipeline.js';
import { forecastQuestionsFrom, type ScoreForecastQuestion } from '../../cull/forecast-questions.js';
import type { ProfileDefinition, ProfileRule } from '../../cull/types.js';
import { nowIsoUtc } from '../../utils/datetime.js';
import type { Db } from '../connection.js';
import { CRITERION_VERSIONS_SQL } from './criterion-versions-sql.js';
import { factoryProfileSeed } from './cull-profile-seeds.js';
import { factoryPerspectiveMarkdown, perspectiveSeedDescription } from './perspective-seeds.js';

export interface CriterionVersion<K extends CriterionKind = CriterionKind> {
  kind: K;
  subject: string;
  version: number;
  content: CriterionContentByKind[K];
  change: string;
  by_fixer: boolean;
  pipeline_setting_version: number | null;
  created_at: string;
}

export const FIXER_VERSION_CHANGE = 'Fixer’s version';
export const HISTORY_BEGAN_CHANGE = 'The version in use when its history began';

function hasTable(db: Db): boolean {
  return (
    db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'criterion_versions'").get() !== undefined
  );
}

function currentPipelineConfig(db: Db): { version: number; config: ReturnType<typeof parsePipelineSetting> } | null {
  const row = db.prepare('SELECT version, config_json FROM cull_pipeline_settings WHERE is_current = 1').get() as
    | { version: number; config_json: string }
    | undefined;
  return row ? { version: row.version, config: parsePipelineSetting(JSON.parse(row.config_json)) } : null;
}

interface ProfileRow {
  name: string;
  rule_json: string;
  definition_json: string;
  version: number;
  created_at: string;
}

function profileRow(db: Db, slug: string): ProfileRow | null {
  return (
    (db
      .prepare(
        `SELECT p.name, p.rule_json, v.definition_json, v.version, v.created_at
         FROM cull_profiles p JOIN cull_profile_versions v ON v.profile_id = p.id AND v.is_current = 1
         WHERE p.slug = ?`,
      )
      .get(slug) as ProfileRow | undefined) ?? null
  );
}

function forecastRow(db: Db): { version: number; questions: ScoreForecastQuestion[]; created_at: string } | null {
  const row = db
    .prepare('SELECT version, definition_json, created_at FROM score_forecast_question_versions WHERE is_current = 1')
    .get() as { version: number; definition_json: string; created_at: string } | undefined;
  if (!row) return null;
  return { ...row, questions: (JSON.parse(row.definition_json) as { questions: ScoreForecastQuestion[] }).questions };
}

interface PerspectiveRowLite {
  slug: string;
  display_name: string;
  description: string;
  prompt_markdown: string;
  source_filename: string | null;
  updated_at: string | null;
  created_at: string | null;
}

function perspectiveRow(db: Db, slug: string): PerspectiveRowLite | null {
  return (
    (db
      .prepare(
        'SELECT slug, display_name, description, prompt_markdown, source_filename, updated_at, created_at FROM perspectives WHERE slug = ?',
      )
      .get(slug) as PerspectiveRowLite | undefined) ?? null
  );
}

/** What the criterion holds now; null when it does not exist. */
export function readCriterionContent<K extends CriterionKind>(
  db: Db,
  kind: K,
  subject: string,
): CriterionContentByKind[K] | null {
  if (kind === 'culling_profile') {
    const row = profileRow(db, subject);
    if (!row) return null;
    const content: ProfileContent = {
      name: row.name,
      definition: JSON.parse(row.definition_json) as ProfileDefinition,
      rule: JSON.parse(row.rule_json) as ProfileRule,
    };
    return content as CriterionContentByKind[K];
  }
  if (kind === 'forecast') {
    const pipe = currentPipelineConfig(db);
    const sf = pipe?.config.score_forecast ?? DEFAULT_SCORE_FORECAST;
    const content: ForecastContent = {
      questions: forecastRow(db)?.questions ?? [],
      enabled: sf.enabled,
      threshold: sf.threshold,
      high_from_level: sf.high_from_level,
    };
    return content as CriterionContentByKind[K];
  }
  const row = perspectiveRow(db, subject);
  if (!row) return null;
  const content: PerspectiveContent = {
    display_name: row.display_name,
    description: row.description,
    prompt_markdown: row.prompt_markdown,
  };
  return content as CriterionContentByKind[K];
}

/** Fixer's own version of the criterion; null when Fixer ships none (a profile or perspective you made). */
export function fixerCriterionContent<K extends CriterionKind>(
  db: Db,
  kind: K,
  subject: string,
): CriterionContentByKind[K] | null {
  if (kind === 'culling_profile') {
    const seed = factoryProfileSeed(subject);
    if (!seed) return null;
    const content: ProfileContent = { name: seed.name, definition: seed.definition, rule: seed.rule };
    return content as CriterionContentByKind[K];
  }
  if (kind === 'forecast') {
    const names = Object.fromEntries(
      (db.prepare('SELECT slug, display_name FROM perspectives').all() as { slug: string; display_name: string }[]).map(
        (p) => [p.slug, p.display_name],
      ),
    );
    const current = readCriterionContent(db, 'forecast', FORECAST_SUBJECT);
    const content: ForecastContent = {
      questions: forecastQuestionsFrom(FACTORY_QUESTIONS.score_forecast, names),
      enabled: current?.enabled ?? DEFAULT_SCORE_FORECAST.enabled,
      threshold: DEFAULT_SCORE_FORECAST.threshold,
      high_from_level: DEFAULT_SCORE_FORECAST.high_from_level,
    };
    return content as CriterionContentByKind[K];
  }
  const row = perspectiveRow(db, subject);
  if (!row) return null;
  const markdown = factoryPerspectiveMarkdown(row);
  if (markdown === null) return null;
  const content: PerspectiveContent = {
    display_name: row.display_name,
    description: perspectiveSeedDescription(markdown),
    prompt_markdown: markdown,
  };
  return content as CriterionContentByKind[K];
}

/** The number a criterion's history starts at: the text version it was already known by. */
function startNumber(db: Db, kind: CriterionKind, subject: string): number {
  if (kind === 'culling_profile') return profileRow(db, subject)?.version ?? 1;
  if (kind === 'forecast') return Math.max(forecastRow(db)?.version ?? 1, 1);
  return 1;
}

function startDate(db: Db, kind: CriterionKind, subject: string): string {
  if (kind === 'culling_profile') return profileRow(db, subject)?.created_at ?? nowIsoUtc();
  if (kind === 'forecast') return forecastRow(db)?.created_at ?? nowIsoUtc();
  const row = perspectiveRow(db, subject);
  return row?.updated_at ?? row?.created_at ?? nowIsoUtc();
}

function startVersion<K extends CriterionKind>(
  db: Db,
  kind: K,
  subject: string,
  content: CriterionContentByKind[K],
  change?: string,
): CriterionVersion<K> {
  const byFixer = matchesFixer(kind, content, fixerCriterionContent(db, kind, subject));
  return {
    kind,
    subject,
    version: startNumber(db, kind, subject),
    content,
    change: change ?? (byFixer ? FIXER_VERSION_CHANGE : HISTORY_BEGAN_CHANGE),
    by_fixer: byFixer,
    pipeline_setting_version: null,
    created_at: startDate(db, kind, subject),
  };
}

interface StoredRow {
  version: number;
  content_json: string;
  change: string;
  by_fixer: number;
  pipeline_setting_version: number | null;
  created_at: string;
}

function storedVersions<K extends CriterionKind>(db: Db, kind: K, subject: string): CriterionVersion<K>[] {
  if (!hasTable(db)) return [];
  const rows = db
    .prepare(
      `SELECT version, content_json, change, by_fixer, pipeline_setting_version, created_at
       FROM criterion_versions WHERE kind = ? AND subject = ? ORDER BY version`,
    )
    .all(kind, subject) as StoredRow[];
  return rows.map((r) => ({
    kind,
    subject,
    version: r.version,
    content: JSON.parse(r.content_json) as CriterionContentByKind[K],
    change: r.change,
    by_fixer: r.by_fixer === 1,
    pipeline_setting_version: r.pipeline_setting_version,
    created_at: r.created_at,
  }));
}

/** Every version, oldest first. A criterion with no saved history has one: what it holds now. */
export function listCriterionVersions<K extends CriterionKind>(db: Db, kind: K, subject: string): CriterionVersion<K>[] {
  const stored = storedVersions(db, kind, subject);
  if (stored.length > 0) return stored;
  const content = readCriterionContent(db, kind, subject);
  return content === null ? [] : [startVersion(db, kind, subject, content)];
}

export function currentCriterionVersion<K extends CriterionKind>(
  db: Db,
  kind: K,
  subject: string,
): CriterionVersion<K> | null {
  return listCriterionVersions(db, kind, subject).at(-1) ?? null;
}

/** The version that decided under pipeline setting `pipelineSettingVersion`. */
export function criterionVersionAt<K extends CriterionKind>(
  db: Db,
  kind: K,
  subject: string,
  pipelineSettingVersion: number,
): CriterionVersion<K> | null {
  const all = listCriterionVersions(db, kind, subject);
  const upTo = all.filter((v) => v.pipeline_setting_version === null || v.pipeline_setting_version <= pipelineSettingVersion);
  return upTo.at(-1) ?? all[0] ?? null;
}

function insertVersion(db: Db, v: CriterionVersion): void {
  db.prepare(
    `INSERT INTO criterion_versions (kind, subject, version, content_json, change, by_fixer, pipeline_setting_version, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    v.kind,
    v.subject,
    v.version,
    JSON.stringify(v.content),
    v.change,
    v.by_fixer ? 1 : 0,
    v.pipeline_setting_version,
    v.created_at,
  );
}

export interface RecordOptions {
  /** What changed, when the caller knows better than a comparison: "Went back to v1". */
  note?: string;
}

/**
 * The criterion as it is before a save, to hand to `recordCriterionVersion` after it. Null when it does
 * not exist yet.
 */
export function snapshotCriterion<K extends CriterionKind>(db: Db, kind: K, subject: string): CriterionVersion<K> | null {
  const content = readCriterionContent(db, kind, subject);
  return content === null ? null : startVersion(db, kind, subject, content);
}

/**
 * Record the criterion as it is now, after a save. `before` is its snapshot from before the save (null for
 * a criterion the save created): the first save keeps it as the version history begins with. Nothing is
 * recorded when the text did not change. Returns the current version number, or null when the criterion
 * does not exist. Does NOT commit — call inside the save's `libraryWrite`.
 */
export function recordCriterionVersion<K extends CriterionKind>(
  db: Db,
  kind: K,
  subject: string,
  before: CriterionVersion<K> | null,
  opts: RecordOptions = {},
): number | null {
  db.exec(CRITERION_VERSIONS_SQL);
  const after = readCriterionContent(db, kind, subject);
  if (after === null) return null;
  let stored = storedVersions(db, kind, subject);
  if (stored.length === 0) {
    const first = before ?? startVersion(db, kind, subject, after, opts.note);
    insertVersion(db, first);
    stored = [first];
  }
  const latest = stored.at(-1)!;
  if (sameContent(latest.content, after)) return latest.version;
  const next: CriterionVersion<K> = {
    kind,
    subject,
    version: latest.version + 1,
    content: after,
    change: opts.note ?? describeChange(kind, latest.content, after),
    by_fixer: matchesFixer(kind, after, fixerCriterionContent(db, kind, subject)),
    pipeline_setting_version: currentPipelineConfig(db)?.version ?? null,
    created_at: nowIsoUtc(),
  };
  insertVersion(db, next);
  return next.version;
}
