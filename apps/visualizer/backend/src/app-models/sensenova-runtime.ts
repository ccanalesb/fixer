/**
 * A SenseNova GGUF model in this app, from the main thread: the bundled `sensenova-decision-infer`
 * engine as a child process in worker mode, one model per process. It speaks one JSON line in and one
 * out: the request carries the image as a data URL and the questions as System One asks them; the
 * answer holds each question's level probabilities, mapped here to the same `ImageAnswer` the ONNX
 * worker returns, so everything above the runtime — the System One endpoint, culling — is unchanged.
 *
 * The engine keeps the model and its inference context in memory (~3.5 GB for Q4) while it runs; it is
 * closed with the runtime when idle. Images go as 512 px JPEG: the engine's cost grows with the image
 * tokens, and that is the size the Score forecast's answers were read at. The engine also takes a
 * natural-language state with the image; the sentence below is the one the model was measured with, so
 * its probabilities mean what the Score forecast threshold was set on. System One's own `state` stays
 * empty: the endpoint answers about the image alone.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { performance } from 'node:perf_hooks'
import { resourcesRoot } from '../config.js'
import sharp from '../imaging/sharp.js'
import type { SystemOneQuestion } from '../systemone/question.js'
import type { AnswerRuntime } from './runtime.js'
import type { ImageAnswer, ModelAnswers, ModelRef } from './sessions.js'

export const ENGINE_IMAGE_MAX = 512
export const ENGINE_JPEG_QUALITY = 90
/** The context sentence the engine's answers were measured with. */
export const ENGINE_STATE = 'The attached photograph.'

const ENGINE_NAME = process.platform === 'win32' ? 'sensenova-decision-infer.exe' : 'sensenova-decision-infer'
/** A model load takes seconds on a fast machine; past this the engine is stuck. */
const READY_TIMEOUT_MS = 180_000
/** Grace before a closing engine is killed. */
const CLOSE_GRACE_MS = 5_000

/** The engine shipped with the app (`resourcesRoot()/bin`), or one on the PATH in a source install. */
export function resolveSenseNovaEngine(): string {
  const bundled = join(resourcesRoot(), 'bin', ENGINE_NAME)
  if (existsSync(bundled)) return bundled
  return ENGINE_NAME
}

/** Engines running now, so a backend exit can stop them before a restart spawns another. */
const running = new Set<ChildProcessWithoutNullStreams>()

export function stopSenseNovaEngines(): void {
  for (const child of running) {
    try {
      child.kill(process.platform === 'win32' ? undefined : 'SIGTERM')
    } catch {
      // Already gone.
    }
  }
}

function spawnEngine(model: ModelRef): ChildProcessWithoutNullStreams {
  const args = [join(model.dir, 'model.gguf'), join(model.dir, 'mmproj.gguf'), '--worker']
  const options = { stdio: ['pipe', 'pipe', 'pipe'] as ['pipe', 'pipe', 'pipe'], windowsHide: true }
  // Test hook: LT_SENSENOVA_ENGINE points at a Node script standing in for the engine binary.
  const wrapper = process.env.LT_SENSENOVA_ENGINE
  const child = wrapper
    ? spawn(process.execPath, [wrapper, ...args], options)
    : spawn(resolveSenseNovaEngine(), args, options)
  return child as ChildProcessWithoutNullStreams
}

/** The image as the engine takes it: a JPEG data URL, no side longer than ENGINE_IMAGE_MAX. */
export async function engineImage(image: Uint8Array): Promise<string> {
  const jpeg = await sharp(Buffer.from(image.buffer, image.byteOffset, image.byteLength))
    .resize({ width: ENGINE_IMAGE_MAX, height: ENGINE_IMAGE_MAX, fit: 'inside', withoutEnlargement: true, kernel: 'cubic' })
    .jpeg({ quality: ENGINE_JPEG_QUALITY })
    .toBuffer()
  return `data:image/jpeg;base64,${jpeg.toString('base64')}`
}

interface EngineAnswer {
  type?: string
  noul?: number
  probabilities?: Record<string, number>
}

/** The engine's probabilities for one question in the order the question lists its levels. */
export function levelsFromEngine(qid: string, q: SystemOneQuestion, raw: unknown): number[] {
  const a = (raw ?? {}) as EngineAnswer
  const bad = (why: string) => new Error(`The engine sent a malformed answer to ${qid}: ${why}`)
  if (a.type !== q.type) throw bad(raw === undefined ? 'no answer' : `a ${a.type ?? 'unreadable'} answer`)
  if (q.type === 'noul') {
    if (typeof a.noul !== 'number') throw bad('no noul value')
    return [1 - a.noul, a.noul]
  }
  const keys =
    q.type === 'score'
      ? (q.criteria as string[]).map((_, i) => String(i))
      : Array.isArray(q.criteria)
        ? q.criteria
        : Object.keys(q.criteria ?? {})
  return keys.map((k) => {
    const p = a.probabilities?.[k]
    if (typeof p !== 'number') throw bad(`no probability for level ${k}`)
    return p
  })
}

export function answersFromEngine(
  questions: Record<string, SystemOneQuestion>,
  raw: unknown,
): { answers: ModelAnswers; inputTokens: number } {
  const body = (raw ?? {}) as { answers?: Record<string, unknown>; usage?: { input_tokens?: number } }
  if (!body.answers || typeof body.answers !== 'object') throw new Error('The engine sent an answer with no answers')
  const answers: ModelAnswers = {}
  for (const [qid, q] of Object.entries(questions)) answers[qid] = levelsFromEngine(qid, q, body.answers[qid])
  return { answers, inputTokens: typeof body.usage?.input_tokens === 'number' ? body.usage.input_tokens : 0 }
}

export class SenseNovaRuntime implements AnswerRuntime {
  private failure: Error | null = null
  private pending: { resolve: (v: unknown) => void; reject: (e: Error) => void } | null = null
  private queue: Promise<void> = Promise.resolve()
  private readonly stderrTail: string[] = []
  private closing = false

  private constructor(
    private readonly child: ChildProcessWithoutNullStreams,
    private readonly modelDir: string,
  ) {
    running.add(child)
    createInterface({ input: child.stderr }).on('line', (line) => {
      const t = line.trim()
      if (!t) return
      this.stderrTail.push(t)
      if (this.stderrTail.length > 3) this.stderrTail.shift()
    })
  }

  /** Spawn the engine on the model's two GGUF files and wait until it prints `{"ready":true}`. */
  static async start(model: ModelRef): Promise<SenseNovaRuntime> {
    const child = spawnEngine(model)
    const runtime = new SenseNovaRuntime(child, model.dir)
    try {
      await runtime.waitReady()
    } catch (e) {
      runtime.close()
      throw e
    }
    return runtime
  }

  private waitReady(): Promise<void> {
    const child = this.child
    return new Promise<void>((resolve, reject) => {
      let buffer = ''
      let settled = false
      const settle = (fn: () => void) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        fn()
      }
      const timer = setTimeout(
        () => settle(() => reject(new Error(`The SenseNova engine did not become ready in ${READY_TIMEOUT_MS / 1000} s`))),
        READY_TIMEOUT_MS,
      )
      timer.unref()
      child.stdout.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8')
        let nl: number
        while ((nl = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, nl).trim()
          buffer = buffer.slice(nl + 1)
          if (!line) continue
          if (!settled) {
            let ready = false
            try {
              ready = Boolean((JSON.parse(line) as { ready?: boolean }).ready)
            } catch {
              // not the ready line
            }
            if (ready) settle(resolve)
            else settle(() => reject(new Error(`The SenseNova engine sent an unexpected first line: ${line.slice(0, 120)}`)))
          } else {
            this.onResponse(line)
          }
        }
      })
      child.on('error', (e) => {
        if (!settled) settle(() => reject(new Error(`Could not start the SenseNova engine: ${e.message}`)))
        else this.fail(new Error(`The SenseNova engine failed: ${e.message}`))
      })
      child.on('exit', (code, signal) => {
        const tail = this.stderrTail.length ? `: ${this.stderrTail.join(' · ')}` : ''
        const how = signal ? `stopped by ${signal}` : `exit code ${code}`
        if (!settled) settle(() => reject(new Error(`The SenseNova engine failed to start (${how})${tail}`)))
        else if (!this.closing) this.fail(new Error(`The SenseNova engine exited (${how})${tail}`))
      })
      child.on('exit', () => running.delete(child))
    })
  }

  private fail(e: Error): void {
    this.failure = e
    const p = this.pending
    this.pending = null
    p?.reject(e)
  }

  private onResponse(line: string): void {
    const p = this.pending
    if (!p) return
    this.pending = null
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      p.reject(new Error(`The SenseNova engine sent something that is not JSON: ${line.slice(0, 120)}`))
      return
    }
    const err = (parsed as { error?: unknown }).error
    if (typeof err === 'string') {
      p.reject(new Error(`The SenseNova engine could not answer: ${err}`))
      return
    }
    p.resolve(parsed)
  }

  get broken(): boolean {
    return this.failure !== null
  }

  answer(model: ModelRef, image: Uint8Array, questions: Record<string, SystemOneQuestion>): Promise<ImageAnswer> {
    if (this.failure) return Promise.reject(this.failure)
    const run = this.queue.then(() => this.send(model, image, questions))
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private async send(model: ModelRef, image: Uint8Array, questions: Record<string, SystemOneQuestion>): Promise<ImageAnswer> {
    if (model.dir !== this.modelDir) throw new Error(`${model.name} is not the model this engine holds`)
    const t0 = performance.now()
    const dataUrl = await engineImage(image)
    const prep = (performance.now() - t0) / 1000
    const reply = new Promise<unknown>((resolve, reject) => {
      this.pending = { resolve, reject }
    })
    // The engine takes no model name here: the process holds the one model it was started on.
    const line = `${JSON.stringify({ state: ENGINE_STATE, images: [dataUrl], questions })}\n`
    this.child.stdin.write(line)
    const raw = await reply
    const total = (performance.now() - t0) / 1000
    const { answers, inputTokens } = answersFromEngine(questions, raw)
    return { answers, seconds: { prep, vision: 0, decoder: total - prep, total }, inputTokens }
  }

  close(): Promise<void> {
    if (this.closing) return Promise.resolve()
    this.closing = true
    const child = this.child
    return new Promise<void>((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) return resolve()
      const done = () => {
        clearTimeout(kill)
        resolve()
      }
      child.once('exit', done)
      const kill = setTimeout(() => {
        try {
          child.kill('SIGKILL')
        } catch {
          // Already gone.
        }
      }, CLOSE_GRACE_MS)
      kill.unref()
      try {
        child.stdin.end()
      } catch {
        // Already closed.
      }
    })
  }
}

/** The one place a SenseNova engine is started. */
export function startSenseNovaRuntime(model: ModelRef): Promise<AnswerRuntime> {
  return SenseNovaRuntime.start(model)
}
