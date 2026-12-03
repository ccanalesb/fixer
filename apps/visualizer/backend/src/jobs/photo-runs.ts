/** Runs that cull, describe or score a set of photos: archive preparation gives way to them. */
export const PHOTO_RUN_TYPES: ReadonlySet<string> = new Set([
  'batch_analyze',
  'batch_describe',
  'batch_score',
  'batch_cull_photos_before_scoring',
]);
