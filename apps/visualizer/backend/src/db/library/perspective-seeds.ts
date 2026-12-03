/**
 * The factory perspective rubrics, as shipped in `prompts/perspectives/*.md`.
 */
import { readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { resourcesRoot } from '../../config.js';
import { isResolvedPathInsideDir } from '../../utils/path-containment.js';

/** Where the factory perspective rubrics live, as markdown. */
export function perspectivePromptsDir(): string {
  return join(resourcesRoot(), 'prompts', 'perspectives');
}

/**
 * Seed value for `perspectives.description`: first non-blank body line, skipping
 * a leading `# Heading`.
 *
 * On rubrics with `<!-- optional: true -->` immediately under the heading, that
 * marker becomes the description — what the factory seed has always produced.
 */
export function perspectiveSeedDescription(markdown: string): string {
  const lines = markdown.split(/\r\n|\r|\n/);
  let i = 0;
  while (i < lines.length && !lines[i]!.trim()) i += 1;
  if (i >= lines.length) return '';

  const first = lines[i]!.trim();
  if (!first.startsWith('# ')) return first;

  i += 1;
  while (i < lines.length && !lines[i]!.trim()) i += 1;
  if (i >= lines.length) return first.replace(/^#+/, '').trim();
  return lines[i]!.trim();
}

const SOURCE_FILENAME_RE = /^[a-zA-Z0-9_-]+\.md$/;

/**
 * Fixer's rubric for a perspective: its seed file, or `<slug>.md`. Null when Fixer ships none.
 * `source_filename` comes from the database, so the path is checked to stay inside the prompts directory.
 */
export function factoryPerspectiveMarkdown(row: { slug: string; source_filename: string | null }): string | null {
  const filename = row.source_filename ?? `${row.slug}.md`;
  if (!SOURCE_FILENAME_RE.test(filename)) return null;
  const base = resolve(perspectivePromptsDir());
  const filePath = resolve(join(base, filename));
  if (!isResolvedPathInsideDir(base, filePath)) return null;
  try {
    if (!statSync(filePath).isFile()) return null;
    return readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}
