/**
 * The models this app serves on its own System One endpoint (ADR-0021): every model installed in
 * `app_models_dir`, by its directory name. ONNX models run in the model worker thread (ADR-0020);
 * SenseNova GGUF models run in the bundled engine, one child process per model, started with its first
 * question.
 *
 * Each runtime starts on the first request that needs it and is closed after two idle minutes, which
 * frees the ~2–3.5 GB it holds; the next request starts it again.
 */
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { config, loadLibraryConfig } from '../config.js'
import { AppModelSetupError, installedModels, resolveInstalledModel, weightsFile, type InstalledModel } from './files.js'
import { installedModelId } from './model-id.js'
import type { SystemOneQuestion } from '../systemone/question.js'
import { startModelRuntime, type AnswerRuntime } from './runtime.js'
import { startSenseNovaRuntime } from './sensenova-runtime.js'
import type { ImageAnswer } from './sessions.js'

export const APP_MODELS_IDLE_MS = 120_000

export interface AppModelEntry {
  name: string
  description: string
  release_date: string
  /** The identity stage versions hash: the Hugging Face id and commit, else the weights' hash. */
  x_model_id: string
}

/** A model this app does not serve (HTTP 404). */
export class AppModelNotListed extends Error {}
/** The runtime could not start or died (HTTP 503). */
export class AppModelsUnavailable extends Error {}
/** The runtime answered with an error for this request: an unreadable image, a question too long (HTTP 422). */
export class AppModelAnswerFailed extends Error {}

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e))

function description(m: InstalledModel): string {
  const from = m.revision ? `${m.source}@${m.revision.slice(0, 7)}` : (m.source ?? 'a folder')
  return m.kind === 'sensenova'
    ? `${from}, run by the SenseNova engine in this app`
    : `${from}, converted to ONNX in this app`
}

export class AppModels {
  private onnx: AnswerRuntime | null = null
  private onnxStarting: Promise<AnswerRuntime> | null = null
  /** SenseNova engines by model directory: each holds one model. */
  private readonly engines = new Map<string, Promise<AnswerRuntime>>()
  private inFlight = 0
  private idleTimer: NodeJS.Timeout | null = null

  constructor(
    private readonly modelsDir: () => string,
    private readonly idleMs = APP_MODELS_IDLE_MS,
  ) {}

  /** Nothing until a model is installed. */
  async list(): Promise<AppModelEntry[]> {
    const out: AppModelEntry[] = []
    for (const m of installedModels(this.modelsDir())) {
      out.push({
        name: m.name,
        description: description(m),
        release_date: statSync(join(m.dir, weightsFile(m))).mtime.toISOString().slice(0, 10),
        x_model_id: await installedModelId(m),
      })
    }
    return out
  }

  async answer(name: string, image: Uint8Array, questions: Record<string, SystemOneQuestion>): Promise<ImageAnswer> {
    let model: InstalledModel
    try {
      model = resolveInstalledModel(this.modelsDir(), name)
    } catch (e) {
      if (e instanceof AppModelSetupError) throw new AppModelNotListed(e.message)
      throw e
    }
    this.inFlight += 1
    this.clearIdle()
    try {
      const runtime = await this.ensure(model)
      try {
        return await runtime.answer(model, image, questions)
      } catch (e) {
        if (runtime.broken) {
          await this.drop(model, runtime)
          throw new AppModelsUnavailable(errorMessage(e))
        }
        throw new AppModelAnswerFailed(errorMessage(e))
      }
    } finally {
      this.inFlight -= 1
      this.armIdle()
    }
  }

  private async ensure(model: InstalledModel): Promise<AnswerRuntime> {
    if (model.kind === 'sensenova') return this.ensureEngine(model)
    if (this.onnx && !this.onnx.broken) return this.onnx
    if (this.onnx) {
      const old = this.onnx
      this.onnx = null
      await old.close().catch(() => undefined)
    }
    this.onnxStarting ??= startModelRuntime().finally(() => {
      this.onnxStarting = null
    })
    try {
      this.onnx = await this.onnxStarting
    } catch (e) {
      throw new AppModelsUnavailable(errorMessage(e))
    }
    return this.onnx
  }

  private async ensureEngine(model: InstalledModel): Promise<AnswerRuntime> {
    const live = this.engines.get(model.dir)
    if (live) {
      const runtime = await live.catch(() => null)
      if (runtime && !runtime.broken) return runtime
      await this.drop(model, runtime)
    }
    const starting = startSenseNovaRuntime(model).catch((e) => {
      this.engines.delete(model.dir)
      throw new AppModelsUnavailable(errorMessage(e))
    })
    this.engines.set(model.dir, starting)
    return starting
  }

  private async drop(model: InstalledModel, runtime: AnswerRuntime | null | undefined): Promise<void> {
    if (model.kind === 'sensenova') this.engines.delete(model.dir)
    else if (this.onnx === runtime) this.onnx = null
    await runtime?.close().catch(() => undefined)
  }

  private clearIdle(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = null
  }

  private armIdle(): void {
    if (this.inFlight > 0 || (!this.onnx && this.engines.size === 0)) return
    this.clearIdle()
    this.idleTimer = setTimeout(() => {
      if (this.inFlight === 0) void this.close()
    }, this.idleMs)
    this.idleTimer.unref()
  }

  /**
   * Stop whatever holds one model's files so its directory can be removed: its SenseNova engine, or the
   * ONNX worker (one worker holds every ONNX model, so its next request starts a fresh one).
   */
  async releaseModel(name: string): Promise<void> {
    const dir = join(this.modelsDir(), name)
    const engine = this.engines.get(dir)
    if (engine) {
      this.engines.delete(dir)
      const runtime = await engine.catch(() => null)
      await runtime?.close().catch(() => undefined)
      this.armIdle()
      return
    }
    if (this.onnxStarting) await this.onnxStarting.catch(() => undefined)
    const onnx = this.onnx
    this.onnx = null
    await onnx?.close().catch(() => undefined)
    this.armIdle()
  }

  /** Close the runtimes now; the next request starts them again. */
  async close(): Promise<void> {
    this.clearIdle()
    if (this.onnxStarting) await this.onnxStarting.catch(() => undefined)
    const onnx = this.onnx
    this.onnx = null
    const engines = [...this.engines.values()]
    this.engines.clear()
    await Promise.allSettled([
      onnx?.close(),
      ...engines.map((p) => p.then((r) => r.close(), () => undefined)),
    ])
  }
}

let shared: AppModels | null = null

export function appModels(): AppModels {
  shared ??= new AppModels(() => loadLibraryConfig(config.LT_CONFIG_YAML).appModelsDir)
  return shared
}

/** Frees the runtimes (CLI exit, tests). */
export async function closeAppModels(): Promise<void> {
  await shared?.close()
}
