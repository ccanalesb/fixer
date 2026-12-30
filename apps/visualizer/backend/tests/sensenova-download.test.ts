/**
 * Installing a SenseNova GGUF model: the `app_model_install` job downloads its two GGUF files from
 * Hugging Face (a local server here stands in for it), checks their size and SHA-256, writes
 * `model.json` and moves the model into place; a folder source links or copies the two files. A
 * folder of ONNX files and a Hugging Face model without GGUF files still go to the ONNX converter.
 */
import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Db } from '../src/db/connection.js';
import { getJob, initJobsDb } from '../src/db/jobs/jobs.js';
import { JobRunner } from '../src/jobs/runner.js';
import { tick } from '../src/jobs/processor.js';
import { transitionCancel } from '../src/jobs/transitions.js';
import { APP_MODEL_INSTALL_JOB_TYPE, addAppModel, listAppModels } from '../src/app-models/install.js';
import { installedModels } from '../src/app-models/files.js';

const FAKE_UV = join(dirname(fileURLToPath(import.meta.url)), 'helpers/fake-uv.mjs');
const MODEL_BYTES = Buffer.from('gguf-weights-'.repeat(64));
const MMPROJ_BYTES = Buffer.from('mmproj-'.repeat(32));
const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const REVISION = '0123456789abcdef0123456789abcdef01234567';
const REPO = 'someone/SenseNova-Decision-4B-GGUF-Q4';

let dir: string;
let modelsDir: string;
let db: Db;
let server: Server | null = null;
let files: Record<string, Buffer> = {};
let listing: Record<string, unknown> | null = null;
let listingStatus = 200;
let fileStatus: Record<string, number> = {};
let slow: { release: () => void } | null = null;
const originalHf = process.env.LT_HF_BASE_URL;
const originalConfig = process.env.LT_CONFIG_YAML;
const originalUv = process.env.LT_UV_TEST_WRAPPER;

async function startHf(): Promise<string> {
  server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url!, 'http://x');
    if (url.pathname === `/api/models/${REPO}` || url.pathname.startsWith(`/api/models/${REPO}/revision/`)) {
      res.writeHead(listingStatus, { 'content-type': 'application/json' });
      res.end(JSON.stringify(listing ?? { error: 'nope' }));
      return;
    }
    const prefix = `/${REPO}/resolve/${REVISION}/`;
    if (url.pathname.startsWith(prefix)) {
      const name = url.pathname.slice(prefix.length);
      const status = fileStatus[name] ?? 200;
      const body = files[name];
      if (!body || status !== 200) {
        res.writeHead(status === 200 ? 404 : status);
        res.end('missing');
        return;
      }
      res.writeHead(200, { 'content-length': String(body.length), 'content-type': 'application/octet-stream' });
      if (name === 'model.gguf' && slow) {
        res.write(body.subarray(0, 10));
        await new Promise<void>((r) => {
          const s = slow!;
          s.release = () => {
            res.end(body.subarray(10));
            r();
          };
        });
        return;
      }
      res.end(body);
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
}

function senseNovaListing(extra: Record<string, unknown>[] = []) {
  return {
    sha: REVISION,
    siblings: [
      { rfilename: 'LICENSE', size: 100 },
      { rfilename: 'README.md', size: 100 },
      { rfilename: 'SenseNova-Decision-4B-Q4_K_M.gguf', size: MODEL_BYTES.length, lfs: { sha256: sha256(MODEL_BYTES), size: MODEL_BYTES.length } },
      { rfilename: 'mmproj-SenseNova-Decision-4B-F16.gguf', size: MMPROJ_BYTES.length, lfs: { sha256: sha256(MMPROJ_BYTES), size: MMPROJ_BYTES.length } },
      ...extra,
    ],
  };
}

function onnxListing() {
  return {
    sha: 'abc1234',
    siblings: [
      { rfilename: 'config.json', size: 10 },
      { rfilename: 'model.safetensors', size: 10 },
    ],
  };
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'lt-sensenova-dl-'));
  modelsDir = join(dir, 'models');
  mkdirSync(modelsDir, { recursive: true });
  writeFileSync(join(dir, 'config.yaml'), `app_models_dir: ${modelsDir}\n`);
  process.env.LT_CONFIG_YAML = join(dir, 'config.yaml');
  db = initJobsDb(join(dir, 'visualizer.db'));
  files = {
    'SenseNova-Decision-4B-Q4_K_M.gguf': MODEL_BYTES,
    'mmproj-SenseNova-Decision-4B-F16.gguf': MMPROJ_BYTES,
  };
  listing = senseNovaListing();
  listingStatus = 200;
  fileStatus = {};
  slow = null;
  process.env.LT_HF_BASE_URL = await startHf();
});

afterEach(async () => {
  if (slow) slow = null;
  if (server) await new Promise<void>((r) => server!.close(() => r()));
  server = null;
  db.close();
  if (originalHf === undefined) delete process.env.LT_HF_BASE_URL;
  else process.env.LT_HF_BASE_URL = originalHf;
  if (originalConfig === undefined) delete process.env.LT_CONFIG_YAML;
  else process.env.LT_CONFIG_YAML = originalConfig;
  if (originalUv === undefined) delete process.env.LT_UV_TEST_WRAPPER;
  else process.env.LT_UV_TEST_WRAPPER = originalUv;
  rmSync(dir, { recursive: true, force: true });
});

const run = () => tick(db, new JobRunner(db));
const job = (id: string) => getJob(db, id, { logsLimit: 50 })!;

describe('a SenseNova model from Hugging Face', () => {
  it('is looked up, downloaded, verified, and installed with its source and commit', async () => {
    const { job_id } = addAppModel(db, modelsDir, `${REPO}@${REVISION}`, { kind: 'sensenova' });
    expect(job(job_id).metadata).toMatchObject({ source: `${REPO}@${REVISION}`, name: 'sensenova-decision-4b-gguf-q4' });
    await run();
    const j = job(job_id);
    expect(j.status).toBe('completed');
    expect(j.result).toMatchObject({
      name: 'sensenova-decision-4b-gguf-q4',
      source: REPO,
      revision: REVISION,
      vision: null,
    });
    const dirName = join(modelsDir, 'sensenova-decision-4b-gguf-q4');
    expect(readFileSync(join(dirName, 'model.gguf')).equals(MODEL_BYTES)).toBe(true);
    expect(readFileSync(join(dirName, 'mmproj.gguf')).equals(MMPROJ_BYTES)).toBe(true);
    expect(JSON.parse(readFileSync(join(dirName, 'model.json'), 'utf8'))).toEqual({
      kind: 'sensenova',
      source: REPO,
      revision: REVISION,
      job_id,
    });
    expect(installedModels(modelsDir)).toEqual([
      expect.objectContaining({ name: 'sensenova-decision-4b-gguf-q4', kind: 'sensenova', source: REPO, revision: REVISION, visionDir: null }),
    ]);
    expect(readdirSync(modelsDir)).toEqual(['sensenova-decision-4b-gguf-q4']);
    expect(j.logs.map((l) => l.message)).toContain('Downloading the model');
  });

  it('a file that does not match its SHA-256 fails, and nothing half-written is listed or left', async () => {
    files['SenseNova-Decision-4B-Q4_K_M.gguf'] = Buffer.alloc(MODEL_BYTES.length, 1);
    const { job_id } = addAppModel(db, modelsDir, `${REPO}@${REVISION}`, { kind: 'sensenova' });
    await run();
    const j = job(job_id);
    expect(j.status).toBe('failed');
    expect(j.error).toMatch(/does not match its SHA-256/);
    expect(j.error).toContain('the model weights');
    expect(listAppModels(modelsDir, db)).toEqual([]);
    expect(readdirSync(modelsDir)).toEqual([]);
  });

  it('a download that stops short of the published size fails saying so', async () => {
    files = { 'model.gguf': MODEL_BYTES, 'mmproj.gguf': MMPROJ_BYTES };
    listing = {
      sha: REVISION,
      siblings: [
        { rfilename: 'model.gguf', size: MODEL_BYTES.length + 5, lfs: { sha256: sha256(MODEL_BYTES), size: MODEL_BYTES.length + 5 } },
        { rfilename: 'mmproj.gguf', size: MMPROJ_BYTES.length, lfs: { sha256: sha256(MMPROJ_BYTES), size: MMPROJ_BYTES.length } },
      ],
    };
    const { job_id } = addAppModel(db, modelsDir, REPO, { kind: 'sensenova' });
    await run();
    expect(job(job_id).status).toBe('failed');
    expect(job(job_id).error).toMatch(/the model weights is \d+ bytes; Hugging Face says \d+/);
    expect(readdirSync(modelsDir)).toEqual([]);
  });

  it('a model with no revision, a private model and no mmproj say what is wrong', async () => {
    listingStatus = 404;
    const missing = addAppModel(db, modelsDir, `${REPO}@nonexistent`, { kind: 'sensenova' });
    await run();
    expect(job(missing.job_id).error).toBe(`${REPO} has no revision nonexistent`);

    listingStatus = 401;
    listing = { error: 'Invalid username or password.' };
    const priv = addAppModel(db, modelsDir, REPO, { kind: 'sensenova' });
    await run();
    expect(job(priv.job_id).error).toBe(`${REPO} is not a model on Hugging Face, or it is private`);

    listingStatus = 200;
    listing = { sha: REVISION, siblings: [{ rfilename: 'model.gguf', size: 1, lfs: { sha256: 'x', size: 1 } }] };
    const noProj = addAppModel(db, modelsDir, `${REPO}@${REVISION}`, { kind: 'sensenova' });
    await run();
    expect(job(noProj.job_id).error).toMatch(/has no mmproj \.gguf file/);
    expect(readdirSync(modelsDir)).toEqual([]);
  });

  it('a failed file answer says which file and which status', async () => {
    fileStatus['mmproj-SenseNova-Decision-4B-F16.gguf'] = 503;
    const { job_id } = addAppModel(db, modelsDir, `${REPO}@${REVISION}`, { kind: 'sensenova' });
    await run();
    expect(job(job_id).status).toBe('failed');
    expect(job(job_id).error).toBe('Downloading the vision projector failed: Hugging Face answered 503');
    expect(readdirSync(modelsDir)).toEqual([]);
  });

  it(
    'is cancellable: the download stops and its files are removed',
    async () => {
      slow = { release: () => undefined };
      const { job_id } = addAppModel(db, modelsDir, `${REPO}@${REVISION}`, { kind: 'sensenova' });
      const running = run();
      while (!slow.release) await new Promise((r) => setTimeout(r, 10));
      transitionCancel(db, job_id);
      await running;
      expect(job(job_id).status).toBe('cancelled');
      expect(readdirSync(modelsDir)).toEqual([]);
    },
    30_000,
  );
});

describe('kind', () => {
  it('a Hugging Face model added without a kind stays ONNX, whatever its repository holds', async () => {
    process.env.LT_UV_TEST_WRAPPER = FAKE_UV;
    listing = onnxListing();
    const { job_id } = addAppModel(db, modelsDir, 'someone/vision-model');
    expect(job(job_id).metadata).toEqual({ source: 'someone/vision-model', name: 'vision-model' });
    await run();
    expect(job(job_id).status).toBe('completed');
    expect(job(job_id).result).toMatchObject({ name: 'vision-model', source: 'someone/vision-model', revision: 'abc1234' });
  });

  it('a folder of GGUF files is a SenseNova model without being named one', async () => {
    const src = join(dir, 'downloads', 'gguf-here');
    mkdirSync(src, { recursive: true });
    writeFileSync(join(src, 'model.gguf'), MODEL_BYTES);
    writeFileSync(join(src, 'mmproj.gguf'), MMPROJ_BYTES);
    const { job_id } = addAppModel(db, modelsDir, src);
    expect(job(job_id).metadata).toEqual({ source: src, name: 'gguf-here', kind: 'sensenova' });
  });
});

describe('a SenseNova model from a folder', () => {
  it('links the two GGUF files into the install, named as the engine reads them', async () => {
    const src = join(dir, 'downloads', 'mine');
    mkdirSync(src, { recursive: true });
    writeFileSync(join(src, 'model-Q4_K_M.gguf'), MODEL_BYTES);
    writeFileSync(join(src, 'mmproj-F16.gguf'), MMPROJ_BYTES);
    const { job_id } = addAppModel(db, modelsDir, src);
    expect(job(job_id).metadata).toEqual({ source: src, name: 'mine', kind: 'sensenova' });
    await run();
    expect(job(job_id).status).toBe('completed');
    expect(job(job_id).result).toMatchObject({ name: 'mine', source: src, revision: null, vision: null });
    const out = join(modelsDir, 'mine');
    expect(readFileSync(join(out, 'model.gguf')).equals(MODEL_BYTES)).toBe(true);
    expect(readFileSync(join(out, 'mmproj.gguf')).equals(MMPROJ_BYTES)).toBe(true);
    expect(JSON.parse(readFileSync(join(out, 'model.json'), 'utf8'))).toEqual({
      kind: 'sensenova',
      source: src,
      revision: null,
      job_id,
    });
  });

  it('a folder with two model GGUF files and no model.gguf says so', async () => {
    const src = join(dir, 'downloads', 'two');
    mkdirSync(src, { recursive: true });
    writeFileSync(join(src, 'a.gguf'), 'a');
    writeFileSync(join(src, 'b.gguf'), 'b');
    writeFileSync(join(src, 'mmproj.gguf'), 'p');
    const { job_id } = addAppModel(db, modelsDir, src);
    await run();
    expect(job(job_id).status).toBe('failed');
    expect(job(job_id).error).toMatch(/has 2 model \.gguf files \(a\.gguf, b\.gguf\)/);
  });

  it('a restart after the files were moved into place completes without downloading again', async () => {
    const { job_id } = addAppModel(db, modelsDir, `${REPO}@${REVISION}`, { kind: 'sensenova' });
    await run();
    const j = job(job_id);
    expect(j.status).toBe('completed');
    db.prepare("UPDATE jobs SET status = 'pending' WHERE id = ?").run(job_id);
    process.env.LT_HF_BASE_URL = 'http://127.0.0.1:1';
    await run();
    expect(job(job_id).status).toBe('completed');
  });
});
