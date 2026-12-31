/**
 * Adding a model to this app: what the source is, what the model is called, and the conversion job
 * (`app_model_install`) that runs `scripts/app-models/export_onnx.py` through `uv`.
 *
 * A model being converted is its job; an installed one is its directory (`files.ts`). The script writes
 * under a dot directory and renames it when every check has passed, so a failed or cancelled conversion
 * leaves nothing that lists.
 */
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { basename, dirname, join } from 'node:path';
import { config, expandUserPath, loadLibraryConfig, updateConfigYamlCullingModel } from '../config.js';
import { STAGE_NAMES } from '../cull/stage-models.js';
import type { StageKind } from '../cull/types.js';
import { isFolderSourceInput } from './folder-source.js';
import type { Db } from '../db/connection.js';
import { createJob, getActiveJobs, type JobRow } from '../db/jobs/jobs.js';
import { directorySize, installedModels, type ModelKind } from './files.js';
import { folderIsSenseNova } from './sensenova-download.js';
import { THIS_APP_ENDPOINT } from '../systemone/client.js';

export const APP_MODEL_INSTALL_JOB_TYPE = 'app_model_install';

/** A source that is neither a folder nor a Hugging Face id, or one already converting (HTTP 400 / 409). */
export class AppModelSourceError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 409 = 400,
  ) {
    super(message);
  }
}

export type ModelSource =
  | { kind: 'folder'; /** Absolute, `~` expanded. */ source: string }
  | { kind: 'hugging_face'; /** `id` or `id@revision`, as entered. */ source: string };

const HUGGING_FACE_ID = /^[A-Za-z0-9][\w.-]*\/[\w.-]+(@[\w./-]+)?$/;
/** Checkpoint folder names that say nothing about the model: the parent's name goes before them. */
const GENERIC_FOLDER = /^(best|last|latest|final|model|checkpoint([-_]\d+)?)$/i;

/** Finder's "Copy as Pathname" wraps paths with spaces in single quotes. */
function unquote(raw: string): string {
  const t = raw.trim();
  const q = t[0];
  return t.length >= 2 && (q === "'" || q === '"') && t[t.length - 1] === q ? t.slice(1, -1).trim() : t;
}

export type ParseModelSourceDeps = {
  path: Pick<typeof path, 'resolve'>;
  expandUserPath: (raw: string) => string;
  existsSync: (p: string) => boolean;
  statSync: (p: string) => { isDirectory(): boolean };
};

const defaultParseModelSourceDeps = (): ParseModelSourceDeps => ({
  path,
  expandUserPath,
  existsSync,
  statSync,
});

export function parseModelSource(raw: string, deps: ParseModelSourceDeps = defaultParseModelSourceDeps()): ModelSource {
  const text = unquote(raw);
  if (isFolderSourceInput(text)) {
    const folderPath = deps.path.resolve(deps.expandUserPath(text));
    if (!deps.existsSync(folderPath) || !deps.statSync(folderPath).isDirectory()) {
      throw new AppModelSourceError(`No folder at ${folderPath}`);
    }
    return { kind: 'folder', source: folderPath };
  }
  if (HUGGING_FACE_ID.test(text)) return { kind: 'hugging_face', source: text };
  throw new AppModelSourceError(
    'Enter a folder in Hugging Face format or a Hugging Face id (owner/name, or owner/name@revision)',
  );
}

function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[^a-z0-9]+|-+$/g, '') || 'model';
}

/** What the source would be called, made unique against `taken`. */
export function modelNameFor(src: ModelSource, taken: ReadonlySet<string>): string {
  let name: string;
  if (src.kind === 'hugging_face') {
    const repo = src.source.split('@')[0]!;
    name = slug(repo.split('/')[1]!);
  } else {
    const leaf = basename(src.source);
    name = slug(GENERIC_FOLDER.test(leaf) ? `${basename(dirname(src.source))}-${leaf}` : leaf);
  }
  if (!taken.has(name)) return name;
  let i = 2;
  while (taken.has(`${name}-${i}`)) i += 1;
  return `${name}-${i}`;
}

export interface AppModelStatus {
  name: string;
  source: string | null;
  revision: string | null;
  status: 'ready' | 'converting';
  job_id: string | null;
  /** For an ONNX model: the model whose `vision.onnx` it reads, when that is another installed model. */
  vision_from?: string | null;
  /** What reads it: the ONNX worker, or the SenseNova engine; null while converting where that is not known yet. */
  kind?: ModelKind | null;
}

/** What removing a model takes with it, so the confirmation can say so before it happens. */
export interface AppModelRemoval {
  /** Bytes of the model's files; 0 while it is still converting. */
  size_bytes: number;
  /** Installed models that read their vision tower from this one: they block its removal. */
  dependents: string[];
}

/** A listed model with what removing it would take: the `/api/app-models` row. */
export type AppModelEntry = AppModelStatus & AppModelRemoval;

export interface InstallJobMetadata {
  source: string;
  name: string;
  /** What reads the model: the ONNX converter (default) or the SenseNova GGUF download. */
  kind?: ModelKind;
}

function installJobs(activeJobs: readonly JobRow[]): (JobRow & { metadata: Partial<InstallJobMetadata> })[] {
  return activeJobs
    .filter((j) => j.type === APP_MODEL_INSTALL_JOB_TYPE)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** Installed models, then the ones still converting, in the order they were added. */
export function listAppModels(modelsDir: string, jobsDb: Db): AppModelStatus[] {
  const ready: AppModelStatus[] = installedModels(modelsDir).map((m) => ({
    name: m.name,
    source: m.source,
    revision: m.revision,
    status: 'ready',
    job_id: m.jobId,
    vision_from: m.visionFrom,
    kind: m.kind,
  }));
  const readyNames = new Set(ready.map((m) => m.name));
  const converting: AppModelStatus[] = installJobs(getActiveJobs(jobsDb))
    .filter((j) => j.metadata.name && !readyNames.has(j.metadata.name))
    .map((j) => ({
      name: j.metadata.name!,
      source: j.metadata.source ?? null,
      revision: null,
      status: 'converting',
      job_id: j.id,
      vision_from: null,
      kind: j.metadata.kind ?? null,
    }));
  return [...ready, ...converting];
}

/**
 * Queues the conversion; the model lists as converting until the job has installed it. `opts.name`
 * installs it under a name of Fixer's choosing, used as is; `opts.kind` says the SenseNova engine
 * reads it (else a folder of GGUF files says so).
 */
export function addAppModel(
  jobsDb: Db,
  modelsDir: string,
  raw: string,
  opts: { name?: string; kind?: ModelKind } = {},
): { name: string; job_id: string } {
  const src = parseModelSource(raw);
  const active = installJobs(getActiveJobs(jobsDb));
  const same = active.find((j) => j.metadata.source === src.source);
  if (same) throw new AppModelSourceError(`Already converting as ${same.metadata.name}`, 409);
  const taken = new Set<string>(active.map((j) => j.metadata.name).filter((n): n is string => Boolean(n)));
  if (existsSync(modelsDir)) for (const d of readdirSync(modelsDir)) taken.add(d.replace(/^\.install-/, ''));
  const name = opts.name ?? modelNameFor(src, taken);
  const kind = opts.kind ?? (src.kind === 'folder' && folderIsSenseNova(src.source) ? 'sensenova' : undefined);
  const metadata: InstallJobMetadata = kind ? { source: src.source, name, kind } : { source: src.source, name };
  return { name, job_id: createJob(jobsDb, APP_MODEL_INSTALL_JOB_TYPE, metadata) };
}

const STAGE_KINDS: readonly StageKind[] = ['culling_profile', 'score_forecast'];
const INSTALL_PARTIAL_PREFIX = '.install-';

/** A name that can be a model directory: no dot-prefixed installs, no separators. */
export function isRemovableModelName(name: string): boolean {
  return name !== '' && !name.startsWith('.') && !name.includes('/') && !name.includes('\\') && name !== '..';
}

/** Installed models whose `vision.onnx` lives in this model's directory. */
function dependentsOf(modelsDir: string, name: string): string[] {
  return installedModels(modelsDir)
    .filter((m) => m.visionFrom === name)
    .map((m) => m.name);
}

/** Every listed model with what removing it would do. */
export function listAppModelsWithRemoval(modelsDir: string, jobsDb: Db): AppModelEntry[] {
  return listAppModels(modelsDir, jobsDb).map((m) => ({
    ...m,
    size_bytes: m.status === 'ready' ? directorySize(join(modelsDir, m.name)) : 0,
    dependents: dependentsOf(modelsDir, m.name),
  }));
}

/** Raised when another installed model reads its vision tower from the model being removed (HTTP 409). */
export class AppModelInUseError extends Error {
  constructor(
    readonly model: string,
    readonly dependents: readonly string[],
  ) {
    super(
      `${model} cannot be removed while ${dependents.join(', ')} ${dependents.length === 1 ? 'reads' : 'read'} its vision tower from it. Remove ${dependents.length === 1 ? dependents[0] : 'those models'} first.`,
    );
    this.name = 'AppModelInUseError';
  }
}

/** Raised when this app has no such model (HTTP 404). */
export class AppModelNotInstalledError extends Error {
  constructor(readonly model: string) {
    super(`${model} is not a model in this app`);
    this.name = 'AppModelNotInstalledError';
  }
}

export interface AppModelRemoveResult {
  name: string;
  /** The install job of a model still converting, which the caller cancels; null for an installed model. */
  job_id: string | null;
  /** Culling stages whose model was cleared, by display name. */
  stages_cleared: string[];
}

/**
 * Removes a model from this app: its directory (or the partial install), and it as the model of any
 * Decide stage (the endpoint stays this app, with no model). Refuses while another installed model
 * reads its vision tower. `beforeDelete` releases any runtime holding the model's files first.
 */
export async function removeAppModel(
  modelsDir: string,
  jobsDb: Db,
  name: string,
  opts: { beforeDelete?: (name: string) => Promise<void> } = {},
): Promise<AppModelRemoveResult> {
  if (!isRemovableModelName(name)) throw new AppModelNotInstalledError(name);
  const listed = listAppModels(modelsDir, jobsDb).find((m) => m.name === name);
  if (!listed) throw new AppModelNotInstalledError(name);
  const dependents = dependentsOf(modelsDir, name);
  if (dependents.length > 0) throw new AppModelInUseError(name, dependents);

  await opts.beforeDelete?.(name);
  if (existsSync(join(modelsDir, name))) rmSync(join(modelsDir, name), { recursive: true, force: true });
  const partial = join(modelsDir, `${INSTALL_PARTIAL_PREFIX}${name}`);
  if (existsSync(partial)) rmSync(partial, { recursive: true, force: true });

  const cleared: string[] = [];
  const configPath = config.LT_CONFIG_YAML;
  const models = loadLibraryConfig(configPath).cullingModels;
  for (const kind of STAGE_KINDS) {
    if (models[kind].endpoint === THIS_APP_ENDPOINT && models[kind].model === name) {
      updateConfigYamlCullingModel(configPath, kind, { endpoint: THIS_APP_ENDPOINT, model: '' });
      cleared.push(STAGE_NAMES[kind]);
    }
  }
  return { name, job_id: listed.status === 'converting' ? listed.job_id : null, stages_cleared: cleared };
}
