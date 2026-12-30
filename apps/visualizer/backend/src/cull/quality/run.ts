/**
 * Run the deterministic quality cull over a selection of catalog photos: analyze each photo's preview
 * (reusing the cached analysis while the preview's mtime and the analyzer version are unchanged), run
 * the quality cull over the analysed photos in the selection's order, store each photo's outcome and
 * the run's summary.
 */
import { statSync } from 'node:fs';
import type { Db } from '../../db/connection.js';
import {
  finishQualityRun,
  insertQualityRun,
  upsertQualityAnalyses,
  upsertQualityResults,
  type QualityAnalysisInput,
} from '../../db/library/cull-quality.js';
import { libraryWrite } from '../../db/library/write.js';
import {
  ANALYZER_VERSION,
  analyzeImageFile,
  type QualityAnalysis,
} from './analysis.js';
import {
  runQualityCull,
  type AssetOutcome,
  type Bucket,
  type CullOutcome,
  type CullPreferences,
} from './cull.js';
import { getQualityPreferences } from '../../db/library/cull-quality.js';
import { getVisionCachedImage, VISION_CACHE_OVERSIZED_SENTINEL } from '../../db/library/vision-cache.js';

const ANALYZER = `cull-quality-${ANALYZER_VERSION}`;

/** How many previews are analysed at once. */
const ANALYZE_CONCURRENCY = 4;

export interface QualityCullRunOptions {
  jobId?: string | null;
  /** Preferences for this run; defaults to the library's stored cull preferences. */
  prefs?: Partial<CullPreferences>;
  /** Where a photo's preview is, when the caller resolved (or built) it; defaults to the vision cache row. */
  previewPath?: (key: string) => string | null;
  progress?: (pct: number, message: string) => void;
  isCancelled?: () => boolean;
}

function cachedPreviewPath(db: Db, key: string): string | null {
  const cache = getVisionCachedImage(db, key);
  const path = (cache?.compressed_path ?? '').trim();
  if (!path || path === VISION_CACHE_OVERSIZED_SENTINEL) return null;
  return path;
}

export interface QualityCullRunResult {
  run_id: number;
  total: number;
  skipped: number;
  thresholds: { blur: number; soft: number };
  median_lap: number | null;
  duplicate_groups: number;
  selected_count: number;
  prefs: CullPreferences;
  counts: Record<Bucket, number>;
  outcomes: AssetOutcome[];
}

interface ResolvedAsset {
  key: string;
  path: string;
  mtimeMs: number;
}

/** The EXIF-style capture time (`YYYY:MM:DD HH:MM:SS`) from a catalog `date_taken`, or null. */
export function catalogDateTimeOriginal(dateTaken: string | null | undefined): string | null {
  if (!dateTaken) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}:\d{2}:\d{2})/.exec(String(dateTaken));
  return m ? `${m[1]}:${m[2]}:${m[3]} ${m[4]}` : null;
}

function previewMtime(path: string): number | null {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return null;
  }
}

/** Analyze previews concurrently; each worker takes the next index from `cursor`. */
async function analyzeAll(
  assets: readonly ResolvedAsset[],
  cached: ReadonlyMap<string, { analysis: QualityAnalysis; dateTimeOriginal: string | null }>,
  onAnalyzed: (inputs: QualityAnalysisInput[]) => void,
  isCancelled: () => boolean,
): Promise<Map<string, { analysis: QualityAnalysis; dateTimeOriginal: string | null }>> {
  const out = new Map<string, { analysis: QualityAnalysis; dateTimeOriginal: string | null }>();
  const pending: QualityAnalysisInput[] = [];
  let cursor = 0;
  let failed = 0;
  const worker = async (): Promise<void> => {
    while (cursor < assets.length && !isCancelled()) {
      const asset = assets[cursor++]!;
      const hit = cached.get(asset.key);
      if (hit) {
        out.set(asset.key, hit);
        continue;
      }
      try {
        const { analysis, dateTimeOriginal } = await analyzeImageFile(asset.path);
        out.set(asset.key, { analysis, dateTimeOriginal });
        pending.push({
          image_key: asset.key,
          analysis,
          date_time_original: dateTimeOriginal,
          analyzer_version: ANALYZER,
          preview_mtime: asset.mtimeMs,
        });
        if (pending.length >= 50) onAnalyzed(pending.splice(0, pending.length));
      } catch {
        failed += 1;
      }
    }
  };
  await Promise.all(Array.from({ length: ANALYZE_CONCURRENCY }, worker));
  if (pending.length > 0) onAnalyzed(pending.splice(0, pending.length));
  void failed;
  return out;
}

/**
 * Run the quality cull over `keys` (album order = the order given). Returns null when cancelled.
 */
export async function runQualityCullOverKeys(
  db: Db,
  keys: readonly string[],
  opts: QualityCullRunOptions = {},
): Promise<QualityCullRunResult | null> {
  const isCancelled = opts.isCancelled ?? ((): boolean => false);
  const progress = opts.progress ?? ((): void => undefined);
  const uniqueKeys = [...new Set(keys)];
  progress(1, 'Preparing your photos');

  // 1. Resolve each photo's preview (building it from the original when missing).
  const resolved: ResolvedAsset[] = [];
  const cached = new Map<string, { analysis: QualityAnalysis; dateTimeOriginal: string | null }>();
  const cachedRows = db.prepare('SELECT * FROM cull_quality_analyses WHERE analyzer_version = ?').all(ANALYZER) as {
    image_key: string;
    analysis_json: string;
    date_time_original: string | null;
    preview_mtime: number | null;
  }[];
  const cachedByKey = new Map(cachedRows.map((r) => [String(r.image_key), r]));
  const dateTakenStmt = db.prepare('SELECT date_taken FROM images WHERE key = ?');

  const pathFor = opts.previewPath ?? ((key: string): string | null => cachedPreviewPath(db, key));
  for (const [i, key] of uniqueKeys.entries()) {
    if (isCancelled()) return null;
    let path: string | null = null;
    try {
      path = pathFor(key);
    } catch {
      path = null;
    }
    if (path === null) continue;
    const mtimeMs = previewMtime(path);
    resolved.push({ key, path, mtimeMs: mtimeMs ?? 0 });
    const row = cachedByKey.get(key);
    if (row && mtimeMs !== null && row.preview_mtime === mtimeMs) {
      try {
        cached.set(key, {
          analysis: JSON.parse(row.analysis_json) as QualityAnalysis,
          dateTimeOriginal: row.date_time_original,
        });
      } catch {
        // Corrupt cache row: analyse again.
      }
    }
    if ((i + 1) % 25 === 0 || i + 1 === uniqueKeys.length) {
      progress(2 + Math.trunc((3 * (i + 1)) / Math.max(uniqueKeys.length, 1)), `Preparing ${i + 1}/${uniqueKeys.length} previews`);
    }
  }
  if (isCancelled()) return null;

  // 2. Analyse the previews not already cached.
  progress(5, 'Measuring photos');
  const analyses = await analyzeAll(
    resolved,
    cached,
    (inputs) => libraryWrite(db, () => upsertQualityAnalyses(db, inputs)),
    isCancelled,
  );
  if (isCancelled()) return null;
  progress(60, 'Choosing your keepers');

  // 3. Assemble the album in selection order; a preview with no capture time falls back to the catalog's.
  const assets = resolved
    .filter((a) => analyses.has(a.key))
    .map((a) => {
      const hit = analyses.get(a.key)!;
      const dateTaken = dateTakenStmt.get(a.key) as { date_taken: string | null } | undefined;
      return {
        key: a.key,
        analysis: hit.analysis,
        dateTimeOriginal: hit.dateTimeOriginal ?? catalogDateTimeOriginal(dateTaken?.date_taken),
        closedEyes: false,
      };
    });

  const prefs = opts.prefs ?? getQualityPreferences(db);
  const outcome: CullOutcome = runQualityCull(assets, prefs);
  const counts = Object.fromEntries(
    ['selected', 'highlights', 'duplicates', 'blurred', 'closed_eyes', 'maybe', 'unrated'].map((b) => [
      b,
      outcome.assets.filter((a) => a.bucket === b).length,
    ]),
  ) as Record<Bucket, number>;
  const laps = assets.map((a) => a.analysis.laplacian).filter((v) => Number.isFinite(v)).sort((x, y) => x - y);
  const medianLap = laps.length ? laps[Math.floor(laps.length / 2)]! : null;

  const runId = libraryWrite(db, () => {
    const id = insertQualityRun(db, opts.jobId ?? null);
    upsertQualityResults(db, id, outcome.assets);
    finishQualityRun(db, id, {
      total: outcome.assets.length,
      skipped: uniqueKeys.length - outcome.assets.length,
      thresholds: outcome.thresholds,
      median_lap: medianLap,
      duplicate_groups: outcome.duplicateGroupCount,
      selected_count: outcome.selectedCount,
      prefs: outcome.prefs,
      counts,
    });
    return id;
  });
  progress(
    100,
    outcome.prefs.cull_type === 'auto'
      ? `Chose ${outcome.selectedCount} of ${outcome.assets.length}`
      : `Checked ${outcome.assets.length}`,
  );

  return {
    run_id: runId,
    total: outcome.assets.length,
    skipped: uniqueKeys.length - outcome.assets.length,
    thresholds: outcome.thresholds,
    median_lap: medianLap,
    duplicate_groups: outcome.duplicateGroupCount,
    selected_count: outcome.selectedCount,
    prefs: outcome.prefs,
    counts,
    outcomes: outcome.assets,
  };
}
