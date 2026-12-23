/**
 * Emotion end to end: schema v26 creates `image_emotion`, and `emotionReadout` reports the dominant
 * expression and its probabilities. No model call — the readout is seeded directly.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/connection.js';
import { initLibraryDb } from '../src/db/library/bootstrap.js';
import { emotionReadout, upsertEmotionRows } from '../src/db/library/emotion.js';
import { libraryWrite } from '../src/db/library/write.js';

let dir: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-emotion-'));
  db = initLibraryDb(join(dir, 'library.db'));
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('emotion end to end', () => {
  it('creates the image_emotion table at schema v26', () => {
    const row = db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'image_emotion'")
      .get();
    expect(row).toBeDefined();
  });

  it('reports a present readout with the dominant expression after an upsert', () => {
    libraryWrite(db, () =>
      upsertEmotionRows(db, [
        {
          image_key: 'a',
          dominant: 'happiness',
          dominant_prob: 0.9,
          anger: 0.01,
          contempt: 0.01,
          disgust: 0.01,
          fear: 0.01,
          happiness: 0.9,
          neutral: 0.03,
          sadness: 0.01,
          surprise: 0.02,
          detector_version: 'enet-b0-8-afew-v1',
        },
      ]),
    );
    expect(emotionReadout(db, 'a')).toMatchObject({
      state: 'present',
      dominant: 'happiness',
      dominantProb: 0.9,
      happiness: 0.9,
    });
  });

  it('reports not_computed for a photo with no row (never filters)', () => {
    expect(emotionReadout(db, 'missing')).toEqual({
      state: 'not_computed',
      dominant: null,
      dominantProb: null,
      anger: null,
      contempt: null,
      disgust: null,
      fear: null,
      happiness: null,
      neutral: null,
      sadness: null,
      surprise: null,
    });
  });
});
