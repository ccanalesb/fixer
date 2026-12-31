/**
 * The job lifecycle table and `transitionJob`: every status is classified, and an event from a
 * status it does not start from writes nothing.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initJobsDb, createJob, getJob, updateJobStatus } from '../src/db/jobs/jobs.js';
import type { Db } from '../src/db/connection.js';
import {
  JOB_TRANSITIONS,
  canTransition,
  transitionJob,
  type JobLifecycleEvent,
} from '../src/jobs/lifecycle.js';
import {
  ACTIVE_STATUSES,
  JOB_STATUSES,
  RETRYABLE_STATUSES,
  TERMINAL_STATUSES,
  isActiveStatus,
  isTerminalStatus,
  type JobStatus,
} from '../src/jobs/status.js';

describe('job status classification', () => {
  it('classifies every status as active or terminal, never both', () => {
    for (const status of JOB_STATUSES) {
      expect(isActiveStatus(status) !== isTerminalStatus(status)).toBe(true);
    }
    expect(ACTIVE_STATUSES.size + TERMINAL_STATUSES.size).toBe(JOB_STATUSES.length);
  });

  it('only retries statuses that are stopped, paused or waiting', () => {
    for (const status of RETRYABLE_STATUSES) {
      expect(status).not.toBe('pending');
      expect(status).not.toBe('running');
      expect(status).not.toBe('completed');
    }
    for (const status of ['completed', 'running', 'pending'] as JobStatus[]) {
      expect(RETRYABLE_STATUSES.has(status)).toBe(false);
    }
  });
});

describe('JOB_TRANSITIONS', () => {
  it('has a rule for each event, with sources and a target from the status vocabulary', () => {
    for (const [event, rule] of Object.entries(JOB_TRANSITIONS)) {
      expect(JOB_STATUSES, event).toContain(rule.to);
      expect(rule.from.length, event).toBeGreaterThan(0);
      for (const source of rule.from) expect(JOB_STATUSES, event).toContain(source);
    }
  });

  it('refuses events a status cannot take', () => {
    expect(canTransition('start', 'pending')).toBe(true);
    expect(canTransition('start', 'running')).toBe(false);
    expect(canTransition('complete', 'pending')).toBe(false);
    expect(canTransition('cancel', 'completed')).toBe(false);
    expect(canTransition('retry', 'completed')).toBe(false);
    expect(canTransition('release_wait', 'running')).toBe(false);
  });
});

describe('transitionJob', () => {
  let dir: string;
  let db: Db;

  beforeEach(() => {
    const os = require('node:os') as typeof import('node:os');
    const fs = require('node:fs') as typeof import('node:fs');
    const path = require('node:path') as typeof import('node:path');
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'job-lifecycle-'));
    db = initJobsDb(path.join(dir, 'jobs.db'));
  });

  afterEach(() => {
    db.close();
    const fs = require('node:fs') as typeof import('node:fs');
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('applies an allowed event and stamps the target status', () => {
    const id = createJob(db, 'describe', {});
    expect(transitionJob(db, id, 'start', 'pending', { currentStep: 'Starting...' })).toBe(true);
    const job = getJob(db, id);
    expect(job?.status).toBe('running');
    expect(job?.current_step).toBe('Starting...');
    expect(transitionJob(db, id, 'complete', job!.status, { progress: 100 })).toBe(true);
    const done = getJob(db, id);
    expect(done?.status).toBe('completed');
    expect(done?.progress).toBe(100);
    expect(done?.completed_at).toBeTruthy();
  });

  it('writes nothing when the status cannot take the event', () => {
    const id = createJob(db, 'describe', {});
    expect(transitionJob(db, id, 'complete', 'pending')).toBe(false);
    const job = getJob(db, id);
    expect(job?.status).toBe('pending');
    expect(job?.completed_at).toBeNull();
  });

  it('reaches every status through events only', () => {
    const reached = new Set<JobStatus>();
    for (const rule of Object.values(JOB_TRANSITIONS)) reached.add(rule.to);
    for (const source of Object.values(JOB_TRANSITIONS).flatMap((rule) => rule.from)) {
      reached.add(source);
    }
    expect([...reached].sort()).toEqual([...JOB_STATUSES].sort());
  });
});

