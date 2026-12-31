#!/usr/bin/env node
/**
 * Build the SenseNova engine (`sensenova-decision-infer`) that runs the SenseNova GGUF models in this
 * app, from the pinned upstream source tarball.
 *
 * No dependencies: Node's `fetch`, `crypto`, `child_process` and `fs`. The tarball is checked against
 * its SHA-256 before it is extracted, two patches are applied (a worker mode that takes the model and
 * the vision projector apart, and a CPU build on Linux and Windows when no CUDA Toolkit is present),
 * and CMake builds the `sensenova-decision-infer` target in Release. The result is copied to
 * `<repo>/bin/sensenova-decision-infer[.exe]` (where the backend looks for it in a source install), or
 * to the directory given with `--out`.
 *
 * Usage (from the repo root):
 *   node scripts/sensenova-engine/build.mjs
 *   node scripts/sensenova-engine/build.mjs --out apps/desktop/staged-resources/bin
 *
 * Needs CMake 3.18+ and a C/C++ compiler (Xcode Command Line Tools on macOS, MSVC or GCC/Clang on
 * Windows and Linux); on Linux and Windows with an NVIDIA GPU, the CUDA Toolkit for a GPU build.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..');

export const SOURCE_REVISION = '02e00fdaecdc13005db3bac045d72488df446e48';
export const SOURCE_URL = `https://github.com/OpenSenseNova/SenseNova-Decision/archive/${SOURCE_REVISION}.tar.gz`;
export const SOURCE_SHA256 = '6f00d4caadee59bec09829feb2fd26fe448ce35caead9b934540357b6e4ac8e7';
export const SOURCE_DIR = `SenseNova-Decision-${SOURCE_REVISION}`;

export const ENGINE_NAME = process.platform === 'win32' ? 'sensenova-decision-infer.exe' : 'sensenova-decision-infer';

/** The worker mode takes `MODEL.gguf MMPROJ.gguf --worker` instead of a single `MODEL.gguf [MMPROJ.gguf]`. */
const WORKER_ARGS_BEFORE = `    if (argc != 2 && argc != 3) {
        print_usage(std::cerr);
        return 2;
    }
    const bool worker = argc == 3 && std::string(argv[2]) == "--worker";
    const char * vision_path = argc == 3 && !worker ? argv[2] : argv[1];`;
const WORKER_ARGS_AFTER = `    if (argc != 2 && argc != 3 && argc != 4) {
        print_usage(std::cerr);
        return 2;
    }
    const bool worker = (argc == 3 && std::string(argv[2]) == "--worker") ||
                        (argc == 4 && std::string(argv[3]) == "--worker");
    const char * vision_path = argc >= 3 && !(argc == 3 && worker) ? argv[2] : argv[1];`;

/** Without a CUDA Toolkit the Linux and Windows builds use the CPU backend instead of failing. */
const CUDA_BEFORE = `elseif(WIN32 OR CMAKE_SYSTEM_NAME STREQUAL "Linux")
    set(GGML_CUDA ON)
    set(GGML_CUDA_NCCL OFF)
    set(GGML_CUDA_FA_QUANTS "f16-f16;bf16-bf16" CACHE STRING "Decision attention types")`;
const CUDA_AFTER = `elseif(WIN32 OR CMAKE_SYSTEM_NAME STREQUAL "Linux")
    find_package(CUDAToolkit)
    if(CUDAToolkit_FOUND)
        set(GGML_CUDA ON)
        set(GGML_CUDA_NCCL OFF)
        set(GGML_CUDA_FA_QUANTS "f16-f16;bf16-bf16" CACHE STRING "Decision attention types")
    endif()`;

/** Replace exactly one occurrence of `before` with `after`; already patched is fine. */
export function applyPatch(text, before, after, file) {
  if (text.includes(after)) return text;
  const at = text.indexOf(before);
  if (at === -1) throw new Error(`Could not patch ${file}: the expected source was not found`);
  return text.slice(0, at) + after + text.slice(at + before.length);
}

export function patches() {
  return [
    {
      file: 'src/llama.cpp/tools/server/sensenova-decision-infer.cpp',
      before: WORKER_ARGS_BEFORE,
      after: WORKER_ARGS_AFTER,
    },
    { file: 'CMakeLists.txt', before: CUDA_BEFORE, after: CUDA_AFTER },
  ];
}

function sha256File(path) {
  const h = createHash('sha256');
  h.update(readFileSync(path));
  return h.digest('hex');
}

async function fetchTarball(dest) {
  const part = `${dest}.part`;
  console.log(`Fetching ${SOURCE_URL}`);
  const res = await fetch(SOURCE_URL, { redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`GET ${SOURCE_URL} failed: ${res.status}`);
  await pipeline(res.body, createWriteStream(part));
  const got = sha256File(part);
  if (got !== SOURCE_SHA256) {
    rmSync(part, { force: true });
    throw new Error(`sha256 mismatch for the engine source: expected ${SOURCE_SHA256}, got ${got}`);
  }
  renameSync(part, dest);
}

async function ensureTarball(work) {
  const tarball = join(work, 'source.tar.gz');
  if (existsSync(tarball) && sha256File(tarball) === SOURCE_SHA256) return tarball;
  await fetchTarball(tarball);
  return tarball;
}

function run(cmd, args, opts = {}) {
  console.log(`$ ${cmd} ${args.join(' ')}`);
  const res = spawnSync(cmd, args, { stdio: 'inherit', ...opts });
  if (res.error) throw res.error;
  if (res.status !== 0) throw new Error(`${cmd} exited with status ${res.status}`);
}

function extract(work, tarball) {
  const src = join(work, 'source');
  if (existsSync(join(src, SOURCE_DIR, 'CMakeLists.txt'))) return join(src, SOURCE_DIR);
  rmSync(src, { recursive: true, force: true });
  mkdirSync(src, { recursive: true });
  // Relative archive and -C paths: GNU tar on Windows reads a drive letter as a remote host.
  run('tar', ['-xzf', basename(tarball), '-C', basename(src)], { cwd: work });
  const dir = join(src, SOURCE_DIR);
  if (!existsSync(join(dir, 'CMakeLists.txt'))) throw new Error(`The source tarball has no ${SOURCE_DIR}/CMakeLists.txt`);
  return dir;
}

function patchSource(srcDir) {
  for (const p of patches()) {
    const path = join(srcDir, p.file);
    const before = readFileSync(path, 'utf8');
    const after = applyPatch(before, p.before, p.after, p.file);
    if (after !== before) writeFileSync(path, after);
  }
}

function buildDirMarker(build) {
  return join(build, '.sensenova-engine-build');
}

function configure(srcDir, build) {
  const args = ['-S', srcDir, '-B', build, '-DCMAKE_BUILD_TYPE=Release'];
  if (process.platform === 'darwin') args.push('-DGGML_METAL=ON', '-DGGML_METAL_EMBED_LIBRARY=ON');
  run('cmake', args);
}

function findBinary(build) {
  const candidates = [join(build, 'bin', ENGINE_NAME), join(build, 'bin', 'Release', ENGINE_NAME)];
  return candidates.find((p) => existsSync(p));
}

function parseArgs(argv) {
  let out = join(repoRoot, 'bin');
  let work = process.env.LT_SENSENOVA_ENGINE_BUILD_DIR ?? join(tmpdir(), `fixer-sensenova-engine-${SOURCE_REVISION.slice(0, 8)}`);
  let jobs = process.env.CMAKE_BUILD_PARALLEL_LEVEL;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') out = resolve(argv[++i]);
    else if (a === '--work') work = resolve(argv[++i]);
    else if (a === '--jobs') jobs = argv[++i];
    else if (a === '-h' || a === '--help') {
      console.error('Usage: build.mjs [--out <dir>] [--work <dir>] [--jobs <n>]');
      process.exit(2);
    } else throw new Error(`Unknown argument: ${a}`);
  }
  return { out, work, jobs };
}

async function main() {
  const { out, work, jobs } = parseArgs(process.argv.slice(2));
  mkdirSync(work, { recursive: true });
  const tarball = await ensureTarball(work);
  const srcDir = extract(work, tarball);
  patchSource(srcDir);

  const build = join(work, 'build');
  const marker = buildDirMarker(build);
  const configured = existsSync(marker) && readFileSync(marker, 'utf8') === SOURCE_SHA256;
  if (!configured) {
    if (existsSync(build)) rmSync(build, { recursive: true, force: true });
    mkdirSync(build, { recursive: true });
    configure(srcDir, build);
    writeFileSync(marker, SOURCE_SHA256);
  }

  const args = ['--build', build, '--config', 'Release', '--target', 'sensenova-decision-infer'];
  if (jobs) args.push('--parallel', jobs);
  run('cmake', args);

  const binary = findBinary(build);
  if (!binary) throw new Error(`The build produced no ${ENGINE_NAME} under ${build}`);
  mkdirSync(out, { recursive: true });
  const dest = join(out, ENGINE_NAME);
  // Copy, not rename: the build tree stays reusable.
  copyFileSync(binary, dest);
  if (process.platform !== 'win32') chmodSync(dest, 0o755);
  console.log(`Installed ${dest} (${statSync(dest).size} bytes)`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message ?? err);
    process.exit(1);
  });
}
