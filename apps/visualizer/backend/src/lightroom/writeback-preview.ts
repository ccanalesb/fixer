/**
 * What a write to Lightroom (or to a folder catalog's files) would change, before
 * anything is written: the same plan the write follows, against the live marks,
 * with the catalog opened only to read.
 */
import type { Db } from '../db/connection.js';
import { getImage } from '../db/library/catalog.js';
import { getLrWritebackSettings } from '../db/library/lr-writeback-settings.js';
import { getLibraryMeta } from '../db/library/bootstrap.js';
import { CATALOG_KIND_META_KEY } from '../catalog-library.js';
import type { WritebackKind } from './writeback-types.js';
import { walkWriteback, type WritebackPhotoOutcome } from './writeback.js';

export interface WritebackPreviewPhoto {
  image_key: string;
  filename: string | null;
  /** The stars it gets; null when its stars do not change. */
  stars: number | null;
  reject: boolean;
  stars_removed: boolean;
  reject_removed: boolean;
}

export interface WritebackProtectedPhoto {
  image_key: string;
  filename: string | null;
  /** Which of the photographer's own marks keeps Fixer's off it. */
  kind: WritebackKind;
}

export interface WritebackPreview {
  catalog_kind: 'lightroom' | 'folder';
  /** The authorized kinds this write covers. */
  kinds: WritebackKind[];
  /** Photos looked at. */
  photos: number;
  /** Photos that change. */
  changed: number;
  stars: number;
  stars_removed: number;
  reject: number;
  /** Of `reject`, photos the photographer set aside themselves. */
  reject_set_aside_by_you: number;
  reject_removed: number;
  /** Photos missing from the catalog. */
  not_found: number;
  protected_count: number;
  protected: WritebackProtectedPhoto[];
  sample: WritebackPreviewPhoto[];
  /** Why the live marks could not be read; the counts are then empty and nothing can be written. */
  live_read_error: string | null;
}

const SAMPLE_SIZE = 12;
const PROTECTED_LIST_SIZE = 50;

function filenameOf(db: Db, imageKey: string): string | null {
  const image = getImage(db, imageKey);
  return image?.filename ? String(image.filename) : null;
}

export async function previewLrWriteback(
  db: Db,
  scope: { imageKeys?: readonly string[]; kinds?: readonly WritebackKind[] },
): Promise<WritebackPreview> {
  const settings = getLrWritebackSettings(db);
  const authorized: WritebackKind[] = [];
  if (settings.write_stars) authorized.push('stars');
  if (settings.write_reject) authorized.push('reject');
  const kinds = scope.kinds ? authorized.filter((k) => scope.kinds!.includes(k)) : authorized;

  const out: WritebackPreview = {
    catalog_kind: getLibraryMeta(db, CATALOG_KIND_META_KEY) === 'folder' ? 'folder' : 'lightroom',
    kinds,
    photos: 0,
    changed: 0,
    stars: 0,
    stars_removed: 0,
    reject: 0,
    reject_set_aside_by_you: 0,
    reject_removed: 0,
    not_found: 0,
    protected_count: 0,
    protected: [],
    sample: [],
    live_read_error: null,
  };
  // An empty scope is a run with no photos, not every photo.
  if (kinds.length === 0 || scope.imageKeys?.length === 0) return out;

  const onPhoto = (o: WritebackPhotoOutcome) => {
    const changes = o.stars === 'writes' || o.stars === 'removes' || o.reject === 'writes' || o.reject === 'removes';
    if (o.stars === 'writes') out.stars += 1;
    if (o.stars === 'removes') out.stars_removed += 1;
    if (o.reject === 'writes') out.reject += 1;
    if (o.reject === 'writes' && o.setAsideByYou) out.reject_set_aside_by_you += 1;
    if (o.reject === 'removes') out.reject_removed += 1;
    if (o.stars === 'not_found' || o.reject === 'not_found') out.not_found += 1;
    if (changes) {
      out.changed += 1;
      if (out.sample.length < SAMPLE_SIZE) {
        out.sample.push({
          image_key: o.imageKey,
          filename: filenameOf(db, o.imageKey),
          stars: o.stars === 'writes' ? o.rating : null,
          reject: o.reject === 'writes',
          stars_removed: o.stars === 'removes',
          reject_removed: o.reject === 'removes',
        });
      }
    }
    const guarded: WritebackKind | null =
      o.reject === 'protected' ? 'reject' : o.stars === 'protected' ? 'stars' : null;
    if (guarded) {
      out.protected_count += 1;
      const other: WritebackKind = guarded === 'stars' ? 'reject' : 'stars';
      const kind = !o.ownMarks[guarded] && o.ownMarks[other] ? other : guarded;
      if (out.protected.length < PROTECTED_LIST_SIZE) {
        out.protected.push({ image_key: o.imageKey, filename: filenameOf(db, o.imageKey), kind });
      }
    }
  };

  const result = await walkWriteback(
    db,
    { trigger: 'job', imageKeys: scope.imageKeys, kinds },
    'preview',
    onPhoto,
  );
  out.photos = result.scope;
  if (result.liveReadError) {
    return {
      ...out,
      changed: 0,
      stars: 0,
      stars_removed: 0,
      reject: 0,
      reject_set_aside_by_you: 0,
      reject_removed: 0,
      not_found: 0,
      protected_count: 0,
      protected: [],
      sample: [],
      live_read_error: result.liveReadError,
    };
  }
  return out;
}
