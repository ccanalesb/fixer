/**
 * A SenseNova GGUF model in this app: listed with its two GGUF files, answered by the bundled engine as
 * a child process (a Node stand-in that speaks the worker protocol), mapped to the same probabilities
 * and wire shape as the ONNX models, and closed when idle.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { systemOneApp } from '../src/api/systemone.js'
import { AppModelAnswerFailed, AppModels, AppModelsUnavailable } from '../src/app-models/app-models.js'
import type { SystemOneQuestion } from '../src/systemone/question.js'

const FAKE_ENGINE = join(dirname(fileURLToPath(import.meta.url)), 'helpers/fake-sensenova-engine.mjs')
const SOURCE = 'sensenova/SenseNova-Decision-4B-GGUF-Q4'
const REVISION = '017e641316c3999ecac2ffcd88f678a0280994ce'

let dir: string
let modelsDir: string
let log: string
const env: Record<string, string | undefined> = {}
const KEYS = ['LT_SENSENOVA_ENGINE', 'LT_FAKE_ENGINE_LOG', 'LT_FAKE_ENGINE_BAD_MODEL', 'LT_FAKE_ENGINE_FAIL_NTH', 'LT_FAKE_ENGINE_DIE_NTH', 'LT_FAKE_ENGINE_DELAY_MS']

beforeEach(() => {
  // The engine reads these at spawn: set them before any test starts one, so a test can change them later.
  delete process.env.LT_FAKE_ENGINE_FAIL_NTH
  delete process.env.LT_FAKE_ENGINE_DIE_NTH
  delete process.env.LT_FAKE_ENGINE_BAD_MODEL
  delete process.env.LT_FAKE_ENGINE_DELAY_MS
  dir = mkdtempSync(join(tmpdir(), 'lt-sensenova-'))
  modelsDir = join(dir, 'models')
  log = join(dir, 'engine.jsonl')
  const m = join(modelsDir, 'sensenova-decision-4b')
  mkdirSync(m, { recursive: true })
  writeFileSync(join(m, 'model.gguf'), 'weights')
  writeFileSync(join(m, 'mmproj.gguf'), 'projector')
  writeFileSync(join(m, 'model.json'), JSON.stringify({ kind: 'sensenova', source: SOURCE, revision: REVISION, job_id: 'j1' }))
  for (const k of KEYS) env[k] = process.env[k]
  process.env.LT_SENSENOVA_ENGINE = FAKE_ENGINE
  process.env.LT_FAKE_ENGINE_LOG = log
  delete process.env.LT_FAKE_ENGINE_BAD_MODEL
  delete process.env.LT_FAKE_ENGINE_FAIL_NTH
  delete process.env.LT_FAKE_ENGINE_DIE_NTH
  delete process.env.LT_FAKE_ENGINE_DELAY_MS
})

afterEach(() => {
  for (const k of KEYS) {
    if (env[k] === undefined) delete process.env[k]
    else process.env[k] = env[k]
  }
  rmSync(dir, { recursive: true, force: true })
})

const QUESTIONS: Record<string, SystemOneQuestion> = {
  'culling_profile:default:7#7|connotation': { type: 'score', instructions: 'What does it suggest?', criteria: ['1', '2', '3', '4', '5'] },
  'score_forecast#framing-excusal': { type: 'noul', instructions: 'No framing device?' },
  'score_forecast#pick': { type: 'choice', instructions: 'Which?', criteria: { street: 'on the street', portrait: null } },
}
const requests = () =>
  (existsSync(log) ? readFileSync(log, 'utf8') : '')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Record<string, any>)
const starts = () => requests().filter((r) => 'started' in r).length

const photo = (w = 1024, h = 768) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: 100, g: 120, b: 140 } } })
    .png()
    .toBuffer()
    .then((b) => new Uint8Array(b))

describe('a SenseNova model on this app’s endpoint', () => {
  it('is listed as run by the SenseNova engine, with its source and revision as identity', async () => {
    const models = new AppModels(() => modelsDir, 50)
    const app = systemOneApp(() => models)
    const res = await app.request('/v1/models')
    const body = (await res.json()) as { models: { name: string; description: string; release_date: string; x_model_id: string }[] }
    expect(body.models).toHaveLength(1)
    expect(body.models[0]).toMatchObject({
      name: 'sensenova-decision-4b',
      description: `${SOURCE}@${REVISION.slice(0, 7)}, run by the SenseNova engine in this app`,
      x_model_id: `${SOURCE}@${REVISION}`,
    })
    expect(body.models[0]!.release_date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(starts()).toBe(0)
  })

  it('answers through the engine child process in the System One wire shape', async () => {
    const models = new AppModels(() => modelsDir, 50)
    const app = systemOneApp(() => models)
    const image = await photo()
    const res = await app.request('/v1/systemone', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'sensenova-decision-4b',
        state: '',
        images: [`data:image/png;base64,${Buffer.from(image).toString('base64')}`],
        questions: QUESTIONS,
      }),
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as Record<string, any>
    expect(body.model).toBe('sensenova-decision-4b')
    expect(body.usage).toEqual({ input_tokens: 1234, output_tokens: 0 })
    const score = body.answers['culling_profile:default:7#7|connotation']
    expect(score.type).toBe('score')
    expect(score.probabilities['4']).toBeCloseTo(0.7)
    expect(score.probabilities['0']).toBeCloseTo(0.3 / 4)
    expect(score.score).toBeCloseTo(4 * 0.7 + (0.3 / 4) * (0 + 1 + 2 + 3))
    expect(score.legend).toEqual({ '0': '1', '1': '2', '2': '3', '3': '4', '4': '5' })
    expect(body.answers['score_forecast#framing-excusal']).toMatchObject({ type: 'noul', noul: 0.25, probabilities: { false: 0.75, true: 0.25 } })
    expect(body.answers['score_forecast#pick']).toMatchObject({ type: 'choice', choice: 'street', probabilities: { street: 0.8, portrait: 0.2 } })
    await models.close()
  })

  it('starts the engine with the model and projector, sends a 512 px JPEG with the measured context sentence and no model name, and asks as given', async () => {
    const models = new AppModels(() => modelsDir, 50)
    const image = await photo(1024, 768)
    await models.answer('sensenova-decision-4b', image, QUESTIONS)
    const [started, req] = requests()
    expect(started).toEqual({ started: join(modelsDir, 'sensenova-decision-4b', 'model.gguf') })
    expect(req).not.toHaveProperty('model')
    expect(req!.state).toBe('The attached photograph.')
    expect(req!.questions).toEqual(QUESTIONS)
    expect(req!.images).toHaveLength(1)
    expect(req!.images[0]).toMatch(/^data:image\/jpeg;base64,/)
    const jpeg = Buffer.from(req!.images[0].replace(/^data:image\/jpeg;base64,/, ''), 'base64')
    const meta = await sharp(jpeg).metadata()
    expect(meta.format).toBe('jpeg')
    expect(meta.width).toBe(512)
    expect(meta.height).toBe(384)
    await models.close()
  })

  it('answers two requests in order over the same engine', async () => {
    process.env.LT_FAKE_ENGINE_DELAY_MS = '20'
    const models = new AppModels(() => modelsDir, 50)
    const image = await photo(64, 64)
    const [a, b] = await Promise.all([
      models.answer('sensenova-decision-4b', image, QUESTIONS),
      models.answer('sensenova-decision-4b', image, QUESTIONS),
    ])
    expect(a.answers['score_forecast#framing-excusal']).toEqual(b.answers['score_forecast#framing-excusal'])
    expect(starts()).toBe(1)
    expect(requests().filter((r) => 'questions' in r)).toHaveLength(2)
    await models.close()
  })

  it('an engine error for one photo is 422 and the engine stays; an engine that dies is 503 and the next answer starts another', async () => {
    process.env.LT_FAKE_ENGINE_FAIL_NTH = '2'
    const models = new AppModels(() => modelsDir, 500)
    const image = await photo(64, 64)
    await expect(models.answer('sensenova-decision-4b', image, QUESTIONS)).resolves.toBeTruthy()
    await expect(models.answer('sensenova-decision-4b', image, QUESTIONS)).rejects.toThrow(AppModelAnswerFailed)
    await expect(models.answer('sensenova-decision-4b', image, QUESTIONS)).resolves.toBeTruthy()
    await models.close()
    expect(starts()).toBe(1)

    process.env.LT_FAKE_ENGINE_FAIL_NTH = ''
    process.env.LT_FAKE_ENGINE_DIE_NTH = '2'
    const second = new AppModels(() => modelsDir, 500)
    await expect(second.answer('sensenova-decision-4b', image, QUESTIONS)).resolves.toBeTruthy()
    await expect(second.answer('sensenova-decision-4b', image, QUESTIONS)).rejects.toThrow(AppModelsUnavailable)
    await expect(second.answer('sensenova-decision-4b', image, QUESTIONS)).resolves.toBeTruthy()
    expect(starts()).toBe(3)
    await second.close()
  })

  it('an engine that cannot load the model is 503 and says what the engine printed', async () => {
    process.env.LT_FAKE_ENGINE_BAD_MODEL = 'sensenova-decision-4b'
    const models = new AppModels(() => modelsDir, 50)
    await expect(models.answer('sensenova-decision-4b', await photo(64, 64), QUESTIONS)).rejects.toThrow(/failed to load model: bad GGUF/)
    delete process.env.LT_FAKE_ENGINE_BAD_MODEL
    await expect(models.answer('sensenova-decision-4b', await photo(64, 64), QUESTIONS)).resolves.toBeTruthy()
    await models.close()
  })

  it('releases one model’s engine before its directory is removed, and starts a new one on the next answer', async () => {
    const models = new AppModels(() => modelsDir, 500)
    const image = await photo(64, 64)
    await models.answer('sensenova-decision-4b', image, QUESTIONS)
    expect(starts()).toBe(1)
    await models.releaseModel('sensenova-decision-4b')
    await models.answer('sensenova-decision-4b', image, QUESTIONS)
    expect(starts()).toBe(2)
    await models.close()
  })

  it('closes the engine when idle and starts it again on the next answer', async () => {
    const models = new AppModels(() => modelsDir, 40)
    const image = await photo(64, 64)
    await models.answer('sensenova-decision-4b', image, QUESTIONS)
    expect(starts()).toBe(1)
    await new Promise((r) => setTimeout(r, 120))
    await models.answer('sensenova-decision-4b', image, QUESTIONS)
    expect(starts()).toBe(2)
    await models.close()
    expect(existsSync(log)).toBe(true)
  })
})
