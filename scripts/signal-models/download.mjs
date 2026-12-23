#!/usr/bin/env node
/**
 * Download and verify the local vision-signal ONNX weights (see `manifest.json`).
 *
 * No dependencies: uses built-in `fetch`, `crypto` and `fs`. Each model is downloaded to a `.part`
 * file, its SHA-256 and byte size are checked against the manifest, and only then is it moved into
 * place. An already-correct file is skipped; a mismatch fails without overwriting.
 *
 * Usage (from the repo root):
 *   node scripts/signal-models/download.mjs            # install every manifest model
 *   node scripts/signal-models/download.mjs --only yunet
 *   node scripts/signal-models/download.mjs --check    # verify existing files, no network
 *
 * The destination root is the repo's `signal_models/` directory (the same path `config.ts` resolves
 * at runtime when `LT_DATA_DIR` is unset). Pass `--dest <dir>` to override.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..');
const manifestPath = join(here, 'manifest.json');

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i !== -1 ? args[i + 1] : undefined;
};
const only = arg('--only');
const checkOnly = args.includes('--check');
const destRoot = resolve(arg('--dest') ?? join(repoRoot, 'signal_models'));

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const models = only ? manifest.models.filter((m) => m.id === only) : manifest.models;
if (only && models.length === 0) {
  console.error(`No model with id "${only}" in manifest.`);
  process.exit(1);
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function verify(model) {
  const dest = join(destRoot, model.dest);
  if (!existsSync(dest)) return { dest, ok: false, reason: 'missing' };
  const data = readFileSync(dest);
  const size = data.length;
  const digest = sha256(data);
  if (size !== model.size || digest !== model.sha256) {
    return { dest, ok: false, reason: `mismatch (size ${size}, sha256 ${digest})` };
  }
  return { dest, ok: true, reason: '' };
}

let failures = 0;
for (const model of models) {
  const dest = join(destRoot, model.dest);
  const existing = verify(model);

  if (checkOnly) {
    if (existing.ok) console.log(`OK   ${model.dest}`);
    else {
      console.error(`FAIL ${model.dest}: ${existing.reason}`);
      failures += 1;
    }
    continue;
  }

  if (existing.ok) {
    console.log(`skip ${model.dest} (already correct)`);
    continue;
  }

  const part = `${dest}.part`;
  mkdirSync(dirname(dest), { recursive: true });
  console.log(`fetch ${model.dest} (${(model.size / 1024).toFixed(0)} KB)`);

  try {
    const res = await fetch(model.url, { redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length !== model.size || sha256(buf) !== model.sha256) {
      throw new Error(`downloaded ${buf.length} bytes, sha256 ${sha256(buf)} — does not match manifest`);
    }
    writeFileSync(part, buf);
    renameSync(part, dest);
    console.log(`ok   ${model.dest}`);
  } catch (e) {
    if (existsSync(part)) rmSync(part, { force: true });
    console.error(`FAIL ${model.dest}: ${e.message}`);
    failures += 1;
  }
}

if (failures > 0) {
  console.error(`\n${failures} model(s) failed.`);
  process.exit(1);
}
console.log(checkOnly ? '\nAll present and correct.' : '\nDone.');
