/**
 * `app_model_install` — bring one model into this app. A SenseNova GGUF model (declared `kind:
 * 'sensenova'`, or a folder of GGUF files) is downloaded from Hugging Face with each file checked
 * against its published size and SHA-256, or linked from the folder; anything else is converted by
 * `scripts/app-models/export_onnx.py` through `uv`, as a child process the job waits on (the event
 * loop stays free, ADR-0018).
 *
 * Cancelling stops the process group or aborts the download and removes what was written. A restart
 * re-queues the job: a download that finished moving the model into place completes without
 * downloading again, and a conversion runs again from the start (what it downloaded stays in the
 * Hugging Face cache).
 *
 * The script runs in its own process group, so the backend's Ctrl-C does not reach it; the backend's exit
 * stops it instead, or a quick restart would have two scripts writing the same `.install-<name>/`.
 */
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import { config, loadLibraryConfig, resourcesRoot } from '../../config.js';
import {
  CONVERTER_PREP_STEP,
  conversionChildSpawnOptions,
  conversionFailureMessage,
  createProcessTreeKiller,
  spawnUv,
  type ProcessTreeKiller,
} from '../../app-models/conversion-run.js';
import { AppModelSetupError, resolveInstalledModel } from '../../app-models/files.js';
import { APP_MODEL_INSTALL_JOB_TYPE } from '../../app-models/install.js';
import {
  SenseNovaDownloadError,
  downloadVerified,
  fetchHfModel,
  folderIsSenseNova,
  placeFolderFile,
  planFolderSenseNova,
  planHfSenseNova,
  writeSenseNovaModelJson,
  type DownloadFile,
  type HfPlan,
} from '../../app-models/sensenova-download.js';
import { isFolderSourceInput } from '../../app-models/folder-source.js';
import { mkdirSync, renameSync } from 'node:fs';
import type { JobRunner } from '../runner.js';
import { asMetadata } from './common.js';

function exportOnnxScriptPath(): string {
  return join(resourcesRoot(), 'scripts', 'app-models', 'export_onnx.py');
}
const CANCEL_POLL_MS = 200;
const KILL_GRACE_MS = 10_000;
const STEP = /^step: (.+)$/;
/** The script's last word on a failure it recognises. */
const SCRIPT_ERROR = /^error: (source|network|unsupported_architecture|parity): (.+)$/;
const STEP_PROGRESS: [RegExp, number][] = [
  [/^looking up/, 5],
  [/^downloading/, 10],
  [/^loading/, 30],
  [/vision tower/, 35],
  [/vision graph/, 40],
  [/^exporting the decoder/, 60],
  [/^checking the decoder/, 85],
];

export const UV_MISSING_MESSAGE =
  "uv is not installed, or not on the backend's PATH: the conversion runs scripts/app-models/export_onnx.py " +
  'through uv (https://docs.astral.sh/uv/getting-started/installation/)';

type Outcome = { ok: true } | { cancelled: true } | { error: string };

/** Process-group ids of the conversions running now. */
const running = new Set<number>();

let killProcessTree: ProcessTreeKiller = createProcessTreeKiller();

/** Test hook: inject how the backend stops a conversion process tree. */
export function setProcessTreeKiller(killer: ProcessTreeKiller): void {
  killProcessTree = killer;
}

export function stopRunningConversions(): void {
  // On Windows, SIGTERM often leaves a detached `uv`/Node conversion tree running; force-kill on shutdown.
  const signal: NodeJS.Signals = process.platform === 'win32' ? 'SIGKILL' : 'SIGTERM';
  for (const pid of running) killProcessTree(pid, signal);
}

function scriptFailure(kind: string, message: string): string {
  return kind === 'parity' ? `Parity check failed: ${message}` : message;
}

function convert(runner: JobRunner, jobId: string, source: string, name: string, modelsDir: string): Promise<Outcome> {
  return new Promise((settle) => {
    runner.setCurrentStep(jobId, CONVERTER_PREP_STEP);
    const script = exportOnnxScriptPath();
    const child = spawnUv(
      ['run', script, source, '--name', name, '--out', modelsDir, '--job-id', jobId],
      conversionChildSpawnOptions(),
    );
    if (child.pid) running.add(child.pid);
    let done = false;
    let cancelled = false;
    let scriptError: string | null = null;
    const stderrTail: string[] = [];
    const stderrLines: string[] = [];
    const finish = (o: Outcome) => {
      if (done) return;
      done = true;
      if (child.pid) running.delete(child.pid);
      clearInterval(poll);
      settle(o);
    };
    const signalGroup = (sig: NodeJS.Signals) => {
      if (child.pid) killProcessTree(child.pid, sig);
    };

    // The runner logs a step itself, so a `step:` line is not logged again.
    createInterface({ input: child.stdout }).on('line', (line) => {
      const step = STEP.exec(line)?.[1];
      if (!step) {
        if (line.trim()) runner.log(jobId, 'info', line);
        return;
      }
      const pct = STEP_PROGRESS.find(([re]) => re.test(step))?.[1];
      if (pct === undefined) runner.setCurrentStep(jobId, step);
      else runner.updateProgress(jobId, pct, step);
    });
    createInterface({ input: child.stderr }).on('line', (line) => {
      if (!line.trim()) return;
      runner.log(jobId, 'info', line);
      const m = SCRIPT_ERROR.exec(line);
      if (m) scriptError = scriptFailure(m[1]!, m[2]!);
      const trimmed = line.trim();
      stderrTail.push(trimmed);
      if (stderrTail.length > 3) stderrTail.shift();
      stderrLines.push(trimmed);
    });

    const poll = setInterval(() => {
      if (cancelled || !runner.isCancelled(jobId)) return;
      cancelled = true;
      signalGroup('SIGTERM');
      setTimeout(() => signalGroup('SIGKILL'), KILL_GRACE_MS).unref();
    }, CANCEL_POLL_MS);

    child.on('error', (e: NodeJS.ErrnoException) => {
      finish({ error: e.code === 'ENOENT' ? UV_MISSING_MESSAGE : `Could not start uv: ${e.message}` });
    });
    child.on('close', (code, signal) => {
      if (cancelled) return finish({ cancelled: true });
      if (code === 0) return finish({ ok: true });
      finish({
        error: conversionFailureMessage(stderrLines.join('\n'), code, scriptError, signal, stderrTail),
      });
    });
  });
}

/** The job whose conversion wrote this directory, if one did. */
function installedByJob(dir: string): string | null {
  try {
    return (JSON.parse(readFileSync(join(dir, 'model.json'), 'utf8')) as { job_id?: string | null }).job_id ?? null;
  } catch {
    return null;
  }
}

const DOWNLOAD_STEP = 'Downloading the model';

/** Watch for a cancel while a download runs; the signal aborts the transfer. */
function cancelWatcher(runner: JobRunner, jobId: string): { signal: AbortSignal; stop: () => void } {
  const controller = new AbortController();
  const poll = setInterval(() => {
    if (runner.isCancelled(jobId)) controller.abort();
  }, CANCEL_POLL_MS);
  return { signal: controller.signal, stop: () => clearInterval(poll) };
}

type InstallOutcome = Outcome;

async function downloadPlanned(
  runner: JobRunner,
  jobId: string,
  plan: HfPlan,
  partial: string,
  signal: AbortSignal,
): Promise<InstallOutcome> {
  try {
    mkdirSync(partial, { recursive: true });
    const total = plan.model.size + plan.mmproj.size;
    const files: DownloadFile[] = [
      { url: plan.model.url, dest: join(partial, plan.model.file), size: plan.model.size, sha256: plan.model.sha256, label: 'the model weights', offset: 0 },
      { url: plan.mmproj.url, dest: join(partial, plan.mmproj.file), size: plan.mmproj.size, sha256: plan.mmproj.sha256, label: 'the vision projector', offset: plan.model.size },
    ];
    let last = -1;
    for (const file of files) {
      runner.updateProgress(jobId, total > 0 ? Math.round((file.offset / total) * 95) : 10, DOWNLOAD_STEP);
      await downloadVerified(
        file,
        total,
        (loaded) => {
          if (total <= 0) return;
          const pct = Math.round((loaded / total) * 95);
          if (pct !== last) {
            last = pct;
            runner.updateProgress(jobId, pct, DOWNLOAD_STEP);
          }
        },
        signal,
      );
    }
    return { ok: true };
  } catch (e) {
    if (signal.aborted) return { cancelled: true };
    if (e instanceof SenseNovaDownloadError) return { error: e.message };
    throw e;
  }
}

function copyFromFolder(source: string, partial: string): InstallOutcome {
  try {
    const plan = planFolderSenseNova(source);
    mkdirSync(partial, { recursive: true });
    placeFolderFile(plan.model, join(partial, 'model.gguf'));
    placeFolderFile(plan.mmproj, join(partial, 'mmproj.gguf'));
    return { ok: true };
  } catch (e) {
    if (e instanceof SenseNovaDownloadError) return { error: e.message };
    throw e;
  }
}

/**
 * Decide what reads the source and run the matching install: the SenseNova download when the job
 * says so (or the source is a folder of GGUF files), else the ONNX conversion.
 */
async function installModel(
  runner: JobRunner,
  jobId: string,
  source: string,
  name: string,
  modelsDir: string,
  declaredKind: string | undefined,
): Promise<InstallOutcome> {
  const folder = isFolderSourceInput(source);
  const kind: 'onnx' | 'sensenova' =
    declaredKind === 'sensenova' || (folder && folderIsSenseNova(source)) ? 'sensenova' : 'onnx';
  if (kind === 'onnx') return convert(runner, jobId, source, name, modelsDir);

  const partial = join(modelsDir, `.install-${name}`);
  const watch = cancelWatcher(runner, jobId);
  let outcome: InstallOutcome;
  let modelJson: { source: string; revision: string | null } = { source, revision: null };
  try {
    if (folder) {
      outcome = copyFromFolder(source, partial);
    } else {
      const files = await fetchHfModel(source, watch.signal);
      const plan = planHfSenseNova(files);
      modelJson = { source: plan.repo, revision: plan.revision };
      outcome = await downloadPlanned(runner, jobId, plan, partial, watch.signal);
    }
  } catch (e) {
    if (watch.signal.aborted) outcome = { cancelled: true };
    else if (e instanceof SenseNovaDownloadError) outcome = { error: e.message };
    else throw e;
  } finally {
    watch.stop();
  }
  if ('ok' in outcome) {
    // A cancel that landed while the last file finished wins: the model is not installed after all.
    if (runner.isCancelled(jobId)) {
      rmSync(partial, { recursive: true, force: true });
      return { cancelled: true };
    }
    writeSenseNovaModelJson(partial, { ...modelJson, job_id: jobId });
    mkdirSync(modelsDir, { recursive: true });
    rmSync(join(modelsDir, name), { recursive: true, force: true });
    renameSync(partial, join(modelsDir, name));
  }
  rmSync(partial, { recursive: true, force: true });
  return outcome;
}

export async function handleAppModelInstall(runner: JobRunner, jobId: string, metadata: unknown): Promise<void> {
  const meta = asMetadata(metadata);
  const source = typeof meta.source === 'string' ? meta.source : null;
  const name = typeof meta.name === 'string' ? meta.name : null;
  if (!source || !name) {
    runner.failJob(jobId, `${APP_MODEL_INSTALL_JOB_TYPE} needs metadata.source and metadata.name`);
    return;
  }
  const modelsDir = loadLibraryConfig(config.LT_CONFIG_YAML).appModelsDir;
  const finalDir = join(modelsDir, name);

  // Re-queued after a restart that came once the files were in place: nothing left to install.
  if (!(existsSync(finalDir) && installedByJob(finalDir) === jobId)) {
    const declaredKind = meta.kind === 'sensenova' ? 'sensenova' : undefined;
    runner.persistCheckpoint(jobId, { step: declaredKind === 'sensenova' ? 'downloading' : 'converting' });
    const outcome = await installModel(runner, jobId, source, name, modelsDir, declaredKind);
    if ('cancelled' in outcome) {
      runner.finalizeCancelled(jobId);
      return;
    }
    if ('error' in outcome) {
      runner.failJob(jobId, outcome.error);
      return;
    }
  }

  let model;
  try {
    model = resolveInstalledModel(modelsDir, name);
  } catch (e) {
    if (!(e instanceof AppModelSetupError)) throw e;
    runner.failJob(jobId, `The conversion finished, but ${e.message}`);
    return;
  }
  runner.clearCheckpoint(jobId);
  runner.completeJob(jobId, {
    name,
    source: model.source,
    revision: model.revision,
    vision: model.visionDir ? basename(model.visionDir) : null,
  });
}
