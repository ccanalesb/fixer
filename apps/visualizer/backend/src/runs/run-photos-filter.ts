/**
 * Resolve a run's id to the photos behind one number of its summary, for the
 * catalog list.
 */
import { config } from '../config.js';
import type { Db } from '../db/connection.js';
import { getJob, initJobsDb } from '../db/jobs/jobs.js';
import { runPhotoKeysFor, type RunDecisionFilter } from './run-view.js';

/** `null` when there is no such run. */
export function runPhotoKeysForRun(
  libraryDb: Db,
  runId: string,
  decision: RunDecisionFilter | null,
): string[] | null {
  const jobsDb = initJobsDb(config.VISUALIZER_DB);
  try {
    const job = getJob(jobsDb, runId, { logsLimit: 0 });
    if (!job) return null;
    return runPhotoKeysFor(libraryDb, job, decision);
  } finally {
    jobsDb.close();
  }
}
