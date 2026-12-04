/**
 * Score forecast questions, stored and versioned: the stage version follows what the model is asked, so
 * going back to an old text reuses the answers stored under it.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/connection.js';
import { initLibraryDb } from '../src/db/library/bootstrap.js';
import {
  getForecastQuestions,
  factoryForecastQuestions,
  saveForecastQuestions,
} from '../src/db/library/score-forecast-questions.js';
import { shippedForecastQuestions } from '../src/db/library/forecast-seeds.js';
import { readCurrentStages, syncCurrentStages } from '../src/cull/stages.js';
import { seedCullingStagesOn } from './helpers/culling-stages.js';

const MODEL = 'forecast-model@sha256:abc';

let dir: string;
let db: Db;
/** A library with no questions saved, as one made before Fixer shipped its questions. */
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-forecast-q-'));
  db = initLibraryDb(join(dir, 'library.db'));
  db.exec('DELETE FROM score_forecast_question_versions');
  seedCullingStagesOn(db);
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const FORECAST_MODELS = { culling_profile: null, score_forecast: MODEL } as const;

const forecastStage = () => {
  syncCurrentStages(db, FORECAST_MODELS);
  return readCurrentStages(db).stages.find((s) => s.kind === 'score_forecast');
};

/** The factory questions saved as version 1; returns their stage version's id. */
function saveFactoryQuestions(): number {
  saveForecastQuestions(db, factoryForecastQuestions(db));
  return forecastStage()!.versionId;
}

describe('editing Score forecast questions', () => {
  it('a new library starts with the questions Fixer ships', () => {
    const fresh = initLibraryDb(join(dir, 'new-library.db'));
    try {
      expect(getForecastQuestions(fresh)).toMatchObject({ version: 1, questions: shippedForecastQuestions(fresh) });
    } finally {
      fresh.close();
    }
  });

  it('with none saved, there is no Score forecast stage', () => {
    expect(getForecastQuestions(db)).toEqual({ questions: [], version: 0, versionId: null });
    expect(forecastStage()).toBeUndefined();
  });

  it('a text change makes a new stage version; going back to the old text reuses its version and answers', () => {
    const original = saveFactoryQuestions();
    const questions = getForecastQuestions(db).questions;
    const edited = questions.map((q) => (q.id === 'framing' ? { ...q, instructions: `${q.instructions} Be strict.` } : q));

    expect(saveForecastQuestions(db, edited)).toMatchObject({ version: 2, created: true });
    expect(forecastStage()!.versionId).not.toBe(original);

    expect(saveForecastQuestions(db, questions)).toMatchObject({ version: 1, created: false });
    expect(getForecastQuestions(db).version).toBe(1);
    expect(forecastStage()!.versionId).toBe(original);
  });

  it('a name or perspective change is a new version of the questions but not of the stage', () => {
    const original = saveFactoryQuestions();
    const renamed = getForecastQuestions(db).questions.map((q) => ({ ...q, name: `${q.name}!`, perspective_slug: null }));
    expect(saveForecastQuestions(db, renamed)).toMatchObject({ version: 2, created: true });
    expect(forecastStage()!.versionId).toBe(original);
  });

  it('saving the same questions makes no version', () => {
    expect(saveForecastQuestions(db, [])).toEqual({ version: 0, created: false });
  });
});
