/**
 * Cull review HTTP routes.
 */
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { readCurrentStages, syncCurrentStages } from '../src/cull/stages.js';
import { getCurrentPipelineSetting } from '../src/db/library/cull-pipeline.js';
import { upsertStageAnswer } from '../src/db/library/cull-stages.js';
import { getCullProfile } from '../src/db/library/cull-profiles-read.js';
import { saveProfileDefinition } from '../src/db/library/cull-profiles.js';
import { factoryForecastQuestions, saveForecastQuestions } from '../src/db/library/score-forecast-questions.js';
import { getJob, initJobsDb } from '../src/db/jobs/jobs.js';
import { releaseWaitingJobs } from '../src/jobs/processor.js';
import { getCullVerdict, upsertCullVerdict, type CullVerdictInput } from '../src/db/library/cull-verdicts.js';
import { listCullUserActions, recordCullUserAction } from '../src/db/library/cull-user-actions.js';
import { computePromptVersion } from '../src/vision/scoring-service.js';
import { LibraryFixture } from './helpers/library-fixture.js';

let fx: LibraryFixture;
let jobsDir: string;
let jobsDbPath: string;
let providersPath: string;
const app = createApp();

const json = async <T>(res: Response): Promise<T> => (await res.json()) as T;

function seedVerdict(fx: LibraryFixture, v: CullVerdictInput): void {
  const db = new Database(fx.dbPath);
  upsertCullVerdict(db, v);
  db.close();
}

const filteredBase = (imageKey: string, p8: number | null, filteredBy: 'culling_profile' | 'score_forecast'): CullVerdictInput => ({
  imageKey,
  verdict: 'filtered',
  filteredBy,
  filteredByStageKey: filteredBy === 'score_forecast' ? 'score_forecast' : 'culling_profile:default:7',
  cullingProfileVerdict: filteredBy === 'culling_profile' ? 'filtered' : null,
  sentByHand: false,
  pendingStages: [],
  pendingReason: '',
  scoreForecastOff: false,
  scoreForecastP8: p8,
  pipelineSettingVersion: 1,
  stageVersionIds: [],
  runId: null,
});

beforeEach(() => {
  jobsDir = mkdtempSync(join(tmpdir(), 'lt-cull-review-jobs-'));
  jobsDbPath = join(jobsDir, 'visualizer.db');
  process.env.DATABASE_PATH = jobsDbPath;
  providersPath = join(jobsDir, 'providers.json');
  writeFileSync(providersPath, JSON.stringify({ providers: {}, defaults: {}, fallback_order: [] }));
  process.env.LT_PROVIDERS_JSON = providersPath;
  fx = new LibraryFixture().seedFactoryDefaults().activate();
  fx.addImages('filtered-a', 'passed-b', 'filtered-send', 'filtered-low');
  seedVerdict(fx, filteredBase('filtered-a', 0.25, 'culling_profile'));
  seedVerdict(fx, {
    imageKey: 'passed-b',
    verdict: 'passed',
    filteredBy: null,
    filteredByStageKey: null,
    cullingProfileVerdict: null,
    sentByHand: false,
    pendingStages: [],
    pendingReason: '',
    scoreForecastOff: false,
    scoreForecastP8: null,
    pipelineSettingVersion: 1,
    stageVersionIds: [],
    runId: null,
  });
  seedVerdict(fx, filteredBase('filtered-low', 0.05, 'score_forecast'));
});

afterEach(() => {
  delete process.env.DATABASE_PATH;
  delete process.env.LT_PROVIDERS_JSON;
  fx.cleanup();
  rmSync(jobsDir, { recursive: true, force: true });
});

function seedFailingProfileAnswers(fx: LibraryFixture, imageKey: string, levelIndex: number): void {
  const db = new Database(fx.dbPath);
  const pipe = getCurrentPipelineSetting(db);
  const stages = syncCurrentStages(db, { culling_profile: 'culling-model', score_forecast: 'forecast-model' });
  const stage = stages.find((s) => s.stageKey === 'culling_profile:default:7');
  if (!stage) throw new Error('expected profile 7 stage');
  const dims = ['immediate-impact', 'visual-structure', 'point-of-tension', 'connotation'] as const;
  const answers: Record<string, number[]> = {};
  for (const dim of dims) {
    const v = Array<number>(7).fill(0);
    v[Math.min(levelIndex, 6)] = 1;
    answers[`7|${dim}`] = v;
  }
  upsertStageAnswer(db, {
    imageKey,
    stageVersionId: stage.versionId,
    answers,
    verdict: 'filtered',
    decision: {},
    pipelineSettingVersion: pipe.version,
    source: 'job',
    runId: 1,
  });
  db.close();
}

function markDescribeScoreComplete(fx: LibraryFixture, imageKey: string): void {
  const db = new Database(fx.dbPath);
  db.prepare(
    `INSERT INTO image_descriptions (image_key, image_type, summary, model_used, described_at)
     VALUES (?, 'catalog', 'done', 'test', datetime('now'))`,
  ).run(imageKey);
  const perspectives = db
    .prepare('SELECT slug, prompt_markdown FROM perspectives WHERE active = 1')
    .all() as { slug: string; prompt_markdown: string }[];
  db.close();
  for (const p of perspectives) {
    fx.addScores({
      image_key: imageKey,
      perspective_slug: p.slug,
      score: 7,
      prompt_version: computePromptVersion(p),
    });
  }
}

describe('GET /api/cull/summary', () => {
  it('counts sent-by-hand photos even after verdict becomes passed', async () => {
    seedVerdict(fx, filteredBase('hand-count', 0.1, 'culling_profile'));
    const db = new Database(fx.dbPath);
    recordCullUserAction(db, 'hand-count', 'sent_by_hand');
    db.close();
    const res = await app.request('/api/cull/summary');
    const body = await json<{ sent_manually_count: number }>(res);
    expect(body.sent_manually_count).toBeGreaterThan(0);
  });

  it('counts filtered photos not sent by hand', async () => {
    const res = await app.request('/api/cull/summary');
    expect(res.status).toBe(200);
    const body = await json<{ not_passed_count: number; tab_counts: Record<string, number> }>(res);
    expect(body.not_passed_count).toBe(2);
    expect(body.tab_counts.all).toBe(2);
    expect(body.tab_counts.culling_profile).toBe(1);
    expect(body.tab_counts.score_forecast).toBe(1);
  });
});

describe('GET /api/cull/photos/', () => {
  it('sorts by score forecast descending', async () => {
    const res = await app.request('/api/cull/photos/');
    const body = await json<{ data: { image_key: string }[] }>(res);
    expect(body.data[0]!.image_key).toBe('filtered-a');
  });

  it('returns needs_send_work false when describe/score complete', async () => {
    markDescribeScoreComplete(fx, 'filtered-a');
    const res = await app.request('/api/cull/photos/');
    const body = await json<{ data: { image_key: string; completion: string; needs_send_work: boolean }[] }>(res);
    const row = body.data.find((r) => r.image_key === 'filtered-a');
    expect(row?.completion).toBe('all');
    expect(row?.needs_send_work).toBe(false);
  });

  it('marks failing-band profile answers on dimension readout (F21)', async () => {
    seedFailingProfileAnswers(fx, 'filtered-a', 1);
    const res = await app.request('/api/cull/photos/');
    const body = await json<{
      data: { image_key: string; profile: { level_sets: { dimensions: { slug: string; levels: { fails: boolean }[] }[] }[] } }[];
    }>(res);
    const row = body.data.find((r) => r.image_key === 'filtered-a');
    const dim = row?.profile.level_sets[0]?.dimensions.find((d) => d.slug === 'immediate-impact');
    expect(dim?.levels[0]?.fails).toBe(true);
  });
});

describe('GET /api/cull/photos/keep', () => {
  it('is not treated as a photo detail key', async () => {
    expect((await app.request('/api/cull/photos/keep')).status).not.toBe(200);
    expect((await app.request('/api/cull/photos/set-aside')).status).not.toBe(200);
  });
});

/** A providers.json whose one provider reads photos, without touching the network. */
function writePhotoReadingProvider(): void {
  writeFileSync(
    providersPath,
    JSON.stringify({
      retry_defaults: { max_retries: 1, backoff_seconds: [0] },
      fallback_order: ['local'],
      defaults: { description: { provider: 'local', model: 'vision-1' } },
      providers: {
        local: {
          name: 'Local',
          base_url: 'http://127.0.0.1:1/v1',
          api_key: 'test-key',
          tool_calling: false,
          auto_discover: false,
          models: [{ id: 'vision-1', name: 'Vision One', vision: true }],
        },
      },
    }),
  );
}

const post = (path: string, imageKeys: string[]) =>
  app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ image_keys: imageKeys }),
  });

interface KeepBody {
  kept: string[];
  job_id: string | null;
  waiting_for_ai_helper: number;
}

interface DecisionBody {
  decision: string;
  decided_by: string | null;
  verdict: string;
}

describe('POST /api/cull/photos/keep', () => {
  it('keeps a set-aside photo that is already described and scored with no AI work', async () => {
    fx.addImages('filtered-complete');
    seedVerdict(fx, filteredBase('filtered-complete', 0.15, 'score_forecast'));
    markDescribeScoreComplete(fx, 'filtered-complete');
    writePhotoReadingProvider();

    const body = await json<KeepBody>(await post('/api/cull/photos/keep', ['filtered-complete']));
    expect(body).toEqual({ kept: ['filtered-complete'], job_id: null, waiting_for_ai_helper: 0 });

    const detail = await json<DecisionBody>(await app.request('/api/cull/photos/filtered-complete'));
    expect(detail.decision).toBe('kept');
    expect(detail.decided_by).toBe('you');
    const kept = await json<{ images: { key: string; decision: string; decided_by: string }[] }>(
      await app.request('/api/images/catalog/?decision=kept&kept_by_you=true'),
    );
    expect(kept.images.map((i) => i.key)).toEqual(['filtered-complete']);
  });

  it('keeps at once with no AI model connected; the description waits for an AI helper', async () => {
    seedVerdict(fx, filteredBase('filtered-send', 0.1, 'culling_profile'));

    const body = await json<KeepBody>(await post('/api/cull/photos/keep', ['filtered-send']));
    expect(body).toMatchObject({ kept: ['filtered-send'], waiting_for_ai_helper: 1 });
    const jobsDb = initJobsDb(jobsDbPath);
    const waiting = getJob(jobsDb, body.job_id!)!;
    jobsDb.close();
    expect(waiting.status).toBe('waiting');
    expect(waiting.metadata.ai_wait).toMatchObject({ reason: 'ai_helper' });
    const lib = new Database(fx.dbPath);
    expect(getCullVerdict(lib, 'filtered-send')!.verdict).toBe('passed');
    lib.close();
    const detail = await json<DecisionBody & { needs_send_work: boolean }>(
      await app.request('/api/cull/photos/filtered-send'),
    );
    expect(detail.decision).toBe('kept');
    expect(detail.needs_send_work).toBe(true);
  });

  it('gathers photos kept with no AI model into one waiting run, which goes on once an AI helper reads photos', async () => {
    seedVerdict(fx, filteredBase('filtered-send', 0.1, 'culling_profile'));
    seedVerdict(fx, filteredBase('filtered-low', 0.1, 'culling_profile'));
    const first = await json<KeepBody>(await post('/api/cull/photos/keep', ['filtered-send']));
    const second = await json<KeepBody>(await post('/api/cull/photos/keep', ['filtered-low']));
    expect(second.job_id).toBe(first.job_id);

    const jobsDb = initJobsDb(jobsDbPath);
    try {
      expect((getJob(jobsDb, first.job_id!)!.metadata as { image_keys: string[] }).image_keys).toEqual([
        'filtered-send',
        'filtered-low',
      ]);
      expect(await releaseWaitingJobs(jobsDb, { aiHelperReady: async () => false })).toEqual([]);
      expect(getJob(jobsDb, first.job_id!)!.status).toBe('waiting');
      expect(await releaseWaitingJobs(jobsDb, { aiHelperReady: async () => true })).toEqual([first.job_id]);
      const released = getJob(jobsDb, first.job_id!)!;
      expect(released.status).toBe('pending');
      expect(released.metadata.ai_wait).toBeUndefined();
    } finally {
      jobsDb.close();
    }
  });

  it('queues the missing description and score when an AI helper reads photos', async () => {
    seedVerdict(fx, filteredBase('filtered-send', 0.1, 'culling_profile'));
    writePhotoReadingProvider();

    const body = await json<KeepBody>(await post('/api/cull/photos/keep', ['filtered-send']));
    expect(body.job_id).toBeTruthy();
    expect(body.waiting_for_ai_helper).toBe(0);
    const jobsDb = initJobsDb(jobsDbPath);
    const job = getJob(jobsDb, body.job_id!);
    jobsDb.close();
    expect(job!.type).toBe('batch_analyze');
    expect((job!.metadata as { image_keys: string[] }).image_keys).toEqual(['filtered-send']);
  });

  it('keeps a photo culling never checked', async () => {
    fx.addImages('never-checked');
    await post('/api/cull/photos/keep', ['never-checked']);
    const detail = await json<DecisionBody>(await app.request('/api/cull/photos/never-checked'));
    expect(detail.decision).toBe('kept');
  });

  it('records the disagreement with the decision it answered', async () => {
    await post('/api/cull/photos/keep', ['filtered-low']);
    const lib = new Database(fx.dbPath);
    const [action] = listCullUserActions(lib, 'filtered-low');
    lib.close();
    expect(action).toMatchObject({ action: 'sent_by_hand', answered_verdict: 'filtered', answered_filtered_by: 'score_forecast' });
  });
});

describe('POST /api/cull/photos/set-aside', () => {
  it('sets aside a kept photo, by you', async () => {
    const body = await json<{ set_aside: string[] }>(await post('/api/cull/photos/set-aside', ['passed-b']));
    expect(body.set_aside).toEqual(['passed-b']);
    const detail = await json<DecisionBody>(await app.request('/api/cull/photos/passed-b'));
    expect(detail).toMatchObject({ decision: 'set_aside', decided_by: 'you', verdict: 'filtered' });
    const lib = new Database(fx.dbPath);
    expect(listCullUserActions(lib, 'passed-b')[0]).toMatchObject({ action: 'set_aside_by_hand', answered_verdict: 'passed' });
    lib.close();
  });

  it('replaces an earlier Keep, and a later Keep replaces it', async () => {
    await post('/api/cull/photos/keep', ['filtered-a']);
    await post('/api/cull/photos/set-aside', ['filtered-a']);
    expect((await json<DecisionBody>(await app.request('/api/cull/photos/filtered-a'))).decision).toBe('set_aside');
    await post('/api/cull/photos/keep', ['filtered-a']);
    expect((await json<DecisionBody>(await app.request('/api/cull/photos/filtered-a'))).decision).toBe('kept');
  });
});

describe('Photos decision filters', () => {
  const listKeys = async (qs: string) =>
    (await json<{ images: { key: string }[] }>(await app.request(`/api/images/catalog/?${qs}`))).images
      .map((i) => i.key)
      .sort();

  it('filters by decision and by why', async () => {
    fx.addImages('never-checked');
    await post('/api/cull/photos/set-aside', ['passed-b']);
    expect(await listKeys('decision=set_aside')).toEqual(['filtered-a', 'filtered-low', 'passed-b']);
    expect(await listKeys('decision=not_checked')).toEqual(['filtered-send', 'never-checked']);
    expect(await listKeys('why=score_forecast')).toEqual(['filtered-low']);
    expect(await listKeys('why=culling_profile')).toEqual(['filtered-a']);
    expect(await listKeys('why=you')).toEqual(['passed-b']);
  });

  it('shows each tile its decision and who made it', async () => {
    const body = await json<{ images: { key: string; decision: string; decided_by: string | null; decided_by_profile: string | null }[] }>(
      await app.request('/api/images/catalog/'),
    );
    const byKey = Object.fromEntries(body.images.map((i) => [i.key, i]));
    expect(byKey['filtered-low']).toMatchObject({ decision: 'set_aside', decided_by: 'score_forecast' });
    expect(byKey['filtered-a']).toMatchObject({ decision: 'set_aside', decided_by: 'culling_profile', decided_by_profile: 'Default culling profile' });
    expect(byKey['passed-b']).toMatchObject({ decision: 'kept', decided_by: 'fixer' });
    expect(byKey['filtered-send']).toMatchObject({ decision: 'not_checked', decided_by: null });
  });
});

describe('Photos set aside by a local signal', () => {
  const signalVerdict = (imageKey: string, signalKey: string, pipelineSettingVersion = 1): CullVerdictInput => ({
    imageKey,
    verdict: 'filtered',
    filteredBy: null,
    filteredByStageKey: null,
    filteredBySignal: signalKey,
    cullingProfileVerdict: null,
    sentByHand: false,
    pendingStages: [],
    pendingReason: '',
    scoreForecastOff: true,
    scoreForecastP8: null,
    pipelineSettingVersion,
    stageVersionIds: [],
    runId: null,
  });

  beforeEach(() => {
    fx.addImages('signal-sharp', 'signal-eyes', 'signal-yaw');
    seedVerdict(fx, signalVerdict('signal-sharp', 'sharpness@v1'));
    seedVerdict(fx, signalVerdict('signal-eyes', 'eye state@v1'));
    seedVerdict(fx, signalVerdict('signal-yaw', 'faces+pose@v1'));
  });

  it('reads who set it aside: the signal and its cut, not a culling profile', async () => {
    const detail = await json<{
      filtered_by: string | null;
      filtered_by_signal: string | null;
      decision: string;
      decided_by: string | null;
      decided_by_profile: string | null;
      decided_by_signal: string | null;
      decided_by_signal_threshold: number | null;
      criterion: unknown;
    }>(await app.request('/api/cull/photos/signal-sharp'));
    expect(detail).toMatchObject({
      filtered_by: null,
      filtered_by_signal: 'sharpness@v1',
      decision: 'set_aside',
      decided_by: 'signal',
      decided_by_profile: null,
      decided_by_signal: 'sharpness',
      decided_by_signal_threshold: 10,
      criterion: null,
    });
  });

  it('gives each signal its own cut', async () => {
    const eyes = await json<{ decided_by_signal: string; decided_by_signal_threshold: number }>(
      await app.request('/api/cull/photos/signal-eyes'),
    );
    const yaw = await json<{ decided_by_signal: string; decided_by_signal_threshold: number }>(
      await app.request('/api/cull/photos/signal-yaw'),
    );
    expect(eyes).toMatchObject({ decided_by_signal: 'eye state', decided_by_signal_threshold: 0.5 });
    expect(yaw).toMatchObject({ decided_by_signal: 'faces+pose', decided_by_signal_threshold: 30 });
  });

  it('shows the same signal decision on the catalog row', async () => {
    const body = await json<{
      images: {
        key: string;
        decision: string;
        decided_by: string | null;
        decided_by_profile: string | null;
        decided_by_signal: string | null;
        decided_by_signal_threshold: number | null;
      }[];
    }>(await app.request('/api/images/catalog/'));
    const byKey = Object.fromEntries(body.images.map((i) => [i.key, i]));
    expect(byKey['signal-sharp']).toMatchObject({
      decision: 'set_aside',
      decided_by: 'signal',
      decided_by_profile: null,
      decided_by_signal: 'sharpness',
      decided_by_signal_threshold: 10,
    });
    expect(byKey['filtered-a']).toMatchObject({ decided_by: 'culling_profile', decided_by_signal: null });
  });

  it('filters by why=signal, apart from the System One stages', async () => {
    const keys = async (qs: string) =>
      (
        await json<{ images: { key: string }[] }>(await app.request(`/api/images/catalog/?${qs}`))
      ).images.map((i) => i.key).sort();
    expect(await keys('why=signal')).toEqual(['signal-eyes', 'signal-sharp', 'signal-yaw']);
    expect(await keys('why=culling_profile')).toEqual(['filtered-a']);
  });

  it('keeps your own decision over the signal', async () => {
    await post('/api/cull/photos/keep', ['signal-sharp']);
    const detail = await json<{ decision: string; decided_by: string; decided_by_signal: string | null }>(
      await app.request('/api/cull/photos/signal-sharp'),
    );
    expect(detail).toMatchObject({ decision: 'kept', decided_by: 'you', decided_by_signal: null });
  });
});

describe('POST /api/cull/photos/{image_key}/actions', () => {
  it('stores answered_verdict on agrees_with_filter', async () => {
    const res = await app.request('/api/cull/photos/filtered-a/actions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'agrees_with_filter' }),
    });
    expect(res.status).toBe(200);
    const db = new Database(fx.dbPath);
    expect(listCullUserActions(db, 'filtered-a').at(-1)).toMatchObject({
      action: 'agrees_with_filter',
      answered_verdict: 'filtered',
    });
    db.close();
  });
});

describe('DELETE /api/cull/photos/{image_key}/actions/{action}', () => {
  it('withdraws should_have_been_filtered and leaves other actions', async () => {
    const db = new Database(fx.dbPath);
    recordCullUserAction(db, 'passed-b', 'should_have_been_filtered');
    recordCullUserAction(db, 'passed-b', 'should_have_been_filtered');
    recordCullUserAction(db, 'filtered-a', 'should_have_been_filtered');
    db.close();

    const res = await app.request('/api/cull/photos/passed-b/actions/should_have_been_filtered', { method: 'DELETE' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, removed: 2 });

    const after = new Database(fx.dbPath);
    expect(listCullUserActions(after, 'passed-b').filter((a) => a.action === 'should_have_been_filtered')).toEqual([]);
    expect(listCullUserActions(after, 'filtered-a').map((a) => a.action)).toContain('should_have_been_filtered');
    after.close();
  });

  it('refuses to withdraw other actions', async () => {
    const res = await app.request('/api/cull/photos/passed-b/actions/sent_by_hand', { method: 'DELETE' });
    expect(res.status).toBe(422);
  });
});

describe('GET /api/cull/photos/{image_key}', () => {
  it('returns detail for passed photos on the cull catalog', async () => {
    const res = await app.request('/api/cull/photos/passed-b');
    expect(res.status).toBe(200);
    const body = await json<{ verdict: string }>(res);
    expect(body.verdict).toBe('passed');
  });

  it("lists the Score forecast per question, named by its perspective, an excused one as not applying", async () => {
    const db = new Database(fx.dbPath);
    saveForecastQuestions(db, [
      ...factoryForecastQuestions(db).filter((q) => q.id === 'framing' || q.id === 'compositional-cleanliness'),
      {
        id: 'own',
        name: 'My own question',
        perspective_slug: null,
        instructions: 'Is it good?',
        levels: Array.from({ length: 10 }, (_, i) => `level ${i + 1}`),
        optional: false,
        applies: null,
      },
    ]);
    syncCurrentStages(db, { culling_profile: 'culling-model', score_forecast: 'forecast-model' });
    const pipe = getCurrentPipelineSetting(db);
    const stage = readCurrentStages(db).stages.find((s) => s.kind === 'score_forecast')!;
    const tenth = (i: number) => Array.from({ length: 10 }, (_, k) => (k === i ? 1 : 0));
    upsertStageAnswer(db, {
      imageKey: 'filtered-low',
      stageVersionId: stage.versionId,
      answers: { 'framing-excusal': [0.9, 0.1], framing: tenth(9), 'compositional-cleanliness': tenth(8), own: tenth(2) },
      verdict: 'filtered',
      decision: {},
      pipelineSettingVersion: pipe.version,
      source: 'job',
      runId: 1,
    });
    db.close();
    const body = await json<{ score_forecast: unknown[] }>(await app.request('/api/cull/photos/filtered-low'));
    expect(body.score_forecast).toEqual([
      { name: 'Framing', p8: null, excused: true },
      { name: 'Compositional-Cleanliness', p8: 1, excused: false },
      { name: 'My own question', p8: 0, excused: false },
    ]);
  });

  type Readings = { profile: { level_sets: { dimensions: { slug: string; levels: { level: number }[] }[] }[] }; score_forecast: unknown[] };

  it('a photo culling never checked shows no profile readings', async () => {
    fx.addImages('never-checked');
    const body = await json<Readings>(await app.request('/api/cull/photos/never-checked'));
    expect(body.profile.level_sets).toEqual([]);
    expect(body.score_forecast).toEqual([]);
  });

  it('after a culling question is edited, a photo shows the readings it was decided under', async () => {
    seedFailingProfileAnswers(fx, 'filtered-a', 1);
    const db = new Database(fx.dbPath);
    const decidedWith = readCurrentStages(db).stages.find((s) => s.stageKey === 'culling_profile:default:7')!.versionId;
    upsertCullVerdict(db, { ...filteredBase('filtered-a', 0.25, 'culling_profile'), stageVersionIds: [decidedWith] });
    const profile = getCullProfile(db, 'default')!;
    const dims = profile.definition.dimensions.map((d) =>
      d.slug === 'immediate-impact' ? { ...d, question: `${d.question} Edited.` } : d,
    );
    saveProfileDefinition(db, 'default', { ...profile.definition, dimensions: dims }, profile.rule);
    expect(readCurrentStages(db).stages.find((s) => s.stageKey === 'culling_profile:default:7')!.versionId).not.toBe(decidedWith);
    db.close();

    const body = await json<Readings>(await app.request('/api/cull/photos/filtered-a'));
    const levels = body.profile.level_sets.find((s) => s.dimensions.length > 0)!.dimensions.map((d) => d.levels[0]?.level);
    expect(levels).toEqual([2, 2, 2, 2]);
  });

  it('a question with no stored answer reads as not answered, not as level 0', async () => {
    const body = await json<Readings>(await app.request('/api/cull/photos/passed-b'));
    for (const set of body.profile.level_sets) for (const d of set.dimensions) expect(d.levels).toEqual([]);
  });

  type QualityBody = {
    quality: {
      bucket: string | null;
      score: number;
      sharpness: string;
      duplicate_rank: number | null;
      duplicate_group_size: number | null;
      reasons: string[];
      flags: { blurred: boolean; soft: boolean; highlights: boolean; closedEyes: boolean };
    } | null;
  };

  it('carries the Cull quality outcome and the reasons behind it', async () => {
    fx.exec(
      `INSERT INTO cull_quality_results
         (image_key, run_id, bucket, flags_json, sharpness_score, score, rating, label, keywords_json,
          reasons_json, computed_at)
       VALUES (?, 1, 'selected', '{"blurred":false,"soft":false,"highlights":false,"closedEyes":false}',
               3, 95.6, 5, 'Green', '["selected"]', '["score 95.6: sharpness 100, exposure 100, color 41.0","selected: rank 8/38, top 25.0% target (10 of 38 eligible)"]', '2026-01-01T00:00:00Z')`,
      'passed-b',
    );
    const body = await json<QualityBody>(await app.request('/api/cull/photos/passed-b'));
    expect(body.quality).toMatchObject({
      bucket: 'selected',
      score: 95.6,
      sharpness: 'sharp',
      flags: { blurred: false, soft: false, highlights: false, closedEyes: false },
    });
    expect(body.quality!.reasons).toEqual([
      'score 95.6: sharpness 100, exposure 100, color 41.0',
      'selected: rank 8/38, top 25.0% target (10 of 38 eligible)',
    ]);
  });

  it('reads quality as null for a photo Cull never checked', async () => {
    const body = await json<QualityBody>(await app.request('/api/cull/photos/filtered-a'));
    expect(body.quality).toBeNull();
  });
});

describe('cull review GETs never touch stage versions', () => {
  function stageVersionsSnapshot(): { rows: number; current: number } {
    const db = new Database(fx.dbPath, { readonly: true });
    const rows = (db.prepare('SELECT COUNT(*) AS n FROM cull_stage_versions').get() as { n: number }).n;
    const current = (db.prepare('SELECT COUNT(*) AS n FROM cull_stage_versions WHERE is_current = 1').get() as { n: number }).n;
    db.close();
    return { rows, current };
  }

  it('leaves cull_stage_versions row count and is_current unchanged', async () => {
    const db = new Database(fx.dbPath);
    syncCurrentStages(db, { culling_profile: 'culling-model', score_forecast: 'forecast-model' });
    db.close();
    const before = stageVersionsSnapshot();
    expect(before.rows).toBeGreaterThan(0);
    expect((await app.request('/api/cull/photos/')).status).toBe(200);
    expect((await app.request('/api/cull/photos/filtered-a')).status).toBe(200);
    expect(stageVersionsSnapshot()).toEqual(before);
  });

  it('reads the current version a profile save made, without writing', async () => {
    const db = new Database(fx.dbPath);
    const profile = getCullProfile(db, 'default')!;
    const dims = profile.definition.dimensions.map((d) =>
      d.slug === 'immediate-impact' ? { ...d, name: 'Immediate Impact Renamed' } : d,
    );
    saveProfileDefinition(db, 'default', { ...profile.definition, dimensions: dims }, profile.rule);
    db.close();
    const before = stageVersionsSnapshot();
    const body = await json<{
      data: { profile: { level_sets: { dimensions: { slug: string; name: string }[] }[] } }[];
    }>(await app.request('/api/cull/photos/'));
    const dim = body.data[0]!.profile.level_sets[0]?.dimensions.find((d) => d.slug === 'immediate-impact');
    expect(dim?.name).toBe('Immediate Impact Renamed');
    expect(stageVersionsSnapshot()).toEqual(before);
  });
});

describe('cull catalog filter', () => {
  it('includes passed verdict, excludes filtered', async () => {
    const res = await app.request('/api/images/catalog/?cull_catalog=true');
    expect(res.status).toBe(200);
    const body = await json<{ images: { key: string }[] }>(res);
    const keys = body.images.map((i) => i.key);
    expect(keys).toContain('passed-b');
    expect(keys).not.toContain('filtered-a');
  });
});

describe('the culling verdict in the API contract', () => {
  it('is one of filtered, passed, pending or none', async () => {
    const doc = await json<{ components: { schemas: Record<string, { properties: Record<string, { enum?: string[] }> }> } }>(
      await app.request('/apidoc/openapi.json'),
    );
    expect(doc.components.schemas['CullReviewDetail']!.properties['verdict']!.enum).toEqual(['filtered', 'passed', 'pending', 'none']);
  });
});
