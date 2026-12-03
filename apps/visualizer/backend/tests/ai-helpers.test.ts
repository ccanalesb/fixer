/**
 * AI helpers: Test again sends one of the photographer's photos to the describe model
 * and shows the answer or names the layer that failed; a model being chosen is saved
 * only when it answers; photos go to an online provider only with consent, which is
 * visible and withdrawable. The provider is a stubbed `fetch`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { LibraryFixture } from './helpers/library-fixture.js';
import { createApp } from '../src/app.js';
import { providerWhere } from '../src/providers/where.js';

let fx: LibraryFixture;
let dir: string;
const app = createApp();

const OPENROUTER = 'https://openrouter.ai/api/v1';
const LOCAL = 'http://localhost:11434/v1';

let reply: () => Response | Promise<Response>;
let sent: { url: string; body: string }[] = [];

const answer = (summary: string) => () =>
  new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ summary }) } }] }), { status: 200 });

function writeProviders(): void {
  writeFileSync(
    join(dir, 'providers.json'),
    JSON.stringify({
      retry_defaults: { max_retries: 2, backoff_seconds: [0] },
      fallback_order: ['openrouter', 'local'],
      defaults: { description: { provider: 'openrouter', model: 'kimi-vl' } },
      providers: {
        openrouter: {
          name: 'OpenRouter',
          base_url: OPENROUTER,
          api_key: 'sk-test',
          tool_calling: false,
          auto_discover: false,
          models: [{ id: 'kimi-vl', name: 'Kimi VL', vision: true }],
        },
        local: {
          name: 'Ollama',
          base_url: LOCAL,
          api_key: '',
          tool_calling: false,
          auto_discover: false,
          models: [{ id: 'qwen-vl', name: 'Qwen VL', vision: true }],
        },
      },
    }),
  );
}

const json = async <T>(res: Response): Promise<T> => (await res.json()) as T;
const send = (method: string, path: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

interface TestBody {
  ok: boolean;
  answer: string | null;
  image_key: string | null;
  layer: string | null;
  message: string | null;
  saved: boolean;
  provider_name: string | null;
  model: string | null;
}
interface StatusBody {
  describe: {
    provider_id: string | null;
    model: string | null;
    where: string | null;
    needs_consent: boolean;
    last_test: { ok: boolean; answer: string | null; layer: string | null } | null;
  };
  online_providers: { id: string; name: string; photo_consent_at: string | null; describes: boolean }[];
}

const testAgain = async (body: Record<string, unknown> = {}) =>
  json<TestBody>(await send('POST', '/api/ai-helpers/describe/test', body));
const status = async () => json<StatusBody>(await app.request('/api/ai-helpers/'));
const agree = (given: boolean, id = 'openrouter') => send('PUT', `/api/providers/${id}/consent`, { given });

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'lt-ai-helpers-'));
  fx = new LibraryFixture().activate();
  process.env.DATABASE_PATH = join(dir, 'visualizer.db');
  process.env.LT_PROVIDERS_JSON = join(dir, 'providers.json');
  writeProviders();
  const photo = join(dir, 'photo.jpg');
  await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 10, g: 20, b: 30 } } })
    .jpeg()
    .toFile(photo);
  fx.addImage({ key: 'street-1', filepath: photo, date_taken: '2024-05-01' });
  sent = [];
  reply = answer('A cyclist crossing a wet street at dusk');
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.endsWith('/chat/completions')) return new Response('{"data":[]}', { status: 200 });
    sent.push({ url, body: String(init?.body ?? '') });
    return reply();
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.DATABASE_PATH;
  delete process.env.LT_PROVIDERS_JSON;
  fx.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

describe('Test again on an online describe model', () => {
  it('asks for consent first, and sends nothing until it is given', async () => {
    const before = await status();
    expect(before.describe).toMatchObject({ provider_id: 'openrouter', where: 'online', needs_consent: true });

    const result = await testAgain();

    expect(result).toMatchObject({ ok: false, layer: 'consent', message: "You haven't agreed to send photos to OpenRouter." });
    expect(sent).toEqual([]);
  });

  it('sends one of the photographer’s photos and shows the answer', async () => {
    await agree(true);

    const result = await testAgain();

    expect(result).toMatchObject({
      ok: true,
      answer: 'A cyclist crossing a wet street at dusk',
      image_key: 'street-1',
      provider_name: 'OpenRouter',
      model: 'kimi-vl',
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe(`${OPENROUTER}/chat/completions`);
    expect(sent[0]!.body).toContain('data:image/jpeg;base64,');
    expect((await status()).describe.last_test).toMatchObject({ ok: true, answer: 'A cyclist crossing a wet street at dusk' });
  });

  it.each([
    ['address', () => Promise.reject(new TypeError('fetch failed: getaddrinfo ENOTFOUND')), "Fixer can't reach OpenRouter at its address."],
    ['key', () => new Response('{"error":"bad key"}', { status: 401 }), 'OpenRouter refused the key.'],
    ['billing', () => new Response('{"error":"insufficient credits"}', { status: 402 }), 'OpenRouter asks for payment: the account has no credits left, or billing is not set up.'],
    ['model', () => new Response('{"error":"no such model"}', { status: 404 }), "OpenRouter doesn't offer kimi-vl, or it can't read photos."],
  ] as const)('names what failed: %s', async (layer, failure, message) => {
    await agree(true);
    reply = failure;

    const result = await testAgain();

    expect(result).toMatchObject({ ok: false, layer, message });
    expect(sent).toHaveLength(1);
    expect((await status()).describe.last_test).toMatchObject({ ok: false, layer });
  });

  it('says so when there is no photo Fixer can read', async () => {
    await agree(true);
    fx.exec('DELETE FROM images');
    expect(await testAgain()).toMatchObject({ ok: false, layer: 'photo' });
    expect(sent).toEqual([]);
  });
});

describe('the describe model when none was chosen', () => {
  it('is the first model the provider has that reads photos', async () => {
    writeFileSync(
      join(dir, 'providers.json'),
      JSON.stringify({
        fallback_order: ['local'],
        providers: {
          local: {
            name: 'Ollama',
            base_url: LOCAL,
            api_key: '',
            tool_calling: false,
            auto_discover: false,
            models: [
              { id: 'embed-text', name: 'embed-text', vision: false },
              { id: 'clef-flash:latest', name: 'clef-flash:latest', vision: true },
            ],
          },
        },
      }),
    );

    expect((await status()).describe).toMatchObject({ provider_id: 'local', model: 'clef-flash:latest' });
  });
});

describe('choosing another model', () => {
  it('saves it only when it answers', async () => {
    reply = () => Promise.reject(new TypeError('fetch failed: connect ECONNREFUSED'));
    const failed = await testAgain({ provider_id: 'local', model: 'qwen-vl', save: true });
    expect(failed).toMatchObject({ ok: false, layer: 'address', saved: false });
    expect(failed.message).toBe("Ollama isn't answering on this Mac; it may have been closed.");
    expect((await status()).describe).toMatchObject({ provider_id: 'openrouter', model: 'kimi-vl', last_test: null });

    reply = answer('A cyclist');
    const saved = await testAgain({ provider_id: 'local', model: 'qwen-vl', save: true });
    expect(saved).toMatchObject({ ok: true, saved: true });
    expect((await status()).describe).toMatchObject({
      provider_id: 'local',
      model: 'qwen-vl',
      where: 'this_mac',
      needs_consent: false,
      last_test: { ok: true },
    });
  });
});

describe('consent per online provider', () => {
  it('is shown, given and withdrawn, and kept in providers.json', async () => {
    expect((await status()).online_providers).toEqual([
      { id: 'openrouter', name: 'OpenRouter', photo_consent_at: null, describes: true },
    ]);

    expect((await agree(true)).status).toBe(200);
    const given = (await status()).online_providers[0]!;
    expect(given.photo_consent_at).toBeTruthy();
    const onDisk = JSON.parse(readFileSync(join(dir, 'providers.json'), 'utf8')) as {
      providers: Record<string, { photo_consent_at?: string }>;
    };
    expect(onDisk.providers.openrouter!.photo_consent_at).toBe(given.photo_consent_at);

    await agree(false);
    expect((await status()).online_providers[0]!.photo_consent_at).toBeNull();
    expect((await status()).describe.needs_consent).toBe(true);
  });

  it('is dropped when the provider moves to another host', async () => {
    await agree(true);
    await send('PUT', '/api/providers/openrouter', { base_url: 'https://api.other.example/v1' });
    expect((await status()).online_providers[0]!.photo_consent_at).toBeNull();
  });

  it('404s an unknown provider', async () => {
    expect((await agree(true, 'ghost')).status).toBe(404);
  });
});

describe('where a provider is', () => {
  it.each([
    ['http://localhost:11434/v1', 'this_mac'],
    ['http://127.0.0.1:1234/v1', 'this_mac'],
    ['http://192.168.50.89:11434/v1', 'your_network'],
    ['http://nas.local:8080/v1', 'your_network'],
    ['https://openrouter.ai/api/v1', 'online'],
  ])('%s is %s', (url, where) => {
    expect(providerWhere(url)).toBe(where);
  });
});
