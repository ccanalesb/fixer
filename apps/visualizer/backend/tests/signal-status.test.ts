/**
 * The Cull module's catalog-status read: one entry per signal, its role/model, and whether it is
 * installed (model file present) and computed (at least one photo row). Ranking is deterministic with no
 * model file; kiss and duplicates are placeholders.
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/connection.js';
import { initLibraryDb } from '../src/db/library/bootstrap.js';
import { signalStatus } from '../src/db/library/signal-status.js';
import { libraryWrite } from '../src/db/library/write.js';
import { upsertAestheticsRows } from '../src/db/library/aesthetics.js';

let dir: string;
let modelsDir: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-signal-status-'));
  modelsDir = join(dir, 'signal_models');
  mkdirSync(modelsDir, { recursive: true });
  db = initLibraryDb(join(dir, 'library.db'));
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

function byId(id: string) {
  return signalStatus(db, modelsDir).find((s) => s.id === id);
}

describe('signalStatus', () => {
  it('reports the five modules in catalog order with their declared roles', () => {
    const statuses = signalStatus(db, modelsDir);
    expect(statuses.map((s) => s.id)).toEqual(['sharpness', 'eye state', 'faces+pose', 'ranking', 'aesthetics']);
    expect(byId('sharpness')?.role).toBe('filter');
    expect(byId('ranking')?.role).toBe('priority');
    expect(byId('aesthetics')?.role).toBe('annotation');
  });

  it('marks a model-backed signal not_installed when its file is missing', () => {
    expect(byId('faces+pose')?.state).toBe('not_installed');
    expect(byId('aesthetics')?.state).toBe('not_installed');
  });

  it('marks a model-backed signal computed once its file exists and a row is present', () => {
    mkdirSync(join(modelsDir, 'aesthetics'), { recursive: true });
    writeFileSync(join(modelsDir, 'aesthetics', 'aesthetics_predictor.onnx'), 'fake');
    expect(byId('aesthetics')?.state).toBe('not_computed');

    libraryWrite(db, () =>
      upsertAestheticsRows(db, [{ image_key: 'a', score: 7.1, detector_version: 'aesthetics-v2-linear-v1' }]),
    );
    const aes = byId('aesthetics');
    expect(aes?.state).toBe('computed');
    expect(aes?.count).toBe(1);
  });

  it('treats ranking as deterministic (computed) with no model file', () => {
    const ranking = byId('ranking');
    expect(ranking?.state).toBe('computed');
    expect(ranking?.learned).toBe(false);
    expect(ranking?.count).toBe(0);
  });
});
