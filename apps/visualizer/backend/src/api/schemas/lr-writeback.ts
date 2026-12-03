import { z } from '@hono/zod-openapi';

export const LrWritebackSettingsSchema = z
  .object({
    write_stars: z.boolean(),
    write_reject: z.boolean(),
    stars_profile_slug: z.string().nullable(),
    active_profile_slugs: z.array(z.string()),
    active_profiles: z.array(z.object({ slug: z.string(), name: z.string() }).strict()),
    catalog_kind: z.enum(['lightroom', 'folder']),
    catalog_path: z.string().nullable(),
    catalog_write_available: z.boolean(),
    catalog_write_unavailable_reason: z.string().nullable(),
    counts: z.object({
      stars: z.object({
        pending: z.number().int(),
        written: z.number().int(),
        skipped: z.number().int(),
      }),
      reject: z.object({
        pending: z.number().int(),
        written: z.number().int(),
        skipped: z.number().int(),
      }),
    }),
  })
  .strict()
  .openapi('LrWritebackSettingsResponse');

export const LrWritebackWriteResponse = z
  .object({
    job_id: z.string(),
  })
  .strict()
  .openapi('LrWritebackWriteResponse');

export const LrWritebackSettingsPatchSchema = z
  .object({
    write_stars: z.boolean().optional(),
    write_reject: z.boolean().optional(),
    stars_profile_slug: z.string().nullable().optional(),
  })
  .strict();

const WrittenByRun = z
  .object({ id: z.string(), name: z.string().nullable(), type: z.string().nullable() })
  .strict();

export const LrWritebackPhotoDetailSchema = z
  .object({
    image_key: z.string(),
    rating: z
      .object({
        live: z.number().nullable(),
        app_wrote: z.boolean(),
        before_label: z.string().nullable(),
        undo_available: z.boolean(),
        user_changed: z.boolean(),
      })
      .strict(),
    flag: z
      .object({
        live_pick: z.number().nullable(),
        app_wrote_reject: z.boolean(),
        undo_available: z.boolean(),
        user_changed: z.boolean(),
      })
      .strict(),
    keywords: z.array(z.string()),
    strong_dimensions_line: z.string().nullable(),
    written_at: z.string().nullable(),
    written_file_label: z.string().nullable(),
    user_changed_message: z.string().nullable(),
    written_by: z
      .object({ stars: WrittenByRun.nullable(), reject: WrittenByRun.nullable() })
      .strict()
      .openapi({ description: 'The run behind each mark Fixer wrote and that is still its write' }),
  })
  .strict()
  .openapi('LrWritebackPhotoDetailResponse');

const WritebackKindSchema = z.enum(['stars', 'reject']);

export const LrWritebackScopeBody = z
  .object({
    run_id: z.string().optional().openapi({ description: "The run whose photos are written; each write is recorded under it" }),
    image_keys: z.array(z.string()).optional().openapi({ description: 'These photos only' }),
    kinds: z.array(WritebackKindSchema).optional().openapi({ description: 'These kinds only, among the authorized ones' }),
  })
  .strict()
  .openapi('LrWritebackScope');

const PreviewPhoto = z
  .object({
    image_key: z.string(),
    filename: z.string().nullable(),
    stars: z.number().int().nullable(),
    reject: z.boolean(),
    stars_removed: z.boolean(),
    reject_removed: z.boolean(),
  })
  .strict();

export const LrWritebackPreviewSchema = z
  .object({
    catalog_kind: z.enum(['lightroom', 'folder']),
    kinds: z.array(WritebackKindSchema),
    photos: z.number().int(),
    changed: z.number().int(),
    stars: z.number().int(),
    stars_removed: z.number().int(),
    reject: z.number().int(),
    reject_set_aside_by_you: z.number().int().openapi({ description: 'Of the rejects, photos the photographer set aside' }),
    reject_removed: z.number().int(),
    not_found: z.number().int(),
    protected_count: z.number().int(),
    protected: z.array(
      z.object({ image_key: z.string(), filename: z.string().nullable(), kind: WritebackKindSchema }).strict(),
    ),
    sample: z.array(PreviewPhoto),
    live_read_error: z.string().nullable(),
  })
  .strict()
  .openapi('LrWritebackPreview');

export const LrWritebackRunWritesSchema = z
  .object({
    run_id: z.string(),
    wrote_photos: z.number().int().openapi({ description: 'Photos the run ever wrote to' }),
    current_photos: z.number().int().openapi({ description: "Photos whose marks are still the run's write" }),
    last_written_at: z.string().nullable(),
    writing: z.boolean().openapi({ description: 'A write for this run is queued or running' }),
  })
  .strict()
  .openapi('LrWritebackRunWrites');

export const LrWritebackRunUndoSchema = z
  .object({
    photos: z.number().int(),
    restored: z.number().int(),
    stars: z.number().int(),
    reject: z.number().int(),
    changed_since: z.number().int(),
    failed: z.number().int(),
    sample: z.array(
      z
        .object({ image_key: z.string(), filename: z.string().nullable(), stars: z.boolean(), reject: z.boolean() })
        .strict(),
    ),
    live_read_error: z.string().nullable(),
  })
  .strict()
  .openapi('LrWritebackRunUndo');
