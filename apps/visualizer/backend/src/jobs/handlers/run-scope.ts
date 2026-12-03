/**
 * A photo run records the photos it works on and the name it goes by.
 */
import type { Db } from '../../db/connection.js';
import { commonRunFolderName, countRunPhotos, recordRunPhotos } from '../../db/library/run-photos.js';
import { libraryWrite } from '../../db/library/write.js';
import type { JobRunner } from '../runner.js';

/** Job metadata: the run's name, set by the photographer or taken from its photos' folder. */
export const RUN_NAME_META_KEY = 'run_name';
/** Job metadata: how many photos the run works on. */
export const RUN_PHOTO_COUNT_META_KEY = 'run_photo_count';
/** Job metadata: the run this job belongs to, when another run queued it as a follow-up. */
export const PART_OF_RUN_META_KEY = 'part_of_run';

/**
 * Record the run's photos (idempotent: a resumed run keeps its first scope) and,
 * once, a name from the folder they all share.
 */
export function noteRunPhotos(runner: JobRunner, jobId: string, db: Db, imageKeys: readonly string[]): void {
  libraryWrite(db, () => recordRunPhotos(db, jobId, imageKeys));
  const meta = runner.readMetadata(jobId);
  const patch: Record<string, unknown> = { [RUN_PHOTO_COUNT_META_KEY]: countRunPhotos(db, jobId) };
  const named = typeof meta[RUN_NAME_META_KEY] === 'string' && String(meta[RUN_NAME_META_KEY]).trim() !== '';
  if (!named) {
    const folder = commonRunFolderName(db, jobId);
    if (folder) patch[RUN_NAME_META_KEY] = folder;
  }
  runner.mergeMetadata(jobId, patch);
}

/**
 * The photos a describe or score run is about: every chosen photo when the
 * photographer chose them, otherwise the ones it has work for.
 */
export function runScopeKeys(
  metadata: Record<string, unknown>,
  selection: readonly (readonly [string, string])[],
  workKeys: readonly string[],
): string[] {
  const chosen = metadata['image_keys'];
  if (Array.isArray(chosen) && chosen.length > 0) return selection.map(([k]) => k);
  return [...workKeys];
}
