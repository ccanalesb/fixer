/**
 * ADR-0010: the job routes do not decide a status change or read lifecycle rules themselves.
 *
 * Routes ask the transitions seam (`transitionCancel`, `transitionRetry`, ...) and report its
 * outcome; they never write a status directly, never compare a status to a literal, and never
 * build a set of status literals. The only status literals a route may name are the allowlisted
 * queue-count filters in the processor health route.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ROUTES = ['../src/api/jobs.ts', '../src/api/runs.ts'] as const;

/** Queue-count filters the health route may pass to `countJobs`; read-only, not a rule. */
const ALLOWED_FILTERS = new Set(["countJobs(db, 'pending')", "countJobs(db, 'running')"]);

/** A status literal in a comparison or collection, e.g. `job.status === 'running'`, `['pending', 'failed']`. */
const STATUS_LITERAL = /['"](?:pending|running|paused|waiting|completed|failed|cancelled)['"]/g;

function suspiciousLines(source: string): string[] {
  const found: string[] = [];
  const lines = source.split('\n');
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('*') || trimmed.startsWith('//')) return;
    if (/\bupdateJobStatus\s*\(/.test(line)) found.push(`${index + 1}: ${trimmed}`);
    if (/\bcan_cancel\b|\bcan_retry\b/.test(line)) found.push(`${index + 1}: ${trimmed}`);
    const literals = line.match(STATUS_LITERAL);
    if (!literals) return;
    if (ALLOWED_FILTERS.has(trimmed.replace(/,$/, ''))) return;
    const stripped = literals.reduce((text, lit) => text.replace(lit, ''), line);
    if (/\bstatus\b/.test(stripped) || /\[|\]/.test(line)) found.push(`${index + 1}: ${trimmed}`);
  });
  return found;
}

describe('job status transitions guardrail', () => {
  it('flags a direct status write in a route', () => {
    const src = `export function handler() { updateJobStatus(db, id, 'running'); }`;
    expect(suspiciousLines(src)).toHaveLength(1);
  });

  it('flags a status comparison against a literal', () => {
    expect(suspiciousLines(`if (job.status === 'cancelled') return;`)).toHaveLength(1);
  });

  it('flags a set of status literals', () => {
    expect(suspiciousLines(`const done = new Set(['completed', 'failed']);`)).toHaveLength(1);
  });

  it('flags can_cancel / can_retry checks in a route', () => {
    expect(suspiciousLines(`if (!can_cancel(job)) return c.json({}, 409);`)).toHaveLength(1);
  });

  it('ignores the allowlisted queue-count filters and transition outcomes', () => {
    expect(suspiciousLines(`pending_count: countJobs(db, 'pending'),`)).toEqual([]);
    expect(suspiciousLines(`if (outcome.edge === 'cancelled') return c.json(job, 200);`)).toEqual([]);
  });

  it('holds for every job route file', () => {
    for (const route of ROUTES) {
      const source = readFileSync(new URL(route, import.meta.url), 'utf8');
      expect(suspiciousLines(source), route).toEqual([]);
    }
  });
});
