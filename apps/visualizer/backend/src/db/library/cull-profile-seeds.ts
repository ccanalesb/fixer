/**
 * The factory culling profiles, as shipped in `prompts/culling-profiles/*.json`.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { resourcesRoot } from '../../config.js';
import type { ProfileDefinition, ProfileRule } from '../../cull/types.js';

export interface SeedFile {
  slug: string;
  name: string;
  measured?: boolean;
  definition: ProfileDefinition;
  rule: ProfileRule;
}

/** Where the factory culling profiles live. */
export function cullingProfileSeedDir(): string {
  return join(resourcesRoot(), 'prompts', 'culling-profiles');
}

export function readSeedFiles(dir: string = cullingProfileSeedDir()): { file: string; seed: SeedFile }[] {
  let names: string[];
  try {
    names = readdirSync(dir).sort();
  } catch {
    return [];
  }
  return names
    .filter((n) => extname(n).toLowerCase() === '.json')
    .map((file) => ({ file, seed: JSON.parse(readFileSync(join(dir, file), 'utf8')) as SeedFile }));
}

/** Fixer's own version of a profile, or null when Fixer does not ship one with this slug. */
export function factoryProfileSeed(slug: string): SeedFile | null {
  return readSeedFiles().find((s) => s.seed.slug === slug)?.seed ?? null;
}
