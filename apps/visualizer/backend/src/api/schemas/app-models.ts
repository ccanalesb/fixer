/** Models in this app API models (`/api/app-models*`). */
import { z } from '@hono/zod-openapi';

export const AppModel = z
  .object({
    /** The name this app's System One endpoint lists it under. */
    name: z.string(),
    /** The Hugging Face id or folder it is converted from. */
    source: z.string().nullable(),
    /** The Hugging Face commit; `null` for a folder, and while converting. */
    revision: z.string().nullable(),
    status: z.enum(['ready', 'converting']),
    /** The conversion job; `null` for a model converted by hand. */
    job_id: z.string().nullable(),
    /** For an ONNX model: the model whose vision tower it reads, when that is another installed model. */
    vision_from: z.string().nullable().optional(),
    /** What reads it: the ONNX worker, or the SenseNova engine; null when not known yet. */
    kind: z.enum(['onnx', 'sensenova']).nullable().optional(),
    /** Bytes of the model's files; 0 while it is still converting. */
    size_bytes: z.number().int().optional(),
    /** Installed models that read their vision tower from this one: they block its removal. */
    dependents: z.array(z.string()).optional(),
  })
  .strict()
  .openapi('AppModel');

export const AppModelsListResponse = z
  .object({
    models: z.array(AppModel),
    /** Whether this host can open a native folder dialog; macOS only for now. */
    picker_available: z.boolean(),
  })
  .strict()
  .openapi('AppModelsListResponse');

export const AppModelAddRequest = z
  .object({
    /** A folder in Hugging Face format on the backend's machine, or a Hugging Face id (`id` or `id@revision`). */
    source: z.string(),
  })
  .strict()
  .openapi('AppModelAddRequest');

export const AppModelAddResponse = z
  .object({ name: z.string(), job_id: z.string() })
  .strict()
  .openapi('AppModelAddResponse');

export const AppModelRemoveResponse = z
  .object({
    deleted: z.boolean(),
    /** The install job of a model still converting, cancelled on removal. */
    cancelled_job: z.string().nullable(),
    /** Decide stages whose model was cleared, by display name. */
    stages_cleared: z.array(z.string()),
  })
  .strict()
  .openapi('AppModelRemoveResponse');

export const AppModelPickResponse = z
  .object({
    /** `null` when the dialog was dismissed without choosing anything. */
    path: z.string().nullable(),
  })
  .strict()
  .openapi('AppModelPickResponse');
