/**
 * Test an AI helper with one of the photographer's photos.
 *
 * Exactly the provider and model asked for answer, once: no fallback to another
 * provider and no retry ladder, because the point is to learn whether this one works.
 * The answer is shown and not stored on the photo; a model being chosen is saved only
 * when it answers.
 */
import { extname } from 'node:path';
import { buildDescriptionOpSpec } from '../analyzer/description.js';
import { buildDescriptionUserPrompt } from '../analyzer/prompt-builder.js';
import type { Db } from '../db/connection.js';
import { getAiHelperTest, upsertAiHelperTest, type AiHelperTestRow } from '../db/jobs/ai-helper-tests.js';
import { VIDEO_EXTENSIONS } from '../imaging/raw-decode.js';
import { aiFailureMessage } from '../jobs/interruption.js';
import { aiFailureOf, type AiFailureLayer } from '../providers/ai-failure.js';
import { ProviderError } from '../providers/errors.js';
import { ProviderRegistry } from '../providers/registry.js';
import { resolveModel } from '../providers/resolution.js';
import { resolveFilepath } from '../utils/path-resolve.js';
import { descriptionStructuredIsValid } from '../vision/description-service.js';
import { resolveVisionImage } from '../vision/vision-cache.js';

/** The capability a test is stored under. Describe and score share one model. */
export const DESCRIBE_CAPABILITY = 'describe';

/** How many recent photos are tried before giving up on finding one to send. */
const PHOTO_CANDIDATES = 40;

/** What failed when the test did not answer: an AI helper layer, or no photo to send. */
export type PhotoTestLayer = AiFailureLayer | 'photo' | 'answer';

export interface PhotoTestResult {
  ok: boolean;
  provider_id: string | null;
  provider_name: string | null;
  model: string | null;
  /** The description the model gave, when it answered. */
  answer: string | null;
  image_key: string | null;
  layer: PhotoTestLayer | null;
  message: string | null;
  tested_at: string;
  /** Whether the model became the one describing and scoring. */
  saved: boolean;
}

/** A recent photo Fixer can read, with the path to send. */
async function pickPhoto(db: Db): Promise<{ key: string; path: string; silentCompression: boolean } | null> {
  const rows = db
    .prepare('SELECT key, filepath FROM images ORDER BY date_taken DESC, key LIMIT ?')
    .all(PHOTO_CANDIDATES * 2) as { key: string; filepath: string | null }[];
  let tried = 0;
  for (const row of rows) {
    if (!row.filepath || VIDEO_EXTENSIONS.has(extname(row.filepath).toLowerCase())) continue;
    if (tried++ >= PHOTO_CANDIDATES) break;
    const { path, silentCompression } = await resolveVisionImage(db, row.key, resolveFilepath(row.filepath));
    if (path) return { key: row.key, path, silentCompression };
  }
  return null;
}

function summaryOf(structured: Record<string, unknown>): string {
  return typeof structured.summary === 'string' ? structured.summary.trim() : '';
}

/**
 * Send one photo to `providerId`/`model` (the current describe model when not given)
 * and report the answer or the layer that failed. `save` makes it the describe model
 * when it answers.
 */
export async function testDescribeHelper(
  opts: {
    libraryDb: Db | null;
    jobsDb: Db;
    providerId?: string | null;
    model?: string | null;
    save?: boolean;
  },
): Promise<PhotoTestResult> {
  const registry = new ProviderRegistry();
  // A model being tried out leaves the current model's last test as it is, unless it is saved.
  const record = (r: PhotoTestResult): PhotoTestResult => (opts.save && !r.ok ? r : recordTest(opts.jobsDb, r));
  const testedAt = new Date().toISOString();
  let providerId: string | null = opts.providerId ?? null;
  let model: string | null = opts.model ?? null;

  const result = (r: Omit<PhotoTestResult, 'tested_at' | 'provider_id' | 'provider_name' | 'model' | 'saved'>): PhotoTestResult => ({
    ...r,
    provider_id: providerId,
    provider_name: providerId ? (registry.providerConfig(providerId)?.name ?? providerId) : null,
    model,
    tested_at: testedAt,
    saved: false,
  });
  const failed = (layer: PhotoTestLayer, message: string, imageKey: string | null = null): PhotoTestResult =>
    result({ ok: false, answer: null, image_key: imageKey, layer, message });

  try {
    const resolved = await resolveModel({ providerId, model, registry });
    providerId = resolved.providerId;
    model = resolved.model;
  } catch (e) {
    return record(failed('model', e instanceof Error ? e.message : String(e)));
  }
  if (!registry.hasProvider(providerId!)) {
    return record(failed('model', `There is no provider ${providerId} any more.`));
  }
  const provider = { name: registry.providerConfig(providerId!)?.name ?? providerId, where: registry.providerWhere(providerId!) };
  if (registry.needsPhotoConsent(providerId!)) {
    return record(failed('consent', aiFailureMessage({ layer: 'consent', model }, provider)));
  }

  if (!opts.libraryDb) return record(failed('photo', 'Fixer has no photos yet to test with.'));
  const photo = await pickPhoto(opts.libraryDb);
  if (!photo) {
    return record(
      failed('photo', 'Fixer found no photo it can read right now. Is the drive with your photos connected?'),
    );
  }

  const spec = buildDescriptionOpSpec(photo.path, {
    providerId,
    model,
    userPrompt: buildDescriptionUserPrompt(),
    silentCompression: photo.silentCompression,
    registry,
  });
  try {
    const call = (await spec.fnFactory())(registry.getClient(providerId!), model!);
    const structured = await spec.parseResponse(await call(), providerId!, model!);
    if (!descriptionStructuredIsValid(structured)) {
      return record(
        failed('answer', `${provider.name} answered, but not with a description of the photo.`, photo.key),
      );
    }
    let saved = false;
    if (opts.save) {
      registry.updateDefaults({ description: { provider: providerId, model } });
      saved = true;
    }
    return record({
      ...result({ ok: true, answer: summaryOf(structured as Record<string, unknown>), image_key: photo.key, layer: null, message: null }),
      saved,
    });
  } catch (e) {
    const failure = aiFailureOf(e);
    if (failure) return record(failed(failure.layer, aiFailureMessage({ ...failure, model }, provider), photo.key));
    const detail = e instanceof ProviderError ? e.message : e instanceof Error ? e.message : String(e);
    return record(failed('answer', `${provider.name} answered with an error: ${detail.slice(0, 200)}`, photo.key));
  } finally {
    await spec.cleanup?.();
  }
}

function recordTest(jobsDb: Db, r: PhotoTestResult): PhotoTestResult {
  upsertAiHelperTest(jobsDb, {
    capability: DESCRIBE_CAPABILITY,
    provider_id: r.provider_id,
    model: r.model,
    ok: r.ok,
    layer: r.layer,
    message: r.message,
    answer: r.answer,
    image_key: r.image_key,
    tested_at: r.tested_at,
  });
  return r;
}

export function lastDescribeTest(jobsDb: Db): AiHelperTestRow | null {
  return getAiHelperTest(jobsDb, DESCRIBE_CAPABILITY);
}
