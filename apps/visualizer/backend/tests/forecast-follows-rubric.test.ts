/**
 * The Forecast follows the perspectives: a new library starts with a question per perspective Fixer ships,
 * a rubric edit shows each following question before and after and updates it only when asked, and a
 * question written by hand is left as it is.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LibraryFixture } from './helpers/library-fixture.js';
import { openLibraryDb, type Db } from '../src/db/connection.js';
import { FORECAST_SUBJECT, type PerspectiveContent } from '../src/criteria/content.js';
import { criteriaEffect } from '../src/criteria/effect.js';
import { criterionHistory } from '../src/criteria/overview.js';
import { applyCriteriaDraft, saveCriteriaDraft, type CriteriaDraft } from '../src/criteria/save.js';
import { fixerCriterionContent, readCriterionContent } from '../src/db/library/criterion-versions.js';
import { getForecastQuestions } from '../src/db/library/score-forecast-questions.js';

let fx: LibraryFixture;

function withLib<T>(fn: (db: Db) => T): T {
  const db = openLibraryDb(fx.dbPath);
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

const street = (db: Db) => getForecastQuestions(db).questions.find((q) => q.id === 'street')!;

function streetEdit(db: Db): CriteriaDraft {
  const content = readCriterionContent(db, 'perspective', 'street')!;
  const edited: PerspectiveContent = {
    ...content,
    prompt_markdown: content.prompt_markdown.replace('no subject, no tension.', 'no subject, no tension, no moment.'),
  };
  expect(edited.prompt_markdown).not.toBe(content.prompt_markdown);
  return { kind: 'perspective', subject: 'street', content: edited };
}

beforeEach(() => {
  fx = new LibraryFixture().seedFactoryDefaults().activate();
});

afterEach(() => {
  fx.cleanup();
});

describe('the Forecast questions Fixer ships', () => {
  it('a new library has one per perspective Fixer ships, each following its perspective, as Fixer’s version', () => {
    withLib((db) => {
      const { questions } = getForecastQuestions(db);
      const perspectives = (db.prepare('SELECT slug FROM perspectives ORDER BY slug').all() as { slug: string }[]).map((p) => p.slug);
      expect(questions.map((q) => q.perspective_slug).sort()).toEqual(perspectives);
      expect(street(db)).toMatchObject({ name: 'Street', perspective_slug: 'street' });
      expect(street(db).levels).toHaveLength(10);
      expect(readCriterionContent(db, 'forecast', FORECAST_SUBJECT)!.questions).toEqual(
        fixerCriterionContent(db, 'forecast', FORECAST_SUBJECT)!.questions,
      );
      expect(criterionHistory(db, 'forecast', FORECAST_SUBJECT)!.versions[0]).toMatchObject({ by_fixer: true });
    });
  });
});

describe('a rubric edit and its forecast question', () => {
  it('shows the Street question before and after, and changes it only when the photographer says so', () => {
    withLib((db) => {
      const before = street(db);
      const effect = criteriaEffect(db, streetEdit(db), []);
      expect(effect.forecast_questions).toHaveLength(1);
      const [follow] = effect.forecast_questions;
      expect(follow).toMatchObject({ id: 'street', name: 'Street', linked: true, before });
      expect(follow!.after!.levels[0]).toContain('no moment');
      expect(follow!.after!.levels.slice(2)).toEqual(before.levels.slice(2));

      saveCriteriaDraft(db, streetEdit(db));
      expect(street(db)).toEqual(before);
    });
  });

  it('updating it makes a Forecast version that says why, and the question still follows', () => {
    withLib((db) => {
      const expected = criteriaEffect(db, streetEdit(db), []).forecast_questions[0]!.after;
      const saved = saveCriteriaDraft(db, streetEdit(db), { updateForecast: true });
      expect(saved.forecast_version).not.toBeNull();
      expect(street(db)).toEqual(expected);
      expect(criterionHistory(db, 'forecast', FORECAST_SUBJECT)!.versions[0]!.change).toBe('Follows the edited Street rubric');
    });
  });

  it('a question written by hand is named, left as it is, and not updated', () => {
    withLib((db) => {
      const forecast = readCriterionContent(db, 'forecast', FORECAST_SUBJECT)!;
      const handWritten = forecast.questions.map((q) =>
        q.id === 'street' ? { ...q, instructions: 'My own street question.', linked: false } : q,
      );
      applyCriteriaDraft(db, { kind: 'forecast', content: { ...forecast, questions: handWritten } });

      const [follow] = criteriaEffect(db, streetEdit(db), []).forecast_questions;
      expect(follow).toMatchObject({ id: 'street', linked: false, after: null });
      const saved = saveCriteriaDraft(db, streetEdit(db), { updateForecast: true });
      expect(saved.forecast_version).toBeNull();
      expect(street(db).instructions).toBe('My own street question.');
    });
  });

  it('a rubric whose description was changed is no longer Fixer’s version; going back to it is', () => {
    withLib((db) => {
      const content = readCriterionContent(db, 'perspective', 'street')!;
      applyCriteriaDraft(db, { kind: 'perspective', subject: 'street', content: { ...content, description: 'My own words.' } });
      applyCriteriaDraft(db, { kind: 'perspective', subject: 'street', content }, { note: 'Went back to v1' });
      const versions = criterionHistory(db, 'perspective', 'street')!.versions;
      expect(versions.map((v) => [v.version, v.by_fixer])).toEqual([
        [3, true],
        [2, false],
        [1, true],
      ]);
    });
  });

  it('an edit that does not touch what the question holds offers nothing', () => {
    withLib((db) => {
      const content = readCriterionContent(db, 'perspective', 'street')!;
      const draft: CriteriaDraft = {
        kind: 'perspective',
        subject: 'street',
        content: { ...content, prompt_markdown: `${content.prompt_markdown}\n\nA closing note.\n` },
      };
      expect(criteriaEffect(db, draft, []).forecast_questions).toEqual([]);
    });
  });
});
