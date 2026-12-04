/**
 * The catalog cache check every photo job runs first — real stages, CLIP stubbed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { stringify as stringifyYaml } from 'yaml';
import { makeFakeCatalog, type CatalogFile } from './helpers/fake-catalog.js';
import { LibraryFixture } from './helpers/library-fixture.js';
import { openLibraryDb, type Db } from '../src/db/connection.js';
import { syncCatalog } from '../src/lightroom/catalog-sync.js';
import { createJob, getJob, initJobsDb } from '../src/db/jobs/jobs.js';
import { JobRunner } from '../src/jobs/runner.js';
import { releaseWaitingJobs, tick } from '../src/jobs/processor.js';
import { ensureCatalogCache } from '../src/jobs/handlers/catalog-cache.js';
import { TAKEN_IN_LAST_DAYS_META_KEY } from '../src/jobs/handlers/common.js';
import { RUN_PHOTO_COUNT_META_KEY } from '../src/jobs/handlers/run-scope.js';
import { readAiWait } from '../src/jobs/interruption.js';
import { JOB_TYPES_BY_NAME } from '../src/jobs/registry.js';
import {
  CHANGED_SINCE_RANKING_META_KEY,
  markChangedSinceRanking,
} from '../src/db/library/ranking-stale.js';
import { libraryWrite } from '../src/db/library/write.js';
import { FIRST_CATALOG_IMPORT_META_KEY, markCatalogReadCompleted } from '../src/db/library/bootstrap.js';
import { buildRunView, runPreparation } from '../src/runs/run-view.js';

vi.unmock('../src/jobs/handlers/catalog-cache.js');

const enc = vi.hoisted(() => ({ modelLoadFails: false, encoded: 0 }));

vi.mock('../src/imaging/clip-embed.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/imaging/clip-embed.js')>();
  return {
    ...actual,
    loadClipModel: async (): Promise<void> => {
      if (enc.modelLoadFails) throw new Error(actual.CLIP_MODEL_DOWNLOAD_FAILED_MESSAGE);
    },
    encodeImages: async (paths: string[]): Promise<Float32Array[]> =>
      paths.map(() => {
        enc.encoded += 1;
        return new Float32Array(512).fill(1);
      }),
  };
});

let fx: LibraryFixture;
let dir: string;
let photoDir: string;
let lrcatPath: string;
let jobsDbPath: string;

function withJobsDb<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const db = initJobsDb(jobsDbPath);
  return fn(db).finally(() => db.close());
}

async function withLibraryAsync<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const db = openLibraryDb(fx.dbPath);
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}

async function seedCatalog(names: string[]): Promise<void> {
  const files: CatalogFile[] = names.map((baseName, i) => ({
    id: i + 1,
    baseName,
    captureTime: `2024-06-01T1${i}:00:00`,
  }));
  rmSync(lrcatPath, { force: true });
  makeFakeCatalog(lrcatPath, files, { rootPath: `${dir}/` });
  for (const name of names) {
    if (existsSync(join(photoDir, `${name}.jpg`))) continue;
    await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 10, g: 20, b: 30 } } })
      .jpeg()
      .toFile(join(photoDir, `${name}.jpg`));
  }
}

/** Start a job row and run the check in it, the way the processor does. */
async function check(jobType = 'batch_cull_photos_before_scoring') {
  return withJobsDb(async (db) => {
    const runner = new JobRunner(db);
    const jobId = createJob(db, jobType, {});
    runner.startJob(jobId, jobType);
    const ready = await ensureCatalogCache(runner, jobId, jobType);
    if (ready) runner.updateProgress(jobId, 0, 'own work starts');
    const job = getJob(db, jobId)!;
    return { ready, job, messages: job.logs.map((l) => l.message) };
  });
}

const countOf = (table: string): number =>
  Number(fx.query<{ c: number }>(`SELECT COUNT(*) AS c FROM ${table}`)[0]!.c);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lt-cache-check-'));
  photoDir = join(dir, '2024');
  mkdirSync(photoDir);
  jobsDbPath = join(dir, 'visualizer.db');
  lrcatPath = join(dir, 'catalog.lrcat');
  const cfgPath = join(dir, 'config.yaml');
  fx = new LibraryFixture().activate();
  enc.modelLoadFails = false;
  enc.encoded = 0;
  process.env.DATABASE_PATH = jobsDbPath;
  writeFileSync(
    cfgPath,
    stringifyYaml({ catalog_path: lrcatPath, vision_cache_dir: join(dir, 'vision') }),
  );
  process.env.LT_CONFIG_YAML = cfgPath;
});

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.DATABASE_PATH;
  delete process.env.LT_CONFIG_YAML;
  fx.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

describe('the catalog cache check', () => {
  it('builds a missing cache before the job and logs it', async () => {
    await seedCatalog(['shot-a', 'shot-b']);

    const { ready, messages } = await check();

    expect(ready).toBe(true);
    expect(countOf('images')).toBe(2);
    expect(countOf('image_clip_embeddings')).toBe(2);
    expect(countOf('vision_cache')).toBe(2);
    expect(messages).toContain(
      '[cache] checking the catalog cache before batch_cull_photos_before_scoring',
    );
    expect(messages).toContain(
      '[cache] cache built: added=2 stale=0 embedded=2 skipped=0 failed=0',
    );
    expect(messages).toContain('[cache] stage=stack status=start');
  });

  it('starts the job after the check on the bar', async () => {
    await seedCatalog(['shot-a']);

    const { job } = await check();

    expect(job.progress).toBe(20);
  });

  it('finds an unchanged cache up to date without ranking again', async () => {
    await seedCatalog(['shot-a', 'shot-b']);
    await check();
    enc.encoded = 0;

    const { ready, messages } = await check();

    expect(ready).toBe(true);
    expect(enc.encoded).toBe(0);
    expect(messages).toContain('[cache] cache up to date');
    expect(messages.some((m) => m.includes('stage=stack'))).toBe(false);
  });

  it('recomputes stacks when an earlier sync left the changed-since-ranking mark', async () => {
    await seedCatalog(['shot-a', 'shot-b']);
    await check();
    enc.encoded = 0;
    fx.withDb((db) => {
      libraryWrite(db, () => markChangedSinceRanking(db));
    });

    const { messages } = await check();

    expect(messages.some((m) => m.includes('[cache] stage=stack status=start'))).toBe(true);
    expect(messages.some((m) => m.includes('[cache] stage=similarity status=start'))).toBe(true);
    const mark = fx.query<{ value: string }>(
      `SELECT value FROM library_meta WHERE key = '${CHANGED_SINCE_RANKING_META_KEY}'`,
    );
    expect(mark).toHaveLength(0);
  });

  it('leaves the changed-since-ranking mark when stack detection fails', async () => {
    await seedCatalog(['shot-a']);
    await check();
    fx.withDb((db) => {
      libraryWrite(db, () => markChangedSinceRanking(db));
    });

    await withLibraryAsync(async (db) => {
      await withJobsDb(async (jobsDb) => {
        const runner = new JobRunner(jobsDb);
        const jobId = createJob(jobsDb, 'batch_cull_photos_before_scoring', {
          delta_ms: 'nonsense',
        });
        runner.startJob(jobId, 'batch_cull_photos_before_scoring');
        const { runStackDetectPass } = await import('../src/jobs/handlers/stacks.js');
        const { OWN_JOB } = await import('../src/jobs/handlers/common.js');
        const result = await runStackDetectPass(
          runner,
          jobId,
          { delta_ms: 'nonsense' },
          db,
          OWN_JOB,
        );
        expect(result).toBeNull();
        expect(getJob(jobsDb, jobId)!.status).toBe('failed');
      });
    });

    expect(
      fx.query(`SELECT 1 FROM library_meta WHERE key = '${CHANGED_SINCE_RANKING_META_KEY}'`),
    ).toHaveLength(1);
  });

  it('leaves the changed-since-ranking mark when similarity detection fails', async () => {
    await seedCatalog(['shot-a']);
    await check();
    fx.withDb((db) => {
      libraryWrite(db, () => markChangedSinceRanking(db));
    });
    await seedCatalog(['shot-a', 'shot-b']);

    const clip = await import('../src/clip/similarity.js');
    vi.spyOn(clip, 'runClipSimilarForSeed').mockImplementation(() => {
      throw new Error('simulated similarity failure');
    });

    const { ready } = await check();
    expect(ready).toBe(false);
    expect(
      fx.query(`SELECT 1 FROM library_meta WHERE key = '${CHANGED_SINCE_RANKING_META_KEY}'`),
    ).toHaveLength(1);
  });

  it('recomputes stacks after a standalone sync found a photo newly gone', async () => {
    await seedCatalog(['shot-a', 'shot-b']);
    await check();
    enc.encoded = 0;

    // A standalone sync (no ranking after it) with one photo removed: it marks the
    // row gone and leaves the changed-since-ranking mark set.
    await seedCatalog(['shot-a']);
    const standalone = await withLibraryAsync((db) => syncCatalog(lrcatPath, db));
    expect(standalone.result.newly_gone).toBe(1);
    expect(fx.query(`SELECT 1 FROM library_meta WHERE key = '${CHANGED_SINCE_RANKING_META_KEY}'`))
      .toHaveLength(1);

    // The next job's own sync finds nothing new, but the mark still forces a recompute.
    const { messages } = await check();

    expect(messages.some((m) => m.includes('[cache] stage=stack status=start'))).toBe(true);
    expect(fx.query(`SELECT 1 FROM library_meta WHERE key = '${CHANGED_SINCE_RANKING_META_KEY}'`))
      .toHaveLength(0);
  });

  it('builds what a photo added in Lightroom is missing', async () => {
    await seedCatalog(['shot-a']);
    await check();
    await seedCatalog(['shot-a', 'shot-b']);

    const { messages } = await check();

    expect(countOf('image_clip_embeddings')).toBe(2);
    expect(messages).toContain(
      '[cache] cache built: added=1 stale=0 embedded=1 skipped=0 failed=0',
    );
  });

  it('ranks similarity for the photo a sync added, not the whole catalog', async () => {
    await seedCatalog(['shot-a', 'shot-b']);
    await check();
    await seedCatalog(['shot-a', 'shot-b', 'shot-c']);

    const { messages } = await check();

    const start = messages.find((m) => m.includes('stage=find_similar_photos'));
    expect(start).toContain('scope=new');
    expect(start).toContain('embedded_catalog_images=3, seeds=1');
    expect(countOf('catalog_similarity_seeded')).toBe(3);
  });

  it('fails the job when the cache cannot be built', async () => {
    await seedCatalog(['shot-a']);
    enc.modelLoadFails = true;

    const { ready, job } = await check();

    expect(ready).toBe(false);
    expect(job.status).toBe('failed');
    expect(job.error).toBe(
      'Could not download the image model (about 350 MB) from huggingface.co. Check the internet connection and retry.',
    );
  });

  it('keeps the job from running when the check fails', async () => {
    await seedCatalog(['shot-a']);
    enc.modelLoadFails = true;

    const job = await withJobsDb(async (db) => {
      const jobId = createJob(db, 'batch_frame_substance', {});
      await tick(db, new JobRunner(db));
      return getJob(db, jobId)!;
    });

    expect(job.status).toBe('failed');
    const own = job.logs
      .map((l) => l.message)
      .filter((m) => !m.startsWith('[cache]') && !m.startsWith('Job ') && m !== job.error);
    expect(own).toEqual([]);
  });
});

/** What the archive's preparation records once its sync has read every file. */
const markFilesRead = (): void => fx.withDb((db) => libraryWrite(db, () => markCatalogReadCompleted(db)));

async function checkWithPreparationQueued(metadata: Record<string, unknown>) {
  return withJobsDb(async (db) => {
    createJob(db, 'catalog_cache_build', {});
    const runner = new JobRunner(db);
    const jobId = createJob(db, 'batch_describe', metadata);
    runner.startJob(jobId, 'batch_describe');
    const ready = await ensureCatalogCache(runner, jobId, 'batch_describe', metadata);
    const job = getJob(db, jobId)!;
    return { ready, jobId, job, messages: job.logs.map((l) => l.message) };
  });
}

describe("a run while the archive's first preparation waits behind it", () => {
  it('prepares only its own photos, and leaves bursts to the archive', async () => {
    await seedCatalog(['shot-a', 'shot-b', 'shot-c']);
    await withLibraryAsync((db) => syncCatalog(lrcatPath, db));
    markFilesRead();
    const [first] = fx.query<{ key: string }>('SELECT key FROM images ORDER BY key LIMIT 1');

    const { ready, messages } = await checkWithPreparationQueued({ image_keys: [first!.key] });

    expect(ready).toBe(true);
    expect(enc.encoded).toBe(1);
    expect(fx.query('SELECT image_key FROM image_clip_embeddings')).toEqual([{ image_key: first!.key }]);
    expect(messages).toContain("[cache] the archive is still being prepared: preparing this run's photos first");
    expect(messages).not.toContain('[cache] stage=stack status=start');
  });

  it("counts how many of the run's photos, and of the archive, are prepared", async () => {
    await seedCatalog(['shot-a', 'shot-b', 'shot-c']);
    await withLibraryAsync((db) => syncCatalog(lrcatPath, db));
    markFilesRead();
    const [first] = fx.query<{ key: string }>('SELECT key FROM images ORDER BY key LIMIT 1');
    const metadata = { image_keys: [first!.key] };
    await checkWithPreparationQueued(metadata);

    expect(fx.withDb((db) => runPreparation(db, { metadata }))).toEqual({
      prepared: 1,
      photos: 1,
      archive_prepared: 1,
      archive_photos: 3,
      reading: false,
    });
    fx.exec(`INSERT INTO library_meta (key, value) VALUES ('${FIRST_CATALOG_IMPORT_META_KEY}', '2026-01-01T00:00:00Z')`);
    expect(fx.withDb((db) => runPreparation(db, { metadata }))).toBeNull();
  });

  it('says its counts are the photos found so far until a sync has read the whole catalog', async () => {
    await seedCatalog(['shot-a', 'shot-b', 'shot-c']);
    await withLibraryAsync((db) => syncCatalog(lrcatPath, db));
    const metadata = {};
    expect(fx.withDb((db) => runPreparation(db, { metadata }))).toMatchObject({ archive_photos: 3, reading: true });

    await check();

    expect(fx.withDb((db) => runPreparation(db, { metadata }))).toMatchObject({ archive_photos: 3, reading: false });
  });

  it('checks the whole catalog as before when no archive preparation is queued', async () => {
    await seedCatalog(['shot-a', 'shot-b']);

    const { messages } = await check();

    expect(countOf('image_clip_embeddings')).toBe(2);
    expect(messages).toContain('[cache] stage=stack status=start');
  });
});

describe("a run started while Fixer is still reading the archive's files", () => {
  /** A first preparation that has found the photos so far, and has not read every file yet. */
  async function foundSoFar(names: string[]): Promise<void> {
    await seedCatalog(names);
    await withLibraryAsync((db) => syncCatalog(lrcatPath, db));
  }

  const takenToday = (): void => fx.exec("UPDATE images SET date_taken = strftime('%Y-%m-%dT%H:%M:%S', 'now')");

  it('waits for the reading to finish before it records its photos', async () => {
    await foundSoFar(['shot-a', 'shot-b']);

    const { ready, job } = await checkWithPreparationQueued({});

    expect(ready).toBe(false);
    expect(job.status).toBe('waiting');
    expect(readAiWait(job.metadata)).toMatchObject({ reason: 'reading' });
    expect(job.logs.map((l) => l.message)).toContain('Waiting for Fixer to finish reading your files');
    expect(enc.encoded).toBe(0);
  });

  it('is queued again as soon as a sync has read every file, and then starts', async () => {
    await foundSoFar(['shot-a', 'shot-b']);
    const { jobId } = await checkWithPreparationQueued({});

    await withJobsDb(async (db) => {
      const runner = new JobRunner(db);
      const sync = createJob(db, 'catalog_sync', {});
      runner.startJob(sync, 'catalog_sync');
      await JOB_TYPES_BY_NAME.get('catalog_sync')!.handler(runner, sync, {});
      expect(getJob(db, jobId)!.status).toBe('pending');
      expect(readAiWait(getJob(db, jobId)!.metadata)).toBeNull();

      runner.startJob(jobId, 'batch_describe');
      expect(await ensureCatalogCache(runner, jobId, 'batch_describe', {})).toBe(true);
    });
  });

  it('stays waiting when the reading stops on a problem, rather than starting with part of its photos', async () => {
    await foundSoFar(['shot-a', 'shot-b']);
    rmSync(lrcatPath);

    const { ready, jobId, job } = await withJobsDb(async (db) => {
      const runner = new JobRunner(db);
      const id = createJob(db, 'batch_describe', {});
      runner.startJob(id, 'batch_describe');
      return { ready: await ensureCatalogCache(runner, id, 'batch_describe', {}), jobId: id, job: getJob(db, id)! };
    });

    expect(ready).toBe(false);
    expect(job.status).toBe('waiting');
    await withJobsDb(async (db) => {
      expect(await releaseWaitingJobs(db)).toEqual([]);
      markFilesRead();
      expect(await releaseWaitingJobs(db)).toEqual([jobId]);
    });
  });

  it('takes every photo of the last week once the files are read, not only the ones found when it was chosen', async () => {
    await foundSoFar(['shot-a', 'shot-b', 'shot-c']);
    takenToday();
    markFilesRead();
    const keys = fx.query<{ key: string }>('SELECT key FROM images ORDER BY key').map((r) => r.key);
    const metadata: Record<string, unknown> = { image_keys: [keys[0]], [TAKEN_IN_LAST_DAYS_META_KEY]: 7 };

    const { ready, job } = await checkWithPreparationQueued(metadata);

    expect(ready).toBe(true);
    expect([...(metadata['image_keys'] as string[])].sort()).toEqual(keys);
    expect([...(job.metadata!['image_keys'] as string[])].sort()).toEqual(keys);
    expect(job.metadata![TAKEN_IN_LAST_DAYS_META_KEY]).toBeUndefined();
  });

  it('a resumed run keeps the photos it recorded and does not wait', async () => {
    await foundSoFar(['shot-a']);

    const { ready, job } = await checkWithPreparationQueued({ [RUN_PHOTO_COUNT_META_KEY]: 1 });

    expect(ready).toBe(true);
    expect(job.status).toBe('running');
  });

  it('shows a queued run as waiting for the reading, with the photos found so far', async () => {
    await foundSoFar(['shot-a', 'shot-b', 'shot-c']);
    const job = await withJobsDb(async (db) => getJob(db, createJob(db, 'batch_describe', { run_decides: false }))!);

    const view = fx.withDb((db) => buildRunView(job, { libraryDb: db }));
    expect(view.status).toBe('waiting');
    expect(view.wait).toMatchObject({ reason: 'reading', found: 3 });

    markFilesRead();
    expect(fx.withDb((db) => buildRunView(job, { libraryDb: db })).status).toBe('queued');
  });
});
