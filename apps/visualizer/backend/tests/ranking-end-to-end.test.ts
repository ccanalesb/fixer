/**
 * Ranking end to end: keepers ordered deterministically on `p8` with no feedback, and enriched by a
 * learned model once enough `cull_user_actions` exist. No model call — readouts and actions are seeded.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/connection.js';
import { initLibraryDb } from '../src/db/library/bootstrap.js';
import { rankKeepers } from '../src/db/library/ranking.js';
import { recordCullUserAction } from '../src/db/library/cull-user-actions.js';

let dir: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-ranking-'));
  db = initLibraryDb(join(dir, 'library.db'));
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

function addKeeper(key: string, p8: number | null, lapVar: number | null = null): void {
  db.prepare(
    `INSERT INTO cull_verdicts (image_key, verdict, score_forecast_p8, pipeline_setting_version, decided_at)
     VALUES (?, 'passed', ?, 1, '2026-01-01T00:00:00Z')`,
  ).run(key, p8);
  if (lapVar !== null) {
    db.prepare(
      `INSERT INTO image_frame_substance (image_key, verdict, lap_var, detector_version, judged_at, run_id)
       VALUES (?, 'ok', ?, 'test', '2026-01-01T00:00:00Z', 1)`,
    ).run(key, lapVar);
  }
}

describe('ranking end to end', () => {
  it('orders keepers by descending p8 with no feedback (deterministic)', () => {
    addKeeper('b', 0.4);
    addKeeper('a', 0.9);
    addKeeper('c', 0.4);
    const ranking = rankKeepers(db);
    expect(ranking.ranker).toBeNull();
    expect(ranking.keys).toEqual(['a', 'b', 'c']);
  });

  it('falls back to p8 order when the label floor is not met', () => {
    addKeeper('a', 0.9);
    addKeeper('b', 0.4);
    // Two labels — far below the floor — must not change the deterministic order.
    recordCullUserAction(db, 'a', 'sent_by_hand');
    recordCullUserAction(db, 'b', 'should_have_been_filtered');
    const ranking = rankKeepers(db);
    expect(ranking.ranker).toBeNull();
    expect(ranking.keys).toEqual(['a', 'b']);
  });

  it('still orders (never filters) and reports a deterministic result without any keepers', () => {
    const ranking = rankKeepers(db);
    expect(ranking.ranker).toBeNull();
    expect(ranking.keys).toEqual([]);
  });

  it('fits a ranker once the label floor is met and still returns every keeper', () => {
    // Enough labelled examples to fit, forced via a small floor: kept photos have a high `lap_var`,
    // set-aside ones a low one, so the learned score and `p8` can disagree.
    for (let i = 0; i < 4; i += 1) {
      addKeeper(`kept_${i}`, 0.5, 100);
      recordCullUserAction(db, `kept_${i}`, 'sent_by_hand');
      addKeeper(`rej_${i}`, 0.5, 1);
      recordCullUserAction(db, `rej_${i}`, 'should_have_been_filtered');
    }
    const ranking = rankKeepers(db, { floor: 4 });
    expect(ranking.ranker).not.toBeNull();
    expect(ranking.labelCount).toBe(8);
    // Ordering only — every keeper is still present, nothing filtered or written.
    expect(ranking.keys.sort()).toEqual(['kept_0', 'kept_1', 'kept_2', 'kept_3', 'rej_0', 'rej_1', 'rej_2', 'rej_3']);
  });
});
