/**
 * Criteria: every save is a version that applies from the next run, and a draft's effect on photos
 * already checked is known before saving — from stored answers, with no AI, when only a rule changed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LibraryFixture } from './helpers/library-fixture.js';
import { fakeModelRuntimeModule, fakeModelState, THIS_APP_MODELS_YAML, writeFakeAppModels, writeFakePhoto } from './helpers/fake-app-models.js';
import { closeAppModels } from '../src/app-models/app-models.js';
import { createJob, getJob, getPendingJobs, initJobsDb } from '../src/db/jobs/jobs.js';
import { openLibraryDb, type Db } from '../src/db/connection.js';
import { JobRunner } from '../src/jobs/runner.js';
import { tick } from '../src/jobs/processor.js';
import { createPipelineSettingVersion, getCurrentPipelineSetting } from '../src/db/library/cull-pipeline.js';
import { getCullVerdict } from '../src/db/library/cull-verdicts.js';
import { decidingCriterion } from '../src/cull/deciding-criterion.js';
import { FORECAST_SUBJECT, type ForecastContent, type ProfileContent } from '../src/criteria/content.js';
import { readCriterionContent, fixerCriterionContent } from '../src/db/library/criterion-versions.js';
import { applyCriteriaDraft, validateCriteriaDraft, type CriteriaDraft } from '../src/criteria/save.js';
import { criteriaEffect } from '../src/criteria/effect.js';
import { criteriaMadeUnder, latestCheckedScope } from '../src/criteria/made-under.js';
import { criteriaOverview, criterionHistory } from '../src/criteria/overview.js';
import { enqueueRedecideCullVerdicts } from '../src/jobs/handlers/redecide.js';
import { listPerspectives } from '../src/db/library/scores.js';
import { computePromptVersion } from '../src/vision/scoring-service.js';
import { draftForCriteria } from '../src/review-and-start/criteria-draft.js';
import { currentWorkRequest } from '../src/review-and-start/store.js';
import { planWorkRequest } from '../src/review-and-start/plan.js';
import { jobForRequest, REDECIDE_JOB_TYPE } from '../src/review-and-start/request.js';

type Script = { levels: [number, number, number, number]; p8: number };
const PASS: Script = { levels: [5, 5, 6, 6], p8: 0.5 };
const FORECAST_BORDER: Script = { levels: [5, 5, 6, 6], p8: 0.12 };
const FORECAST_CUT: Script = { levels: [5, 5, 6, 6], p8: 0.05 };

const fakeModels = vi.hoisted(() => ({}) as import('./helpers/fake-app-models.js').FakeModelState);

vi.mock('../src/app-models/runtime.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/app-models/runtime.js')>();
  return fakeModelRuntimeModule(actual, fakeModels);
});

let fx: LibraryFixture;
let dir: string;
let jobsDbPath: string;
let modelsDir: string;

async function addPhoto(key: string, script: Script): Promise<void> {
  const path = join(dir, 'vision', `${key}.jpg`);
  await writeFakePhoto(path, key);
  fx.addImage({ key, filepath: `/missing/${key}.NEF` }).addVisionCache(key, path);
  fakeModels.scripts.set(key, script);
}

async function runJob(type: string, metadata: Record<string, unknown> = {}): Promise<void> {
  const db = initJobsDb(jobsDbPath);
  try {
    const jobId = createJob(db, type, metadata);
    await tick(db, new JobRunner(db));
    expect(getJob(db, jobId)!.status).toBe('completed');
  } finally {
    db.close();
  }
}

function withLib<T>(fn: (db: Db) => T): T {
  const db = openLibraryDb(fx.dbPath);
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

function forecast(db: Db): ForecastContent {
  return readCriterionContent(db, 'forecast', FORECAST_SUBJECT)!;
}

function forecastDraft(db: Db, patch: Partial<ForecastContent>): CriteriaDraft {
  return { kind: 'forecast', content: { ...forecast(db), ...patch } };
}

function editedQuestions(db: Db): ForecastContent['questions'] {
  return forecast(db).questions.map((q, i) => (i === 0 ? { ...q, instructions: `${q.instructions} Edited.` } : q));
}

function verdicts(): unknown[] {
  return fx.query('SELECT image_key, verdict, filtered_by, pipeline_setting_version FROM cull_verdicts ORDER BY image_key');
}

function queuedJobs(): number {
  const db = initJobsDb(jobsDbPath);
  try {
    return getPendingJobs(db).length;
  } finally {
    db.close();
  }
}

async function cullThree(): Promise<void> {
  await addPhoto('a', PASS);
  await addPhoto('b', FORECAST_BORDER);
  await addPhoto('c', FORECAST_CUT);
  await runJob('batch_cull_photos_before_scoring');
  fakeModels.calls.length = 0;
  fakeModels.starts = 0;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-criteria-'));
  mkdirSync(join(dir, 'vision'), { recursive: true });
  jobsDbPath = join(dir, 'visualizer.db');
  modelsDir = join(dir, 'models');
  writeFakeAppModels(modelsDir);
  fx = new LibraryFixture().cullingStagesOn().addForecastQuestions().activate();
  process.env.DATABASE_PATH = jobsDbPath;
  writeFileSync(
    join(dir, 'config.yaml'),
    `vision_cache_dir: ${join(dir, 'vision')}\napp_models_dir: ${modelsDir}\n${THIS_APP_MODELS_YAML}`,
  );
  process.env.LT_CONFIG_YAML = join(dir, 'config.yaml');
  Object.assign(fakeModels, fakeModelState());
});

afterEach(async () => {
  await closeAppModels();
  delete process.env.DATABASE_PATH;
  delete process.env.LT_CONFIG_YAML;
  fx.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

describe('the effect of a draft on photos already checked', () => {
  it('counts the photos a lower threshold would keep and a higher one set aside, from stored answers, with no AI', async () => {
    await cullThree();
    rmSync(modelsDir, { recursive: true, force: true });
    const before = verdicts();

    const lower = withLib((db) => criteriaEffect(db, forecastDraft(db, { threshold: 0.04 }), latestCheckedScope(db).keys));
    expect(lower).toMatchObject({ photos: 3, instant: { to_kept: 1, to_set_aside: 0 }, answers_needed: 0 });

    const higher = withLib((db) => criteriaEffect(db, forecastDraft(db, { threshold: 0.2 }), latestCheckedScope(db).keys));
    expect(higher.instant).toEqual({ to_kept: 0, to_set_aside: 1 });

    expect(fakeModels.calls).toHaveLength(0);
    expect(fakeModels.starts).toBe(0);
    expect(verdicts()).toEqual(before);
    expect(withLib((db) => getCurrentPipelineSetting(db).version)).toBe(1);
    expect(withLib((db) => criterionHistory(db, 'forecast', FORECAST_SUBJECT)!.versions)).toHaveLength(1);
  });

  it('a changed question needs new answers: no instant counts, the photos and the time they need', async () => {
    await cullThree();
    const effect = withLib((db) =>
      criteriaEffect(db, forecastDraft(db, { questions: editedQuestions(db) }), latestCheckedScope(db).keys),
    );
    expect(effect.instant).toBeNull();
    expect(effect.answers_needed).toBe(3);
    expect(effect.estimate).toEqual({ seconds: expect.any(Number), basis: expect.stringMatching(/measured|typical/) });
    expect(fakeModels.calls).toHaveLength(0);
  });

  it('a changed question needs new answers even when the photos already wait for answers from an earlier save', async () => {
    await cullThree();
    const effect = withLib((db) => {
      const slug = getCurrentPipelineSetting(db).config.culling_profiles[0]!.profile_slug;
      const content = readCriterionContent(db, 'culling_profile', slug)!;
      const dimensions = content.definition.dimensions.map((d, i) => (i === 0 ? { ...d, question: `${d.question} Edited.` } : d));
      applyCriteriaDraft(db, { kind: 'culling_profile', subject: slug, content: { ...content, definition: { ...content.definition, dimensions } } });
      return criteriaEffect(db, forecastDraft(db, { questions: editedQuestions(db) }), latestCheckedScope(db).keys);
    });
    expect(effect.instant).toBeNull();
    expect(effect.answers_needed).toBe(3);
  });

  it('a rubric edit whose Forecast question follows: updating it too needs new answers; keeping it does not', async () => {
    fx.cleanup();
    fx = new LibraryFixture().seedFactoryDefaults().cullingStagesOn().activate();
    await cullThree();
    const effect = withLib((db) => {
      const content = readCriterionContent(db, 'perspective', 'street')!;
      const draft: CriteriaDraft = {
        kind: 'perspective',
        subject: 'street',
        content: { ...content, description: `${content.description} Edited.` },
      };
      return criteriaEffect(db, draft, latestCheckedScope(db).keys);
    });
    expect(effect.forecast_questions.some((f) => f.after !== null)).toBe(true);
    expect(effect).toMatchObject({ photos: 3, instant: { to_kept: 0, to_set_aside: 0 }, answers_needed: 0 });
    expect(effect.with_forecast_update).toMatchObject({ instant: null, answers_needed: 3 });
    expect(effect.with_forecast_update!.estimate).toEqual({ seconds: expect.any(Number), basis: expect.stringMatching(/measured|typical/) });
    expect(withLib((db) => readCriterionContent(db, 'perspective', 'street')!.description)).not.toMatch(/Edited\.$/);
    expect(fakeModels.calls).toHaveLength(0);
  });

  it('a rubric text edit needs new scores for the kept photos scored through it', async () => {
    fx.cleanup();
    fx = new LibraryFixture().seedFactoryDefaults().cullingStagesOn().activate();
    await cullThree();
    const street = withLib((db) => listPerspectives(db).find((p) => p.slug === 'street')!);
    const kept = (fx.query("SELECT image_key FROM cull_verdicts WHERE verdict = 'passed'") as { image_key: string }[]).map(
      (r) => r.image_key,
    );
    fx.addScores(
      ...['a', 'b', 'c'].map((image_key) => ({
        image_key,
        perspective_slug: 'street',
        score: 7,
        prompt_version: computePromptVersion(street),
      })),
    );
    const effect = withLib((db) => {
      const content = readCriterionContent(db, 'perspective', 'street')!;
      const draft: CriteriaDraft = {
        kind: 'perspective',
        subject: 'street',
        content: { ...content, prompt_markdown: `${content.prompt_markdown}\nEdited.` },
      };
      return criteriaEffect(db, draft, latestCheckedScope(db).keys);
    });
    expect(kept.length).toBeGreaterThan(0);
    expect(effect.scores_needed).toBe(kept.length);
  });

  it('a changed culling profile rule counts from stored answers too', async () => {
    await cullThree();
    const effect = withLib((db) => {
      const slug = getCurrentPipelineSetting(db).config.culling_profiles[0]!.profile_slug;
      const content = readCriterionContent(db, 'culling_profile', slug)!;
      const level_sets = Object.fromEntries(
        Object.entries(content.rule.level_sets).map(([k, v]) => [k, { ...v, fails_at_most: v.strong_at_least - 1 }]),
      );
      const draft: CriteriaDraft = { kind: 'culling_profile', subject: slug, content: { ...content, rule: { ...content.rule, level_sets } } };
      expect(validateCriteriaDraft(db, draft)).toEqual([]);
      return criteriaEffect(db, draft, latestCheckedScope(db).keys);
    });
    expect(effect.answers_needed).toBe(0);
    expect(effect.instant!.to_set_aside).toBeGreaterThan(0);
    expect(fakeModels.calls).toHaveLength(0);
  });
});

describe('saving criteria', () => {
  it('applies from the next run: photos already checked keep their decision and name the earlier version', async () => {
    await cullThree();
    const before = verdicts();
    const { saved, criterion } = withLib((db) => {
      const saved = applyCriteriaDraft(db, forecastDraft(db, { questions: editedQuestions(db) }));
      return { saved, criterion: decidingCriterion(db, getCullVerdict(db, 'c')!) };
    });
    expect(saved).toBe(2);
    expect(verdicts()).toEqual(before);
    expect(queuedJobs()).toBe(0);
    expect(criterion).toMatchObject({ kind: 'score_forecast', version: 1, is_current: false });

    const made = withLib((db) => criteriaMadeUnder(db, ['a', 'b', 'c']))!;
    expect(made.outdated).toBe(true);
    expect(made.made_under.find((r) => r.kind === 'forecast')).toMatchObject({ version: 1 });
    expect(made.current.find((r) => r.kind === 'forecast')).toMatchObject({ version: 2 });
  });

  it('going back to an earlier version makes a new version; the history keeps every one', async () => {
    const history = withLib((db) => {
      const original = forecast(db).questions;
      applyCriteriaDraft(db, forecastDraft(db, { questions: editedQuestions(db) }));
      applyCriteriaDraft(db, forecastDraft(db, { questions: original }), { note: 'Went back to v1' });
      return { history: criterionHistory(db, 'forecast', FORECAST_SUBJECT)!, original };
    });
    const versions = history.history.versions;
    expect(versions.map((v) => v.version)).toEqual([3, 2, 1]);
    expect(versions[0]).toMatchObject({ change: 'Went back to v1', current: true });
    expect((versions[0]!.content as ForecastContent).questions).toEqual(history.original);
    expect(versions[1]!.change).toMatch(/question/i);
  });

  it('restoring Fixer’s version saves it as a new version marked as Fixer’s', () => {
    const versions = withLib((db) => {
      const slug = getCurrentPipelineSetting(db).config.culling_profiles[0]!.profile_slug;
      const fixer = fixerCriterionContent(db, 'culling_profile', slug) as ProfileContent | null;
      expect(fixer).not.toBeNull();
      const content = readCriterionContent(db, 'culling_profile', slug)!;
      applyCriteriaDraft(db, { kind: 'culling_profile', subject: slug, content: { ...content, name: 'Edited name' } });
      applyCriteriaDraft(db, { kind: 'culling_profile', subject: slug, content: { ...fixer!, rule: content.rule } }, { note: 'Restored Fixer’s version' });
      return criterionHistory(db, 'culling_profile', slug)!.versions;
    });
    expect(versions).toHaveLength(3);
    expect(versions[0]).toMatchObject({ change: 'Restored Fixer’s version', by_fixer: true });
    expect(versions[1]).toMatchObject({ by_fixer: false });
    expect(versions[1]!.change).toMatch(/Renamed to “Edited name”/);
  });

  it('refuses a draft it cannot save', () => {
    withLib((db) => {
      expect(validateCriteriaDraft(db, forecastDraft(db, { threshold: 2 }))).not.toEqual([]);
      expect(validateCriteriaDraft(db, { kind: 'perspective', subject: 'nope', content: { display_name: 'x', description: '', prompt_markdown: 'y' } })).not.toEqual([]);
    });
  });
});

describe('deciding again under the current criteria', () => {
  it('a re-decide draft for photos already checked needs no AI and runs only on them', async () => {
    await cullThree();
    await addPhoto('d', FORECAST_CUT);
    await runJob('batch_cull_photos_before_scoring', { image_keys: ['d'] });
    withLib((db) => applyCriteriaDraft(db, forecastDraft(db, { threshold: 0.04 })));
    fakeModels.calls.length = 0;
    rmSync(modelsDir, { recursive: true, force: true });

    const { request, plan } = await (async () => {
      const db = openLibraryDb(fx.dbPath);
      try {
        expect(draftForCriteria(db, { run_id: null, redecide_only: true, perspective_slug: null }, () => 'Street 4')).toBe(true);
        const { request } = currentWorkRequest(db);
        return { request, plan: await planWorkRequest(db, request) };
      } finally {
        db.close();
      }
    })();
    expect(request).toMatchObject({ redecide_only: true, describe: false, score: false });
    expect(request.scope).toMatchObject({ kind: 'selection', label: 'Street 4' });
    expect(request.scope.image_keys).toEqual(['d']);
    expect(plan).toMatchObject({ ready: true, cull: { redecide_only: true, redecided: 1, answers_needed: 0, new: 0 } });
    expect(plan.estimate.seconds).toBe(0);

    const job = jobForRequest(request);
    expect(job.type).toBe(REDECIDE_JOB_TYPE);
    await runJob(job.type, job.metadata);
    expect(fx.query("SELECT verdict FROM cull_verdicts WHERE image_key = 'd'")[0]?.verdict).toBe('passed');
    expect(fx.query("SELECT verdict FROM cull_verdicts WHERE image_key = 'c'")[0]?.verdict).toBe('filtered');
    expect(fakeModels.calls).toHaveLength(0);
  });

  it('photos already checked say how many a re-decide can decide from stored answers: all after a threshold change, none after a question change', async () => {
    await cullThree();
    expect(withLib((db) => criteriaMadeUnder(db, ['a', 'b', 'c']))).toMatchObject({ outdated: false, redecidable: 3 });

    withLib((db) => applyCriteriaDraft(db, forecastDraft(db, { threshold: 0.04 })));
    expect(withLib((db) => criteriaMadeUnder(db, ['a', 'b', 'c']))).toMatchObject({ outdated: true, redecidable: 3 });

    withLib((db) => applyCriteriaDraft(db, forecastDraft(db, { questions: editedQuestions(db) })));
    expect(withLib((db) => criteriaMadeUnder(db, ['a', 'b', 'c']))).toMatchObject({ outdated: true, redecidable: 0 });
  });

  it('after Set aside is turned off and every photo decided again, photos already checked name that re-decide', async () => {
    await cullThree();
    withLib((db) => {
      const on = getCurrentPipelineSetting(db).config;
      createPipelineSettingVersion(db, { ...on, culling_profiles_enabled: false, score_forecast: { ...on.score_forecast, enabled: false } });
    });
    const jobs = initJobsDb(jobsDbPath);
    let redecideId: string;
    try {
      redecideId = enqueueRedecideCullVerdicts(jobs, 'culling stages off')!;
      await tick(jobs, new JobRunner(jobs));
      expect(getJob(jobs, redecideId)!.status).toBe('completed');
    } finally {
      jobs.close();
    }
    const checked = withLib((db) => criteriaOverview(db).checked);
    expect(checked.job_id).toBe(redecideId);
    expect(checked.photos).toBe(3);
    expect(checked.made_under).toMatchObject({ made_under: [], current: [], outdated: false });
  });

  it('after a Forecast question changed, running again on the photos checked asks the new question', async () => {
    await cullThree();
    const version = withLib((db) => applyCriteriaDraft(db, forecastDraft(db, { questions: editedQuestions(db) })));

    const { request, plan } = await (async () => {
      const db = openLibraryDb(fx.dbPath);
      try {
        expect(draftForCriteria(db, { run_id: null, redecide_only: false, perspective_slug: null }, () => null)).toBe(true);
        const { request } = currentWorkRequest(db);
        return { request, plan: await planWorkRequest(db, request) };
      } finally {
        db.close();
      }
    })();
    expect(request).toMatchObject({ redecide_only: false, describe: false, score: false });
    expect(plan).toMatchObject({ ready: true, cull: { redecide_only: false, answers_needed: 3 } });

    const job = jobForRequest(request);
    expect(job.type).not.toBe(REDECIDE_JOB_TYPE);
    await runJob(job.type, job.metadata);
    expect(fakeModels.calls.length).toBeGreaterThan(0);
    const made = withLib((db) => criteriaMadeUnder(db, ['a', 'b', 'c']))!;
    expect(made.made_under.find((r) => r.kind === 'forecast')).toMatchObject({ version });
    expect(made.outdated).toBe(false);
  });
});
