/**
 * A run started while its culling model is still being prepared on this Mac: it can start, it waits
 * before culling any photo (nothing else runs on a photo before culling), and goes on once the model's
 * preparation is over. The preparation runs beside the job queue, so it never queues behind other work.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import type { Db } from '../src/db/connection.js';
import { createJob, getJob, initJobsDb, updateJobStatus } from '../src/db/jobs/jobs.js';
import { APP_MODEL_INSTALL_JOB_TYPE } from '../src/app-models/install.js';
import { stopRunningConversions } from '../src/jobs/handlers/app-model-install.js';
import { readAiWait } from '../src/jobs/interruption.js';
import { releaseWaitingJobs, tick } from '../src/jobs/processor.js';
import { JOB_TYPES_BY_NAME } from '../src/jobs/registry.js';
import { JobRunner } from '../src/jobs/runner.js';
import { DEFAULT_WORK_REQUEST } from '../src/review-and-start/request.js';
import type { WorkPlan } from '../src/review-and-start/plan.js';
import { LibraryFixture } from './helpers/library-fixture.js';

const FAKE_UV = join(dirname(fileURLToPath(import.meta.url)), 'helpers/fake-uv.mjs');
const CULL_ONLY = 'batch_cull_photos_before_scoring';

let fx: LibraryFixture;
let dir: string;
let db: Db;
const originalUvWrapper = process.env.LT_UV_TEST_WRAPPER;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-cull-wait-'));
  mkdirSync(join(dir, 'models'), { recursive: true });
  writeFileSync(
    join(dir, 'config.yaml'),
    `app_models_dir: ${join(dir, 'models')}\n` +
      'culling_models:\n  culling_profile: {endpoint: this_app, model: sensenova-decision-4b}\n' +
      '  score_forecast: {endpoint: this_app, model: sensenova-decision-4b}\n',
  );
  process.env.LT_CONFIG_YAML = join(dir, 'config.yaml');
  process.env.DATABASE_PATH = join(dir, 'visualizer.db');
  process.env.LT_UV_TEST_WRAPPER = FAKE_UV;
  fx = new LibraryFixture().seedFactoryDefaults().cullingStagesOn().addForecastQuestions().activate();
  db = initJobsDb(join(dir, 'visualizer.db'));
});

afterEach(() => {
  stopRunningConversions();
  db.close();
  delete process.env.LT_CONFIG_YAML;
  delete process.env.DATABASE_PATH;
  delete process.env.LIBRARY_DB;
  if (originalUvWrapper === undefined) delete process.env.LT_UV_TEST_WRAPPER;
  else process.env.LT_UV_TEST_WRAPPER = originalUvWrapper;
  fx.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

const preparingDecideModel = () =>
  createJob(db, APP_MODEL_INSTALL_JOB_TYPE, {
    source: 'sensenova/SenseNova-Decision-4B-GGUF-Q4@017e641316c3999ecac2ffcd88f678a0280994ce',
    name: 'sensenova-decision-4b',
    kind: 'sensenova',
  });

describe('starting while the Decide model is prepared', () => {
  it('Review and start can start: culling waits for the model instead of stopping the run', async () => {
    preparingDecideModel();
    fx.addImage({ key: 'a', filepath: '/P/a.jpg', date_taken: '2026-01-01' });
    const res = await createApp().request('/api/review-and-start/plan', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...DEFAULT_WORK_REQUEST, describe: false, score: false }),
    });
    const plan = (await res.json()) as WorkPlan;
    expect(plan.cull.on).toBe(true);
    expect(plan.cull.readiness.ready).toBe(true);
    expect(plan.cull.readiness.message).toMatch(/waits for sensenova-decision-4b, still being prepared on this Mac/);
    expect(plan.ready).toBe(true);
  });

  it('the run waits before culling any photo, and goes on once the preparation is over', async () => {
    const install = preparingDecideModel();
    fx.addImage({ key: 'a', filepath: '/P/a.jpg', date_taken: '2026-01-01' });
    const runner = new JobRunner(db);
    const jobId = createJob(db, CULL_ONLY, {});
    runner.startJob(jobId, CULL_ONLY);
    await JOB_TYPES_BY_NAME.get(CULL_ONLY)!.handler(runner, jobId, {});

    const waiting = getJob(db, jobId)!;
    expect(waiting.status).toBe('waiting');
    expect(readAiWait(waiting.metadata)).toMatchObject({ reason: 'culling_model', model: 'sensenova-decision-4b' });
    expect(fx.query('SELECT image_key FROM cull_verdicts')).toEqual([]);

    expect(await releaseWaitingJobs(db)).toEqual([]);
    expect(getJob(db, jobId)!.status).toBe('waiting');

    updateJobStatus(db, install, 'completed');
    expect(await releaseWaitingJobs(db)).toEqual([jobId]);
    expect(getJob(db, jobId)!.status).toBe('pending');
  });

  it('the run page says what the run waits for', async () => {
    preparingDecideModel();
    const runner = new JobRunner(db);
    const jobId = createJob(db, CULL_ONLY, {});
    runner.startJob(jobId, CULL_ONLY);
    await JOB_TYPES_BY_NAME.get(CULL_ONLY)!.handler(runner, jobId, {});
    const run = (await (await createApp().request(`/api/runs/${jobId}`)).json()) as {
      status: string;
      wait: { reason: string; model: string };
    };
    expect(run.status).toBe('waiting');
    expect(run.wait).toMatchObject({ reason: 'culling_model', model: 'sensenova-decision-4b' });
  });
});

describe('preparing a model in this app', () => {
  it('runs beside the queue: the work queued after it does not wait for it', async () => {
    const install = createJob(db, APP_MODEL_INSTALL_JOB_TYPE, { source: 'owner/slow', name: 'slow' });
    const next = createJob(db, 'no_such_job_type', {});
    await tick(db, new JobRunner(db), { awaitBeside: false });
    expect(getJob(db, next)!.status).toBe('failed');
    expect(getJob(db, install)!.status).toBe('running');

    stopRunningConversions();
    await vi.waitFor(() => expect(getJob(db, install)!.status).not.toBe('running'), { timeout: 5000 });
  });
});
