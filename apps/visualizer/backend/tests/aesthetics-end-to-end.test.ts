/**
 * Aesthetics end to end: schema v27 creates `image_aesthetics`, and `aestheticsReadout` reports the
 * per-photo AVA score. No model call — the readout is seeded directly.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/connection.js';
import { initLibraryDb } from '../src/db/library/bootstrap.js';
import { aestheticsReadout, upsertAestheticsRows } from '../src/db/library/aesthetics.js';
import { libraryWrite } from '../src/db/library/write.js';

let dir: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-aesthetics-'));
  db = initLibraryDb(join(dir, 'library.db'));
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('aesthetics end to end', () => {
  it('creates the image_aesthetics table at schema v27', () => {
    const row = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'image_aesthetics'")
      .get();
    expect(row).toBeDefined();
  });

  it('reports a present readout with the score after an upsert', () => {
    libraryWrite(db, () =>
      upsertAestheticsRows(db, [
        { image_key: 'a', score: 7.3, detector_version: 'aesthetics-v2-linear-v1' },
      ]),
    );
    expect(aestheticsReadout(db, 'a')).toEqual({ state: 'present', score: 7.3 });
  });

  it('reports not_computed for a photo with no row (never filters)', () => {
    expect(aestheticsReadout(db, 'missing')).toEqual({ state: 'not_computed', score: null });
  });
});
