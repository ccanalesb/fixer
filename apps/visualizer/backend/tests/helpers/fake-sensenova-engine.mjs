#!/usr/bin/env node
/**
 * Stand-in for `sensenova-decision-infer MODEL.gguf MMPROJ.gguf --worker` in runtime tests: speaks the
 * worker protocol (one JSON line in, one out) and answers with fixed probabilities derived from each
 * question.
 *
 * Env: LT_FAKE_ENGINE_LOG — append `{"started":model}` plus every request line; LT_FAKE_ENGINE_FAIL_NTH —
 * answer the nth request with an error; LT_FAKE_ENGINE_DIE_NTH — exit on the nth request;
 * LT_FAKE_ENGINE_BAD_MODEL — exit at start when the model path contains it; LT_FAKE_ENGINE_DELAY_MS —
 * wait before answering each request.
 */
import { appendFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const args = process.argv.slice(2)
const worker = args[args.length - 1] === '--worker'
const model = args[0]
if (!worker || !model || !args[1]) {
  console.error('usage: fake-sensenova-engine MODEL.gguf MMPROJ.gguf --worker')
  process.exit(2)
}
const log = process.env.LT_FAKE_ENGINE_LOG
const note = (obj) => {
  if (log) appendFileSync(log, `${JSON.stringify(obj)}\n`)
}
const badModel = process.env.LT_FAKE_ENGINE_BAD_MODEL
if (badModel && model.includes(badModel)) {
  console.error('failed to load model: bad GGUF')
  process.exit(1)
}
note({ started: model })

function answer(q) {
  if (q.type === 'noul') return { type: 'noul', noul: 0.25 }
  if (q.type === 'score') {
    const k = q.criteria.length
    const probabilities = {}
    for (let i = 0; i < k; i++) probabilities[String(i)] = i === k - 1 ? 0.7 : 0.3 / (k - 1)
    const legend = Object.fromEntries(q.criteria.map((c, i) => [String(i), c]))
    return { type: 'score', score: 0, legend, probabilities, confidence: 0.5 }
  }
  const keys = Array.isArray(q.criteria) ? q.criteria : Object.keys(q.criteria)
  const probabilities = Object.fromEntries(keys.map((k, i) => [k, i === 0 ? 0.8 : 0.2 / (keys.length - 1)]))
  return { type: 'choice', choice: keys[0], probabilities, confidence: 0.5 }
}

let count = 0
console.log(JSON.stringify({ ready: true }))
createInterface({ input: process.stdin }).on('line', (line) => {
  count += 1
  const req = JSON.parse(line)
  note(req)
  const nth = String(count)
  if (process.env.LT_FAKE_ENGINE_DIE_NTH === nth) process.exit(1)
  const reply = () => {
    if (process.env.LT_FAKE_ENGINE_FAIL_NTH === nth) {
      console.log(JSON.stringify({ error: 'request requires too many tokens', status: 400 }))
      return
    }
    const answers = Object.fromEntries(Object.entries(req.questions ?? {}).map(([id, q]) => [id, answer(q)]))
    console.log(JSON.stringify({ model: 'SenseNova-Decision', answers, usage: { input_tokens: 1234, output_tokens: 0 } }))
  }
  const delay = Number(process.env.LT_FAKE_ENGINE_DELAY_MS ?? 0)
  if (delay > 0) setTimeout(reply, delay)
  else reply()
})
