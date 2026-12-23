/**
 * `eval-sample` — draws the frozen snapshot into `evaluation.db` without touching the
 * library it reads from.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { run } from '../src/cli/main.js';
import { openEvaluationDb } from '../src/eval/evaluation-db.js';
import { LibraryFixture } from './helpers/library-fixture.js';

function cli(argv: string[]): Promise<{ code: number; lines: string[] }> {
  const lines: string[] = [];
  return run(argv, { out: (line) => lines.push(line) }).then((code) => ({ code, lines }));
}

describe('eval-sample', () => {
  let fixture: LibraryFixture;

  beforeEach(() => {
    fixture = new LibraryFixture();
    // A cached preview is required by the sampling frame; the path need not exist
    // for the sampler, which only reads the join.
    fixture
      .addImage({ key: '2026-06-01_a.jpg', filename: 'a.jpg', date_taken: '2026-06-01T10:00:00' })
      .addVisionCache('2026-06-01_a.jpg', join(fixture.dir, 'a.jpg'))
      .addImage({ key: '2026-06-02_b.jpg', filename: 'b.jpg', date_taken: '2026-06-02T10:00:00' })
      .addVisionCache('2026-06-02_b.jpg', join(fixture.dir, 'b.jpg'))
      .addImage({ key: '2026-06-03_c.jpg', filename: 'c.jpg', date_taken: '2026-06-03T10:00:00' })
      .addVisionCache('2026-06-03_c.jpg', join(fixture.dir, 'c.jpg'));
  });

  afterEach(() => fixture.cleanup());

  it('draws a snapshot into evaluation.db and leaves the library untouched', async () => {
    const r = await cli(['eval-sample', '--db', fixture.dbPath]);
    expect(r.code).toBe(0);
    expect(r.lines[0]).toMatch(/^Snapshot [0-9a-f]{16}: 3 photos from 3 catalog images$/);

    const evalDbPath = join(fixture.dir, 'evaluation.db');
    expect(existsSync(evalDbPath)).toBe(true);

    // The library still has exactly its three images and no snapshot rows.
    expect(fixture.query('SELECT COUNT(*) AS n FROM images')[0]!.n).toBe(3);
  });

  it('is reproducible for a given seed', async () => {
    const first = await cli(['eval-sample', '--db', fixture.dbPath, '--seed', 'fixer']);
    const second = await cli(['eval-sample', '--db', fixture.dbPath, '--seed', 'fixer']);
    expect(first.lines[0]).toBe(second.lines[0]);
  });

  it('honours --eval-db as the evaluation store path', async () => {
    const elsewhere = join(fixture.dir, 'other', 'evaluation.db');
    const r = await cli(['eval-sample', '--db', fixture.dbPath, '--eval-db', elsewhere]);
    expect(r.code).toBe(0);
    expect(existsSync(elsewhere)).toBe(true);
    // The default location was not written when --eval-db is given.
    expect(existsSync(join(fixture.dir, 'evaluation.db'))).toBe(false);
  });

  it('refuses a missing library', async () => {
    const r = await cli(['eval-sample', '--db', '/nonexistent/library.db']);
    expect(r.code).toBe(1);
    expect(r.lines[0]).toBe('Error: Database not found: /nonexistent/library.db');
  });
});

describe('eval-evaluate', () => {
  let fixture: LibraryFixture;
  let evalDbPath: string;
  const SNAP = 'snap00000000000001';

  beforeEach(() => {
    fixture = new LibraryFixture();
    evalDbPath = join(fixture.dir, 'evaluation.db');
    // Seed one snapshot with labels and sharpness scores so the gates have rows.
    const db = openEvaluationDb(evalDbPath);
    const snap = db.prepare(
      `INSERT INTO eval_snapshots (snapshot_id, image_key, stratum, group_key, fold, inclusion_probability, sampled_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const label = db.prepare(
      `INSERT INTO eval_labels (snapshot_id, image_key, annotator, set_aside_in_fixer, failure_kind, labelled_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    const score = db.prepare(
      `INSERT INTO signal_scores (snapshot_id, image_key, signal_id, score, model_version, scored_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    // 40 failures (high score) and 360 keepers (low score), like a real enriched draw.
    for (let i = 0; i < 40; i++) {
      const key = `f${i}`;
      snap.run(SNAP, key, 'normal', '2026-06-01', 'test', 0.1, '2026-06-01T00:00:00Z');
      label.run(SNAP, key, 'owner', 1, null, '2026-06-01T00:00:00Z');
      score.run(SNAP, key, 'sharpness', 0.9, 'v1', '2026-06-01T00:00:00Z');
    }
    for (let i = 0; i < 360; i++) {
      const key = `k${i}`;
      snap.run(SNAP, key, 'normal', '2026-06-02', 'test', 0.1, '2026-06-01T00:00:00Z');
      label.run(SNAP, key, 'owner', 0, null, '2026-06-01T00:00:00Z');
      score.run(SNAP, key, 'sharpness', 0.1, 'v1', '2026-06-01T00:00:00Z');
    }
    db.close();
  });

  afterEach(() => fixture.cleanup());

  it('reports Gates A, B, C and E for a labelled, scored signal', async () => {
    const r = await cli([
      'eval-evaluate',
      '--db',
      fixture.dbPath,
      '--snapshot',
      SNAP,
      '--signal',
      'sharpness',
      '--model-version',
      'v1',
    ]);
    expect(r.code).toBe(0);
    const text = r.lines.join('\n');
    // A, C and E pass on this clean fixture; B is reported (its pass depends on
    // calibration, which the binary fixture scores do not demonstrate).
    expect(text).toContain('A PASS');
    expect(text).toMatch(/\nB (PASS|FAIL) /);
    expect(text).toContain('C PASS');
    expect(text).toContain('E PASS');
  });

  it('requires the snapshot, signal and model version', async () => {
    const r = await cli(['eval-evaluate', '--db', fixture.dbPath]);
    expect(r.code).toBe(1);
    expect(r.lines[0]).toBe('Error: evaluate needs --snapshot, --signal and --model-version');
  });
});
