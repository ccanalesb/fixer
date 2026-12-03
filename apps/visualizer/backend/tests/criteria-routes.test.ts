/**
 * Criteria routes: one page reads every criterion, its history and a draft's effect, and saves the same way.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { LibraryFixture } from './helpers/library-fixture.js';

let fx: LibraryFixture;
let dir: string;
const app = createApp();

const json = async <T>(res: Response): Promise<T> => (await res.json()) as T;
const post = (path: string, body: unknown) =>
  app.request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

type Overview = {
  profiles: { slug: string; version: number; content: { name: string; definition: unknown; rule: unknown } }[];
  forecast: { version: number; content: { questions: unknown[]; enabled: boolean; threshold: number; high_from_level: number } };
  perspectives: { slug: string; version: number; content: { display_name: string; description: string; prompt_markdown: string } }[];
  checked: { photos: number; made_under: unknown };
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-criteria-routes-'));
  writeFileSync(join(dir, 'config.yaml'), '');
  process.env.DATABASE_PATH = join(dir, 'visualizer.db');
  process.env.LT_CONFIG_YAML = join(dir, 'config.yaml');
  fx = new LibraryFixture().seedFactoryDefaults().activate();
});

afterEach(() => {
  delete process.env.DATABASE_PATH;
  delete process.env.LT_CONFIG_YAML;
  fx.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

describe('criteria routes', () => {
  it('lists every criterion at its current version', async () => {
    const res = await app.request('/api/criteria');
    expect(res.status).toBe(200);
    const body = await json<Overview>(res);
    expect(body.profiles.length).toBeGreaterThan(0);
    expect(body.perspectives.length).toBeGreaterThan(0);
    expect(body.profiles[0]!.version).toBeGreaterThanOrEqual(1);
    expect(body.checked).toMatchObject({ photos: 0, made_under: null });
  });

  it('saves a rubric as a new version, shown in its history; nothing is saved by asking for the effect', async () => {
    const { perspectives } = await json<Overview>(await app.request('/api/criteria'));
    const p = perspectives[0]!;
    const draft = { kind: 'perspective', subject: p.slug, content: { ...p.content, prompt_markdown: `${p.content.prompt_markdown}\nMore.` } };

    const effect = await post('/api/criteria/effect', { draft });
    expect(effect.status).toBe(200);
    expect(await json(effect)).toMatchObject({ scope: { photos: 0 }, scores_needed: 0 });
    const unchanged = await json<{ versions: unknown[] }>(await app.request(`/api/criteria/history/perspective/${p.slug}`));
    expect(unchanged.versions).toHaveLength(1);

    const saved = await post('/api/criteria/save', { draft });
    expect(saved.status).toBe(200);
    expect(await json(saved)).toEqual({ version: p.version + 1, forecast_version: null });
    const history = await json<{ versions: { version: number; change: string }[] }>(
      await app.request(`/api/criteria/history/perspective/${p.slug}`),
    );
    expect(history.versions.map((v) => v.version)).toEqual([p.version + 1, p.version]);
    expect(history.versions[0]!.change).toBe('Changed the rubric');
  });

  it('refuses a draft it cannot save, and a criterion that does not exist', async () => {
    const { forecast } = await json<Overview>(await app.request('/api/criteria'));
    const res = await post('/api/criteria/save', { draft: { kind: 'forecast', content: { ...forecast.content, threshold: 3 } } });
    expect(res.status).toBe(400);
    expect((await app.request('/api/criteria/history/perspective/nope')).status).toBe(404);
  });

  it('has no photos already checked to decide again', async () => {
    const res = await post('/api/review-and-start/draft/criteria', { run_id: null, redecide_only: true });
    expect(res.status).toBe(404);
  });
});
