/**
 * How far a run is, as its page, Activity and the header read it: what is still to do,
 * whatever the run asked for.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LibraryFixture } from './helpers/library-fixture.js';
import { openLibraryDb, type Db } from '../src/db/connection.js';
import { createJob, getJob, initJobsDb, updateJobStatus } from '../src/db/jobs/jobs.js';
import { recordCullUserAction } from '../src/db/library/cull-user-actions.js';
import { getPerspectiveBySlug } from '../src/db/library/scores.js';
import { JobRunner } from '../src/jobs/runner.js';
import { noteRunPhotos } from '../src/jobs/handlers/run-scope.js';
import { buildRunView } from '../src/runs/run-view.js';
import { computePromptVersion } from '../src/vision/scoring-service.js';

let fx: LibraryFixture;
let dir: string;
let jobs: Db;
let lib: Db;
let runner: JobRunner;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-run-progress-'));
  fx = new LibraryFixture().seedFactoryDefaults();
  jobs = initJobsDb(join(dir, 'visualizer.db'));
  runner = new JobRunner(jobs);
  lib = openLibraryDb(fx.dbPath);
});

afterEach(() => {
  lib.close();
  jobs.close();
  fx.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

const KEYS = ['a', 'b', 'c'];
const SLUGS = ['light', 'mood'];

/** Photos a, b and c, each already scored under both perspectives at their current rubric. */
function scoredPhotos(): void {
  fx.addImages(...KEYS).addPerspectives(...SLUGS.map((slug) => ({ slug })));
  const check = openLibraryDb(fx.dbPath);
  const versions = SLUGS.map((s) => [s, computePromptVersion(getPerspectiveBySlug(check, s)!)] as const);
  check.close();
  fx.addScores(
    ...KEYS.flatMap((image_key) =>
      versions.map(([perspective_slug, prompt_version]) => ({ image_key, perspective_slug, prompt_version, score: 6 })),
    ),
  );
}

function described(...keys: string[]): void {
  for (const k of keys) {
    fx.exec(
      `INSERT INTO image_descriptions (image_key, image_type, summary, described_at) VALUES (?, 'catalog', 'x', ?)`,
      k,
      '2026-01-01T00:00:00+00:00',
    );
  }
}

/** A run over `keys` that chose its photos, in `status`, with `checkpoint` as its resume state. */
function run(
  type: string,
  metadata: Record<string, unknown>,
  status: 'running' | 'paused' | 'cancelled' | 'completed',
  checkpoint?: Record<string, unknown>,
): string {
  const id = createJob(jobs, type, { image_keys: KEYS, perspective_slugs: SLUGS, run_decides: false, ...metadata });
  noteRunPhotos(runner, id, lib, KEYS);
  if (checkpoint) runner.persistCheckpoint(id, checkpoint);
  updateJobStatus(jobs, id, status);
  return id;
}

const view = (id: string, detail = true) => buildRunView(getJob(jobs, id)!, { libraryDb: lib, detail });

describe('a run that scores every photo again', () => {
  it('counts the photos it has not scored again yet as still to do while stopped, and none once it finished', () => {
    scoredPhotos();
    const checkpoint = {
      job_type: 'batch_score',
      fingerprint: 'f',
      processed_triplets: ['a|catalog|light', 'a|catalog|mood', 'b|catalog|light'],
    };
    const stopped = run('batch_score', { force: true }, 'cancelled', checkpoint);
    expect(view(stopped).summary).toMatchObject({ photos: 3, to_do: 2 });

    const finished = run('batch_score', { force: true }, 'completed');
    expect(view(finished).summary).toMatchObject({ photos: 3, to_do: 0 });
  });

  it('as part of describe and score, counts its score stage from the start: a paused run has every photo to do', () => {
    scoredPhotos();
    described(...KEYS);
    const paused = run('batch_analyze', { force_score: true }, 'paused', {
      job_type: 'batch_analyze',
      stage: 'score',
      describe: {},
      score: { fingerprint: 'f', processed_triplets: ['c|catalog|light', 'c|catalog|mood'] },
    });
    expect(view(paused).summary).toMatchObject({ photos: 3, to_do: 2 });

    const notStarted = run('batch_analyze', { force_score: true }, 'paused', {
      job_type: 'batch_analyze',
      stage: 'describe',
      describe: {},
      score: {},
    });
    expect(view(notStarted).summary).toMatchObject({ photos: 3, to_do: 3 });
  });

  it('without asking to score again, a photo already scored is done', () => {
    scoredPhotos();
    const id = run('batch_score', {}, 'cancelled');
    expect(view(id).summary).toMatchObject({ photos: 3, to_do: 0 });
  });
});

describe('a run that sets photos aside, then describes the ones it keeps', () => {
  it('counts the kept photos it has not described yet among still to do, and says how many of them it kept', () => {
    fx.addImages(...KEYS);
    recordCullUserAction(lib, 'a', 'sent_by_hand');
    recordCullUserAction(lib, 'b', 'set_aside_by_hand');
    const id = run('batch_describe', { run_decides: true }, 'running');
    expect(view(id).summary).toEqual({ photos: 3, checked: 3, kept: 1, set_aside: 1, to_do: 2, kept_to_do: 1 });
  });
});

describe('the runs list', () => {
  it('says how many photos a finished re-decide left to do', () => {
    fx.addImages(...KEYS);
    recordCullUserAction(lib, 'a', 'sent_by_hand');
    recordCullUserAction(lib, 'b', 'set_aside_by_hand');
    const id = run('batch_redecide_cull_verdicts_from_stored_answers', {}, 'completed');
    expect(view(id, false).summary).toMatchObject({ kept: 1, set_aside: 1, to_do: 1 });
  });

  it('leaves what a finished describe run left to do to its own page', () => {
    fx.addImages(...KEYS);
    const id = run('batch_describe', {}, 'completed');
    expect(view(id, false).summary).toMatchObject({ to_do: null, kept_to_do: null });
    expect(view(id).summary).toMatchObject({ to_do: 3 });
  });
});