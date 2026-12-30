/**
 * A SenseNova GGUF model installed from Hugging Face or from a folder: the two files the bundled
 * engine reads (`model.gguf` and `mmproj.gguf`), checked against the sizes and SHA-256 the Hugging
 * Face repository publishes, then a `model.json` that names the model by its repository and commit.
 *
 * A source with no `.gguf` files is not a SenseNova model and is left to the ONNX conversion
 * (`export_onnx.py`).
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  createWriteStream,
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { Readable, Transform, type TransformCallback } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** Test hook: LT_HF_BASE_URL points the Hugging Face calls at a local server. */
const hfBase = (): string => process.env.LT_HF_BASE_URL ?? 'https://huggingface.co';

export class SenseNovaDownloadError extends Error {}

export interface HfSibling {
  path: string;
  size: number;
  sha256: string | null;
}

export interface HfModelFiles {
  repo: string;
  /** The commit the files are read at. */
  revision: string;
  siblings: HfSibling[];
}

interface HfApiSibling {
  rfilename: string;
  size?: number;
  lfs?: { sha256?: string; size?: number } | null;
}

/** The files of a Hugging Face model at `revision` (or its default branch). */
export async function fetchHfModel(source: string, signal?: AbortSignal): Promise<HfModelFiles> {
  const [repo, rev] = source.split('@');
  const url = `${hfBase()}/api/models/${repo}${rev ? `/revision/${encodeURIComponent(rev)}` : ''}?blobs=true`;
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new SenseNovaDownloadError(`Could not reach Hugging Face (${e instanceof Error ? e.message : String(e)})`);
  }
  if (!res.ok) {
    if (res.status === 404) throw new SenseNovaDownloadError(`${repo} has no revision ${rev}`);
    if (res.status === 401 || res.status === 403) {
      throw new SenseNovaDownloadError(`${repo} is not a model on Hugging Face, or it is private`);
    }
    throw new SenseNovaDownloadError(`Hugging Face answered ${res.status} for ${repo}`);
  }
  const body = (await res.json()) as { sha?: string; siblings?: HfApiSibling[] };
  if (!body.sha) throw new SenseNovaDownloadError(`Hugging Face sent no revision for ${repo}`);
  return {
    repo: repo!,
    revision: body.sha,
    siblings: (body.siblings ?? []).map((s) => ({
      path: s.rfilename,
      size: s.lfs?.size ?? s.size ?? 0,
      sha256: s.lfs?.sha256 ?? null,
    })),
  };
}

const isGguf = (path: string) => /\.gguf$/i.test(path);
const isMmproj = (path: string) => /(^|\/)mmproj[^/]*\.gguf$/i.test(path);

/** Whether a folder holds a GGUF model the SenseNova engine reads. */
export function folderIsSenseNova(folder: string): boolean {
  if (!existsSync(folder) || !statSync(folder).isDirectory()) return false;
  const files = readdirSync(folder).filter(isGguf);
  return files.some(isMmproj) && files.some((f) => !isMmproj(f));
}

/** The one weights file and the one vision projector a GGUF model needs, or why the source is not one. */
export function pickSenseNovaFiles<T extends { path: string }>(files: readonly T[], what: string): { model: T; mmproj: T } {
  const gguf = files.filter((f) => isGguf(f.path));
  const mmprojs = gguf.filter((f) => isMmproj(f.path));
  const models = gguf.filter((f) => !isMmproj(f.path));
  if (mmprojs.length === 0) {
    throw new SenseNovaDownloadError(`${what} has no mmproj .gguf file: the SenseNova engine needs the vision projector`);
  }
  if (models.length === 0) throw new SenseNovaDownloadError(`${what} has no model .gguf file`);
  const named = models.filter((f) => /(^|\/)model\.gguf$/i.test(f.path));
  if (models.length > 1 && named.length !== 1) {
    throw new SenseNovaDownloadError(
      `${what} has ${models.length} model .gguf files (${models.map((f) => f.path).join(', ')}): add a folder with one`,
    );
  }
  return { model: named.length === 1 ? named[0]! : models[0]!, mmproj: mmprojs[0]! };
}

export interface PlannedFile {
  url: string;
  /** The file name inside the model directory. */
  file: string;
  size: number;
  sha256: string | null;
}

export interface HfPlan {
  /** `repo` without the revision, and the commit the files come from: what `model.json` records. */
  repo: string;
  revision: string;
  model: PlannedFile;
  mmproj: PlannedFile;
}

/** The downloads for a Hugging Face model: both GGUF files at the resolved commit. */
export function planHfSenseNova(files: HfModelFiles): HfPlan {
  const picked = pickSenseNovaFiles(files.siblings, files.repo);
  const toPlan = (f: HfSibling, file: string): PlannedFile => ({
    url: `${hfBase()}/${files.repo}/resolve/${files.revision}/${f.path}`,
    file,
    size: f.size,
    sha256: f.sha256,
  });
  return {
    repo: files.repo,
    revision: files.revision,
    model: toPlan(picked.model, 'model.gguf'),
    mmproj: toPlan(picked.mmproj, 'mmproj.gguf'),
  };
}

/** The files to link or copy for a model folder on disk. */
export function planFolderSenseNova(folder: string): { model: string; mmproj: string } {
  if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new SenseNovaDownloadError(`No folder at ${folder}`);
  const entries = readdirSync(folder, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => ({ path: e.name }));
  const picked = pickSenseNovaFiles(entries, folder);
  return { model: join(folder, picked.model.path), mmproj: join(folder, picked.mmproj.path) };
}

class Progress extends Transform {
  constructor(private readonly onChunk: (n: number) => void) {
    super();
  }
  override _transform(chunk: Buffer, _enc: BufferEncoding, cb: TransformCallback): void {
    this.onChunk(chunk.length);
    cb(null, chunk);
  }
}

export interface DownloadFile {
  url: string;
  dest: string;
  size: number;
  sha256: string | null;
  label: string;
  /** Bytes of this file already accounted for before it started (the files before it). */
  offset: number;
}

/**
 * Download one file to `dest`: streamed to `<dest>.part`, hashed as it goes, checked against the size
 * and SHA-256 the repository publishes, then renamed into place. `onBytes` gets the total across all
 * files of the model.
 */
export async function downloadVerified(
  file: DownloadFile,
  totalBytes: number,
  onBytes: (loaded: number, total: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  const part = `${file.dest}.part`;
  let res: Response;
  try {
    res = await fetch(file.url, { signal, redirect: 'follow' });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new SenseNovaDownloadError(
      `Could not reach Hugging Face for ${file.label} (${e instanceof Error ? e.message : String(e)})`,
    );
  }
  if (!res.ok || !res.body) {
    const why = res.status === 401 || res.status === 403 ? ' (private or gone)' : '';
    throw new SenseNovaDownloadError(`Downloading ${file.label} failed: Hugging Face answered ${res.status}${why}`);
  }
  const hash = createHash('sha256');
  let got = 0;
  const body = Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]);
  body.on('data', (chunk: Buffer) => hash.update(chunk));
  try {
    await pipeline(
      body,
      new Progress((n) => {
        got += n;
        onBytes(file.offset + got, totalBytes);
      }),
      createWriteStream(part),
    );
  } catch (e) {
    rmSync(part, { force: true });
    if (signal?.aborted) throw e;
    if (file.size > 0 && got < file.size) {
      throw new SenseNovaDownloadError(
        `${file.label} is ${got} bytes; Hugging Face says ${file.size}. The download was incomplete`,
      );
    }
    throw new SenseNovaDownloadError(`Downloading ${file.label} stopped: ${e instanceof Error ? e.message : String(e)}`);
  }
  const digest = hash.digest('hex');
  const expectedSize = file.size > 0 ? file.size : got;
  if (got !== expectedSize) {
    rmSync(part, { force: true });
    throw new SenseNovaDownloadError(
      `${file.label} is ${got} bytes; Hugging Face says ${expectedSize}. The download was incomplete`,
    );
  }
  if (file.sha256 && digest !== file.sha256) {
    rmSync(part, { force: true });
    throw new SenseNovaDownloadError(`${file.label} does not match its SHA-256 (expected ${file.sha256}, got ${digest})`);
  }
  renameSync(part, file.dest);
}

/** Write the `model.json` the files module reads: the SenseNova kind, source, revision and job. */
export function writeSenseNovaModelJson(
  dir: string,
  meta: { source: string; revision: string | null; job_id: string | null },
): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'model.json'), JSON.stringify({ kind: 'sensenova', ...meta }, null, 2));
}

/** A file from the source folder as it goes into the install: hard link when the volume allows, else a copy. */
export function placeFolderFile(from: string, to: string): void {
  try {
    linkSync(from, to);
  } catch {
    copyFileSync(from, to);
  }
}
