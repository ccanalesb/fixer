/**
 * A photo run records the photos it works on and the name it goes by.
 */
import { configForRun, readRunProfileChoice } from '../../cull/run-pipeline.js';
import { stagesOn } from '../../cull/stage-models.js';
import type { Db } from '../../db/connection.js';
import { getCurrentPipelineSetting } from '../../db/library/cull-pipeline.js';
import {
  commonRunFolderName,
  countRunCheckedPhotos,
  countRunPhotos,
  recordRunPhotos,
} from '../../db/library/run-photos.js';
import { libraryWrite } from '../../db/library/write.js';
import type { JobRunner } from '../runner.js';

/** Job metadata: the run's name, set by the photographer or taken from its photos' folder. */
export const RUN_NAME_META_KEY = 'run_name';
/** Job metadata: how many photos the run is about (its scope). */
export const RUN_PHOTO_COUNT_META_KEY = 'run_photo_count';
/** Job metadata: how many of them it checked; absent on runs that recorded only the photos they worked on. */
export const RUN_CHECKED_COUNT_META_KEY = 'run_checked_count';
/** Job metadata: whether culling stages were on when the run chose its photos, so it keeps or sets them aside. */
export const RUN_DECIDES_META_KEY = 'run_decides';
/** Job metadata: the run this job belongs to, when another run queued it as a follow-up. */
export const PART_OF_RUN_META_KEY = 'part_of_run';

/**
 * Record the run's scope and the photos it checks (idempotent: a resumed run keeps its
 * first scope) and, once, a name from the folder they all share.
 */
export function noteRunPhotos(
  runner: JobRunner,
  jobId: string,
  db: Db,
  scopeKeys: readonly string[],
  checkedKeys: readonly string[] = scopeKeys,
): void {
  libraryWrite(db, () => recordRunPhotos(db, jobId, scopeKeys, checkedKeys));
  const meta = runner.readMetadata(jobId);
  const patch: Record<string, unknown> = {
    [RUN_PHOTO_COUNT_META_KEY]: countRunPhotos(db, jobId),
    [RUN_CHECKED_COUNT_META_KEY]: countRunCheckedPhotos(db, jobId),
  };
  if (typeof meta[RUN_DECIDES_META_KEY] !== 'boolean') {
    const on = stagesOn(configForRun(db, getCurrentPipelineSetting(db).config, readRunProfileChoice(meta)));
    patch[RUN_DECIDES_META_KEY] = on.culling_profile || on.score_forecast;
  }
  const named = typeof meta[RUN_NAME_META_KEY] === 'string' && String(meta[RUN_NAME_META_KEY]).trim() !== '';
  if (!named) {
    const folder = commonRunFolderName(db, jobId);
    if (folder) patch[RUN_NAME_META_KEY] = folder;
  }
  runner.mergeMetadata(jobId, patch);
}

export const keysOf = (selection: readonly (readonly [string, string])[]): string[] => selection.map(([k]) => k);
