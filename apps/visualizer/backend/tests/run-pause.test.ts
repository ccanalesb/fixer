/**
 * A run survives an AI failure: it pauses naming the layer and keeps what it did, it
 * goes on with another model for this run, and it waits for an online limit to reset
 * and then continues on its own. The provider is a stubbed `fetch`, so an online
 * address can be used; library.db, visualizer.db, the processor and the routes are real.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { LibraryFixture } from './helpers/library-fixture.js';
import { prepareKimiJobCull, resetKimiJobModels, writeKimiJobConfig } from './helpers/kimi-job-models.js';
import { createJob, getJob, initJobsDb } from '../src/db/jobs/jobs.js';
import type { Db } from '../src/db/connection.js';
import { JobRunner } from '../src/jobs/runner.js';
import { releaseWaitingJobs, tick } from '../src/jobs/processor.js';
import { createApp } from '../src/app.js';

let fx: LibraryFixture;
let dir: string;
let jobsDbPath: string;
const app = createApp();

/** What the provider at each address does with a chat call; the request count is kept per address. */
type Reply = (n: number) => Response | Promise<Response>;
const replies = new Map<string, Reply>();
const calls = new Map<string, number>();

const describedAs = (summary: string) => () =>
  new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ summary }) } }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

function stubFetch(): void {
  vi.stubGlobal('fetch', async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    const base = url.replace(/\/chat\/completions$/, '');
    const reply = replies.get(base);
    if (!url.endsWith('/chat/completions') || !reply) {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
    const n = (calls.get(base) ?? 0) + 1;
    calls.set(base, n);
    return reply(n);
  });
}

const OPENROUTER = 'https://openrouter.ai/api/v1';
const OLLAMA = 'http://localhost:11434/v1';
const BACKUP = 'http://127.0.0.1:9999/v1';

function writeProviders(
  providers: Record<string, { name: string; base_url: string; model: string }>,
  primary: string,
  fallbackOrder: string[] = [primary],
): void {
  writeFileSync(
    join(dir, 'providers.json'),
    JSON.stringify({
      retry_defaults: { max_retries: 0, backoff_seconds: [0] },
      fallback_order: fallbackOrder,
      defaults: { description: { provider: primary, model: providers[primary]!.model } },
      providers: Object.fromEntries(
        Object.entries(providers).map(([id, p]) => [
          id,
          {
            name: p.name,
            base_url: p.base_url,
            api_key: 'test-key',
            tool_calling: false,
            auto_discover: false,
            models: [{ id: p.model, name: p.model, vision: true }],
          },
        ]),
      ),
    }),
  );
}

async function seedPhotos(...keys: string[]): Promise<void> {
  const path = join(dir, 'photo.jpg');
  await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 10, g: 20, b: 30 } } })
    .jpeg()
    .toFile(path);
  for (const key of keys) fx.addImage({ key, filepath: path });
}

const describedKeys = (): string[] =>
  fx.query<{ image_key: string }>('SELECT image_key FROM image_descriptions ORDER BY image_key').map((r) => r.image_key);

async function withJobsDb<T>(fn: (db: Db) => Promise<T> | T): Promise<T> {
  const db = initJobsDb(jobsDbPath);
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}

const runOnce = () => withJobsDb((db) => tick(db, new JobRunner(db)));

async function startRun(metadata: Record<string, unknown> = {}): Promise<string> {
  const id = await withJobsDb((db) => createJob(db, 'batch_describe', { max_workers: 1, ...metadata }));
  await runOnce();
  return id;
}

interface RunBody {
  status: string;
  pause: { layer: string; message: string; provider_name: string | null; resets_at: string | null } | null;
  wait: { reason: string; until: string | null; provider_name: string | null } | null;
}
const getRun = async (id: string) => (await (await app.request(`/api/runs/${id}`)).json()) as RunBody;
const post = (path: string, body?: unknown) =>
  app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-run-pause-'));
  jobsDbPath = join(dir, 'visualizer.db');
  fx = new LibraryFixture().addForecastQuestions().activate();
  resetKimiJobModels();
  replies.clear();
  calls.clear();
  stubFetch();
  process.env.DATABASE_PATH = jobsDbPath;
  process.env.LT_PROVIDERS_JSON = join(dir, 'providers.json');
  process.env.LT_CONFIG_YAML = join(dir, 'config.yaml');
  const modelsDir = prepareKimiJobCull(fx.dbPath, dir);
  writeKimiJobConfig(dir, modelsDir);
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.DATABASE_PATH;
  delete process.env.LT_PROVIDERS_JSON;
  delete process.env.LT_CONFIG_YAML;
  fx.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

describe('a run whose AI stops answering', () => {
  beforeEach(() => {
    writeProviders({ ollama: { name: 'Ollama', base_url: OLLAMA, model: 'qwen-vl' } }, 'ollama');
  });

  it('pauses naming the layer, and keeps the photos done and those still to do', async () => {
    await seedPhotos('a', 'b', 'c');
    replies.set(OLLAMA, (n) => {
      if (n === 1) return describedAs('A street at night')();
      throw new TypeError('fetch failed: connect ECONNREFUSED 127.0.0.1:11434');
    });

    const runId = await startRun();

    const job = await withJobsDb((db) => getJob(db, runId)!);
    expect(job.status).toBe('paused');
    expect(job.error).toBeNull();
    expect(describedKeys()).toHaveLength(1);
    const run = await getRun(runId);
    expect(run.status).toBe('paused');
    expect(run.pause).toMatchObject({
      layer: 'address',
      provider_name: 'Ollama',
      message: "Ollama isn't answering on this Mac; it may have been closed.",
    });
  });

  it('continues with another model for this run, and leaves the defaults as they were', async () => {
    await seedPhotos('a', 'b', 'c');
    replies.set(OLLAMA, (n) => {
      if (n === 1) return describedAs('A street at night')();
      throw new TypeError('fetch failed');
    });
    const runId = await startRun();
    expect((await getRun(runId)).status).toBe('paused');

    writeProviders(
      {
        ollama: { name: 'Ollama', base_url: OLLAMA, model: 'qwen-vl' },
        backup: { name: 'Backup', base_url: BACKUP, model: 'vision-2' },
      },
      'ollama',
    );
    replies.set(BACKUP, describedAs('A dog on a bench'));
    const res = await post(`/api/runs/${runId}/switch-model`, { provider_id: 'backup', model: 'vision-2' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as RunBody).status).toBe('queued');

    await runOnce();

    const job = await withJobsDb((db) => getJob(db, runId)!);
    expect(job.status).toBe('completed');
    expect(describedKeys()).toEqual(['a', 'b', 'c']);
    expect(calls.get(BACKUP)).toBe(2);
    const models = fx
      .query<{ image_key: string; model_used: string }>('SELECT image_key, model_used FROM image_descriptions ORDER BY image_key')
      .map((r) => r.model_used)
      .sort();
    expect(models).toEqual(['backup:vision-2', 'backup:vision-2', 'ollama:qwen-vl']);
    const providers = await (await app.request('/api/providers/defaults')).json();
    expect(providers).toMatchObject({ description: { provider: 'ollama', model: 'qwen-vl' } });
  });

  it('Retry goes on with the same model once it answers again', async () => {
    await seedPhotos('a', 'b');
    let down = true;
    replies.set(OLLAMA, () => {
      if (down) throw new TypeError('fetch failed');
      return describedAs('A street at night')();
    });
    const runId = await startRun();
    expect((await getRun(runId)).status).toBe('paused');

    down = false;
    expect((await app.request(`/api/jobs/${runId}/retry`, { method: 'POST' })).status).toBe(200);
    await runOnce();

    expect((await getRun(runId)).status).toBe('finished');
    expect(describedKeys()).toEqual(['a', 'b']);
  });

  it('pauses a scoring run the same way', async () => {
    fx.addPerspectives({ slug: 'street', prompt_markdown: '# street\nRUBRIC' });
    await seedPhotos('a', 'b');
    replies.set(OLLAMA, () => {
      throw new TypeError('fetch failed');
    });
    const runId = await withJobsDb((db) => createJob(db, 'batch_score', { max_workers: 1 }));
    await runOnce();
    const run = await getRun(runId);
    expect(run.status).toBe('paused');
    expect(run.pause).toMatchObject({ layer: 'address' });
    expect(calls.get(OLLAMA)).toBe(1);
  });

  it('pauses on a refused key, naming it', async () => {
    await seedPhotos('a');
    replies.set(OLLAMA, () => new Response('{"error":"invalid api key"}', { status: 401 }));
    const runId = await startRun();
    expect((await getRun(runId)).pause).toMatchObject({ layer: 'key', message: 'Ollama refused the key.' });
  });
});

describe('a run whose fallback model cannot do the task', () => {
  const cannotChat = () =>
    new Response(JSON.stringify({ error: '"clef-flash:latest" does not support chat' }), { status: 400 });

  beforeEach(() => {
    writeProviders(
      {
        ollama: { name: 'Ollama', base_url: OLLAMA, model: 'clef-flash:latest' },
        stub: { name: 'Stub vision', base_url: BACKUP, model: 'stub-vision' },
      },
      'stub',
      ['ollama', 'stub'],
    );
  });

  it('pauses on the failure of the model it uses, and keeps the photos still to do', async () => {
    await seedPhotos('a', 'b', 'c');
    replies.set(BACKUP, (n) => {
      if (n === 1) return describedAs('A street at night')();
      throw new TypeError('fetch failed: connect ECONNREFUSED 127.0.0.1:9999');
    });
    replies.set(OLLAMA, cannotChat);

    const runId = await startRun();

    const run = await getRun(runId);
    expect(run.status).toBe('paused');
    expect(run.pause).toMatchObject({ layer: 'address', provider_name: 'Stub vision' });
    expect(describedKeys()).toHaveLength(1);
  });

  it('does not offer the model that cannot chat again', async () => {
    await seedPhotos('a', 'b');
    replies.set(BACKUP, () => {
      throw new TypeError('fetch failed');
    });
    replies.set(OLLAMA, cannotChat);
    const runId = await startRun();
    expect((await getRun(runId)).status).toBe('paused');

    expect((await app.request(`/api/jobs/${runId}/retry`, { method: 'POST' })).status).toBe(200);
    await runOnce();

    expect((await getRun(runId)).status).toBe('paused');
    expect(calls.get(OLLAMA)).toBe(1);
  });
});

describe('a run whose AI answers with what Fixer cannot use', () => {
  const scored = (slug: string) => () =>
    new Response(
      JSON.stringify({ choices: [{ message: { content: JSON.stringify({ perspective_slug: slug, score: 6, rationale: 'ok' }) } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );

  beforeEach(() => {
    writeProviders({ ollama: { name: 'Ollama', base_url: OLLAMA, model: 'qwen-vl' } }, 'ollama');
    fx.addPerspectives({ slug: 'street', prompt_markdown: '# street\nRUBRIC' });
  });

  it('pauses naming the answer, never finished with photos still to do', async () => {
    const keys = Array.from({ length: 14 }, (_, i) => `p${String(i).padStart(2, '0')}`);
    await seedPhotos(...keys);
    replies.set(OLLAMA, (n) => (n === 1 ? scored('street')() : describedAs('A street at night')()));

    const runId = await withJobsDb((db) => createJob(db, 'batch_score', { max_workers: 1 }));
    await runOnce();

    const job = await withJobsDb((db) => getJob(db, runId)!);
    expect(job.status).toBe('paused');
    const run = await getRun(runId);
    expect(run.pause).toMatchObject({
      layer: 'answer',
      provider_name: 'Ollama',
      message: "Ollama answered, but Fixer can't use its answers.",
    });
  });

  it('pauses the same way when no answer was ever usable', async () => {
    const keys = Array.from({ length: 12 }, (_, i) => `p${String(i).padStart(2, '0')}`);
    await seedPhotos(...keys);
    replies.set(OLLAMA, describedAs('A street at night'));

    const runId = await withJobsDb((db) => createJob(db, 'batch_score', { max_workers: 1 }));
    await runOnce();

    expect((await getRun(runId)).pause).toMatchObject({ layer: 'answer' });
  });
});

describe('an online service that hits its limit', () => {
  beforeEach(async () => {
    writeProviders({ openrouter: { name: 'OpenRouter', base_url: OPENROUTER, model: 'kimi-vl' } }, 'openrouter');
    const res = await app.request('/api/providers/openrouter/consent', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ given: true }),
    });
    expect(res.status).toBe(200);
  });

  it('waits for the limit to reset, then continues on its own', async () => {
    await seedPhotos('a', 'b', 'c');
    let limited = true;
    replies.set(OPENROUTER, (n) => {
      if (n === 1 || !limited) return describedAs('A street at night')();
      return new Response('{"error":"rate limited"}', { status: 429, headers: { 'retry-after': '240' } });
    });

    const before = Date.now();
    const runId = await startRun();

    const run = await getRun(runId);
    expect(run.status).toBe('waiting');
    expect(run.wait).toMatchObject({ reason: 'limit', provider_name: 'OpenRouter' });
    const until = Date.parse(run.wait!.until!);
    expect(until - before).toBeGreaterThanOrEqual(239_000);
    expect(until - before).toBeLessThan(250_000);
    expect(describedKeys()).toHaveLength(1);

    // Before the reset nothing moves; the processor's next pass after it continues the run.
    expect(await withJobsDb((db) => releaseWaitingJobs(db, { nowMs: until - 1000 }))).toEqual([]);
    limited = false;
    expect(await withJobsDb((db) => releaseWaitingJobs(db, { nowMs: until + 1 }))).toEqual([runId]);
    await runOnce();

    expect((await getRun(runId)).status).toBe('finished');
    expect(describedKeys()).toEqual(['a', 'b', 'c']);
  });

  it('pauses on a limit that resets later than an hour, and can wait for it on request', async () => {
    await seedPhotos('a');
    replies.set(OPENROUTER, () => new Response('{"error":"daily quota"}', { status: 429, headers: { 'retry-after': '20000' } }));

    const runId = await startRun();
    const paused = await getRun(runId);
    expect(paused.status).toBe('paused');
    expect(paused.pause).toMatchObject({ layer: 'limit', message: 'OpenRouter has reached its limit for your key.' });

    const res = await post(`/api/runs/${runId}/wait-for-limit`);
    expect(res.status).toBe(200);
    const waiting = (await res.json()) as RunBody;
    expect(waiting.status).toBe('waiting');
    expect(waiting.wait!.until).toBe(paused.pause!.resets_at);
  });

  it('pauses rather than send photos to an online service the photographer has not agreed to', async () => {
    await app.request('/api/providers/openrouter/consent', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ given: false }),
    });
    await seedPhotos('a');
    replies.set(OPENROUTER, describedAs('A street at night'));

    const runId = await startRun();

    expect((await getRun(runId)).pause).toMatchObject({ layer: 'consent' });
    expect(calls.get(OPENROUTER)).toBeUndefined();
    expect(
      (await post(`/api/runs/${runId}/switch-model`, { provider_id: 'openrouter', model: 'kimi-vl' })).status,
    ).toBe(409);
  });
});

describe('a run that is paused or waiting', () => {
  it('can be stopped, keeping what it did', async () => {
    writeProviders({ ollama: { name: 'Ollama', base_url: OLLAMA, model: 'qwen-vl' } }, 'ollama');
    await seedPhotos('a');
    replies.set(OLLAMA, () => {
      throw new TypeError('fetch failed');
    });
    const runId = await startRun();
    expect((await app.request(`/api/jobs/${runId}`, { method: 'DELETE' })).status).toBe(200);
    expect((await getRun(runId)).status).toBe('stopped');
  });

  it('is listed with the runs now, not the past ones', async () => {
    writeProviders({ ollama: { name: 'Ollama', base_url: OLLAMA, model: 'qwen-vl' } }, 'ollama');
    await seedPhotos('a');
    replies.set(OLLAMA, () => {
      throw new TypeError('fetch failed');
    });
    const runId = await startRun();
    const active = (await (await app.request('/api/runs/?state=active')).json()) as { data: { id: string }[] };
    expect(active.data.map((r) => r.id)).toContain(runId);
  });
});
