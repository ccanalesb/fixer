/**
 * Culling profiles, like scoring perspectives: a seed file copied into a table once, then edited in the
 * app. The text (dimensions, questions, levels) is versioned — a change makes a new version and, for
 * each level set whose text changed, a new stage version. The rule is not: it is re-decided.
 */
import { createHash } from 'node:crypto';
import { defaultPipelineSetting, parseProfileRule } from '../../cull/default-pipeline.js';
import type { ProfileDefinition, ProfileRule } from '../../cull/types.js';
import { canonicalJson } from '../../utils/canonical-json.js';
import { nowIsoUtc } from '../../utils/datetime.js';
import type { Db } from '../connection.js';
import { createPipelineSettingVersion, getCurrentPipelineSetting, separateDecisionsFromHere } from './cull-pipeline.js';
import { getCullProfile, listCullProfiles, type CullProfile } from './cull-profiles-read.js';
import { cullingProfileSeedDir, readSeedFiles } from './cull-profile-seeds.js';
import { recordCriterionVersion, snapshotCriterion, type RecordOptions } from './criterion-versions.js';
import { syncCurrentStagesAfterLibraryWrite } from './cull-sync-stages.js';
import { libraryWrite } from './write.js';

export { cullingProfileSeedDir } from './cull-profile-seeds.js';

/** The profile the default pipeline setting runs. */
export const DEFAULT_CULLING_PROFILE_SLUG = 'default';

/**
 * Set once the factory profiles and pipeline setting are in. A one-time default, as for perspectives:
 * a user who deletes the seeded profile does not get it back.
 */
export const CULL_DEFAULTS_SEEDED_META_KEY = 'cull_defaults_seeded_v1';

export type { CullProfile } from './cull-profiles-read.js';
export { getCullProfile, listCullProfiles } from './cull-profiles-read.js';

export function definitionHash(definition: ProfileDefinition): string {
  return createHash('sha256').update(canonicalJson(definition)).digest('hex');
}

export interface NewCullProfile {
  slug: string;
  name: string;
  definition: ProfileDefinition;
  rule: ProfileRule;
  measured?: boolean;
  active?: boolean;
  sourceFilename?: string | null;
  /** What its first version says; a seeded profile is Fixer's version. */
  historyNote?: string;
}

/** Insert a profile at version 1. */
export function createCullProfile(db: Db, r: NewCullProfile): CullProfile {
  const now = nowIsoUtc();
  libraryWrite(db, () => {
    const info = db
      .prepare(
        `INSERT INTO cull_profiles (slug, name, active, rule_json, measured, source_filename, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        r.slug,
        r.name,
        r.active === false ? 0 : 1,
        JSON.stringify(r.rule),
        r.measured ? 1 : 0,
        r.sourceFilename ?? null,
        now,
        now,
      );
    db.prepare(
      `INSERT INTO cull_profile_versions (profile_id, version, definition_json, content_hash, is_current, created_at)
       VALUES (?, 1, ?, ?, 1, ?)`,
    ).run(Number(info.lastInsertRowid), JSON.stringify(r.definition), definitionHash(r.definition), now);
    recordCriterionVersion(db, 'culling_profile', r.slug, null, {
      note: r.historyNote ?? (r.sourceFilename ? undefined : 'Created'),
    });
  });
  return getCullProfile(db, r.slug)!;
}

/**
 * Save a profile's text, and its rule when given, in one transaction. A new version only when the text
 * changed; text a past version already had makes that version current again, so its stored answers are
 * current again too. The stages sync once both are saved: a level set added or removed with its bands
 * matches the rule only then. `pipelineVersion` is what `setProfileRule` returned, null without a rule.
 */
export function saveProfileDefinition(
  db: Db,
  slug: string,
  definition: ProfileDefinition,
  rule?: ProfileRule,
  opts: RecordOptions = {},
): { versionId: number; version: number; created: boolean; pipelineVersion: number | null } {
  return libraryWrite(db, () => {
    const before = snapshotCriterion(db, 'culling_profile', slug);
    const textBefore = getCullProfile(db, slug)?.versionId;
    const saved = writeProfileDefinition(db, slug, definition);
    const pipelineVersion = rule ? writeProfileRule(db, slug, rule) : null;
    if (pipelineVersion === null && saved.versionId !== textBefore) bumpPipelineIfRunning(db, slug, `text of ${slug} changed`);
    syncCurrentStagesAfterLibraryWrite(db);
    recordCriterionVersion(db, 'culling_profile', slug, before, opts);
    return { ...saved, pipelineVersion };
  });
}

/**
 * Save everything Criteria edits on a profile — name, text and rule — as one version. The rule is written
 * only when it changed, so an unchanged rule does not make a new pipeline-setting version.
 */
export function saveCullProfile(
  db: Db,
  slug: string,
  next: { name: string; definition: ProfileDefinition; rule: ProfileRule },
  opts: RecordOptions = {},
): number | null {
  return libraryWrite(db, () => {
    const profile = getCullProfile(db, slug);
    if (!profile) throw new Error(`no culling profile ${slug}`);
    const before = snapshotCriterion(db, 'culling_profile', slug);
    if (next.name !== profile.name) {
      db.prepare('UPDATE cull_profiles SET name = ?, updated_at = ? WHERE id = ?').run(next.name, nowIsoUtc(), profile.id);
    }
    const saved = writeProfileDefinition(db, slug, next.definition);
    const ruleChanged = canonicalJson(next.rule) !== canonicalJson(profile.rule);
    const pipelineVersion = ruleChanged ? writeProfileRule(db, slug, next.rule) : null;
    if (pipelineVersion === null && saved.versionId !== profile.versionId) {
      bumpPipelineIfRunning(db, slug, `text of ${slug} changed`);
    }
    syncCurrentStagesAfterLibraryWrite(db);
    return recordCriterionVersion(db, 'culling_profile', slug, before, opts);
  });
}

function bumpPipelineIfRunning(db: Db, slug: string, note: string): void {
  if (!db.prepare('SELECT 1 FROM cull_pipeline_settings WHERE is_current = 1').get()) return;
  const { config } = getCurrentPipelineSetting(db);
  if (config.culling_profiles.some((r) => r.profile_slug === slug)) separateDecisionsFromHere(db, note);
}

function writeProfileDefinition(
  db: Db,
  slug: string,
  definition: ProfileDefinition,
): { versionId: number; version: number; created: boolean } {
  const profile = getCullProfile(db, slug);
  if (!profile) throw new Error(`no culling profile ${slug}`);
  const hash = definitionHash(definition);
  if (hash === definitionHash(profile.definition)) {
    return { versionId: profile.versionId, version: profile.version, created: false };
  }
  const now = nowIsoUtc();
  db.prepare('UPDATE cull_profile_versions SET is_current = 0 WHERE profile_id = ?').run(profile.id);
  const past = db
    .prepare('SELECT id, version FROM cull_profile_versions WHERE profile_id = ? AND content_hash = ?')
    .get(profile.id, hash) as { id: number; version: number } | undefined;
  db.prepare('UPDATE cull_profiles SET updated_at = ? WHERE id = ?').run(now, profile.id);
  if (past) {
    db.prepare('UPDATE cull_profile_versions SET is_current = 1 WHERE id = ?').run(past.id);
    return { versionId: past.id, version: past.version, created: false };
  }
  const { next } = db
    .prepare('SELECT COALESCE(MAX(version), 0) + 1 AS next FROM cull_profile_versions WHERE profile_id = ?')
    .get(profile.id) as { next: number };
  const info = db
    .prepare(
      `INSERT INTO cull_profile_versions (profile_id, version, definition_json, content_hash, is_current, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`,
    )
    .run(profile.id, next, JSON.stringify(definition), hash, now);
  return { versionId: Number(info.lastInsertRowid), version: next, created: true };
}

/**
 * Change a profile's rule. When the current pipeline setting runs the profile, its snapshot is updated
 * in a new pipeline-setting version: the change is re-decided from stored answers, no model call.
 * Returns the new pipeline-setting version, or null when the profile is not in the pipeline.
 */
export function setProfileRule(db: Db, slug: string, rule: ProfileRule, opts: RecordOptions = {}): number | null {
  return libraryWrite(db, () => {
    const before = snapshotCriterion(db, 'culling_profile', slug);
    const version = writeProfileRule(db, slug, rule);
    recordCriterionVersion(db, 'culling_profile', slug, before, opts);
    return version;
  });
}

function writeProfileRule(db: Db, slug: string, rule: ProfileRule): number | null {
  parseProfileRule(rule);
  const info = db
    .prepare('UPDATE cull_profiles SET rule_json = ?, updated_at = ? WHERE slug = ?')
    .run(JSON.stringify(rule), nowIsoUtc(), slug);
  if (info.changes === 0) throw new Error(`no culling profile ${slug}`);
  const { config } = getCurrentPipelineSetting(db);
  if (!config.culling_profiles.some((r) => r.profile_slug === slug)) return null;
  return createPipelineSettingVersion(
    db,
    {
      ...config,
      culling_profiles: config.culling_profiles.map((r) => (r.profile_slug === slug ? { ...r, rule } : r)),
    },
    `rule of ${slug} changed`,
  );
}

/**
 * Copy the factory profiles into the table and write pipeline-setting version 1, once per library.
 * Returns whether it seeded; the library is marked seeded only once a pipeline setting exists. Runs from
 * `initLibraryDb`; the culling job calls it too, for databases made with the bare schema.
 */
export function seedCullingDefaults(db: Db, dir: string = cullingProfileSeedDir()): boolean {
  const seeded = db.prepare('SELECT 1 FROM library_meta WHERE key = ?').get(CULL_DEFAULTS_SEEDED_META_KEY);
  if (seeded) return false;
  return libraryWrite(db, () => {
    for (const { file, seed } of readSeedFiles(dir)) {
      if (getCullProfile(db, seed.slug)) continue;
      createCullProfile(db, { ...seed, measured: seed.measured ?? false, sourceFilename: file });
    }
    const hasPipeline = () => db.prepare('SELECT 1 FROM cull_pipeline_settings LIMIT 1').get() !== undefined;
    const profile = getCullProfile(db, DEFAULT_CULLING_PROFILE_SLUG);
    if (!hasPipeline() && profile) {
      createPipelineSettingVersion(db, defaultPipelineSetting(profile.slug, profile.rule), 'default');
    }
    // Without a pipeline setting (no seed file found) the next open tries again.
    if (!hasPipeline()) return false;
    db.prepare('INSERT INTO library_meta (key, value) VALUES (?, ?)').run(CULL_DEFAULTS_SEEDED_META_KEY, nowIsoUtc());
    return true;
  });
}
