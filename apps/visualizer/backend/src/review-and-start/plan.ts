/**
 * The plan for a work request, before anything runs: how many photos, what each capability reuses and
 * what is new, the model and criteria each uses, whether it can run, and how long it takes.
 *
 * Read-only apart from seeding the culling defaults a new library lacks, which every run does first.
 */
import type { Db } from '../db/connection.js';
import { stagesOn } from '../cull/stage-models.js';
import { profilesCombine } from '../cull/default-pipeline.js';
import { configForRun, isRunChoice, pipelineSettingForRun, type RunProfileChoice } from '../cull/run-pipeline.js';
import { readStages } from '../cull/stages.js';
import { resolveLibraryStages, type ResolveStageResult } from '../cull/stage-resolver.js';
import { selectPhotosToCull } from '../cull/select.js';
import type { ProfilesCombine, StageKind } from '../cull/types.js';
import { getCurrentPipelineSetting } from '../db/library/cull-pipeline.js';
import { syncStagesForPipeline } from '../db/library/cull-sync-stages.js';
import { readStoredStageModelIds } from '../db/library/cull-stages.js';
import { rolledBack } from '../db/library/write.js';
import { canonicalJson } from '../utils/canonical-json.js';
import { listCullProfiles } from '../db/library/cull-profiles-read.js';
import { currentCriterionVersion } from '../db/library/criterion-versions.js';
import { FORECAST_SUBJECT } from '../criteria/content.js';
import { seedCullingDefaults } from '../db/library/cull-profiles.js';
import { listCulledImageKeys } from '../db/library/cull-verdicts.js';
import { loadPhotoDecisions } from '../db/library/photo-decisions.js';
import { listPerspectives } from '../db/library/scores.js';
import {
  resolveDateWindow,
  resolveFolderScope,
  selectCatalogKeys,
  selectCatalogKeysMissingVisualTags,
} from '../jobs/handlers/common.js';
import { selectKeysWithDescribeWork, selectKeysWithScoreWork } from '../jobs/handlers/work-keys.js';
import { dropFilteredPhotosFromDescribeAndScoringSelection } from '../jobs/handlers/common.js';
import { resolveModel } from '../providers/resolution.js';
import { ProviderRegistry } from '../providers/registry.js';
import { listSystemOneModels, SystemOneError, THIS_APP_ENDPOINT } from '../systemone/client.js';
import { estimateRun, type RunEstimate } from './estimate.js';
import { scopeMetadata, type WorkRequest } from './request.js';

export type Repair = 'turn_provider_on' | 'ai_helpers' | 'criteria';

export interface Readiness {
  ready: boolean;
  /** What stops it, in plain words; null when ready. */
  message: string | null;
  /** Where it is fixed: in place (turn a provider back on), in AI helpers, or in Criteria. */
  repair: Repair | null;
  /** The provider `turn_provider_on` turns back on. */
  provider_id: string | null;
}

export interface PlanModel {
  provider_id: string | null;
  provider_name: string | null;
  model: string | null;
  /** Chosen on Review and start for this run only. */
  for_this_run: boolean;
}

export interface CapabilityCounts {
  /** Photos in scope whose current work is kept as it is. */
  reused: number;
  /** Photos this run works on. */
  new: number;
}

export interface WorkPlan {
  photos: number;
  cull: CapabilityCounts & {
    on: boolean;
    /** The culling profiles this run uses. */
    profiles: { slug: string; name: string; version: number }[];
    /** Every culling profile the run can choose from; `active` ones run unless the run chooses others. */
    choosable: { slug: string; name: string; version: number; active: boolean }[];
    /** How the profiles this run uses combine. */
    combine: ProfilesCombine;
    /** The run chose other profiles or another combination than Criteria's, for itself only. */
    for_this_run: boolean;
    forecast: boolean;
    /** The Forecast version this run asks, as Criteria shows it; null when the Forecast is off. */
    forecast_version: number | null;
    model: string | null;
    readiness: Readiness;
    redecide_only: boolean;
    /** Photos in scope decided again from stored answers, no AI. */
    redecided: number;
    /** Photos in scope whose stored answers are out of date: they need new answers from the AI. */
    answers_needed: number;
    /** Photos in scope culling leaves alone in this run: not decided, and nothing else to do on them. */
    left: number;
  };
  describe: CapabilityCounts & { chosen: boolean; model: PlanModel; readiness: Readiness };
  score: CapabilityCounts & {
    chosen: boolean;
    model: PlanModel;
    perspectives: { slug: string; name: string }[];
    readiness: Readiness;
  };
  /** Every chosen capability can run. */
  ready: boolean;
  estimate: RunEstimate;
}

const READY: Readiness = { ready: true, message: null, repair: null, provider_id: null };
const notReady = (message: string, repair: Repair, provider_id: string | null = null): Readiness => ({
  ready: false,
  message,
  repair,
  provider_id,
});

const STAGE_LABEL: Record<StageKind, string> = {
  culling_profile: 'The Decide profile',
  score_forecast: 'The Score forecast',
};

function stageReadiness(kind: StageKind, s: ResolveStageResult): Readiness {
  if (!s.on || s.problem === null) return READY;
  const who = STAGE_LABEL[kind];
  switch (s.problem) {
    case 'parked':
      return notReady(`${s.provider_name ?? s.endpoint} is turned off, so ${who.toLowerCase()} cannot run.`, 'turn_provider_on', s.endpoint);
    case 'removed':
      return notReady(`${who} uses a provider that was removed.`, 'ai_helpers');
    case 'converting':
      // Not a stop: the run waits for it, and nothing else runs on a photo before culling.
      return {
        ready: true,
        message: `${who} waits for ${s.model ?? 'its model'}, still being prepared on this Mac. Nothing else runs on a photo before it.`,
        repair: null,
        provider_id: null,
      };
    case 'no_questions':
      return notReady(`${who} has no questions yet.`, 'criteria');
    default:
      return notReady(`${who} has no model yet.`, 'ai_helpers');
  }
}

const STAGE_PROBE_TIMEOUT_MS = 3000;

/** A stage on a System One endpoint is ready only when the endpoint answers and offers its model. */
async function stageAnswers(kind: StageKind, s: ResolveStageResult, registry: ProviderRegistry): Promise<Readiness> {
  if (!s.on || s.problem !== null || !s.systemOne || s.endpoint === THIS_APP_ENDPOINT) return READY;
  const name = registry.providerConfig(s.endpoint)?.name ?? s.systemOne.label;
  const who = STAGE_LABEL[kind].toLowerCase();
  let listed;
  try {
    listed = await listSystemOneModels(s.systemOne, { timeoutMs: STAGE_PROBE_TIMEOUT_MS });
  } catch (e) {
    if (!(e instanceof SystemOneError)) throw e;
    if (e.failure === 'refused') return notReady(`${name} refused the key, so ${who} cannot run.`, 'ai_helpers');
    return notReady(`${name} is not answering, so ${who} cannot run.`, 'ai_helpers');
  }
  if (!listed.some((m) => m.name === s.model)) {
    return notReady(`${name} does not offer ${s.model}, so ${who} cannot run.`, 'ai_helpers');
  }
  return READY;
}

function stageModelLabel(s: ResolveStageResult, registry: ProviderRegistry): string | null {
  if (!s.on) return null;
  const where =
    s.endpoint === THIS_APP_ENDPOINT
      ? 'this Mac'
      : (s.provider_name ?? registry.providerConfig(s.endpoint)?.name ?? s.endpoint);
  return `${s.model ?? 'no model'} (${where})`;
}

/** The describe and score model, and whether it answers. Scoring uses the same model as describing. */
async function visionModel(
  request: WorkRequest,
  registry: ProviderRegistry,
): Promise<{ model: PlanModel; readiness: Readiness }> {
  const forThisRun = request.model !== null;
  const none: PlanModel = { provider_id: null, provider_name: null, model: null, for_this_run: forThisRun };
  let providerId: string;
  let model: string;
  try {
    const resolved = await resolveModel({
      providerId: request.model?.provider_id ?? null,
      model: request.model?.model ?? null,
      registry,
    });
    providerId = resolved.providerId;
    model = resolved.model;
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return {
      model: none,
      readiness: notReady(
        registry.providerIds.length === 0 ? 'No AI helper is connected to describe and score photos.' : detail,
        'ai_helpers',
      ),
    };
  }
  const cfg = registry.providerConfig(providerId);
  const name = cfg?.name ?? providerId;
  const planModel: PlanModel = { provider_id: providerId, provider_name: name, model, for_this_run: forThisRun };
  if (!cfg) return { model: planModel, readiness: notReady(`${name} is no longer set up.`, 'ai_helpers') };
  if (cfg.enabled === false) {
    return { model: planModel, readiness: notReady(`${name} is turned off.`, 'turn_provider_on', providerId) };
  }
  if (!registry.isCascadeEligible(providerId)) {
    return { model: planModel, readiness: notReady(`${name} has no key.`, 'ai_helpers') };
  }
  if (registry.needsPhotoConsent(providerId)) {
    return {
      model: planModel,
      readiness: notReady(`You haven't agreed to send photos to ${name}.`, 'ai_helpers'),
    };
  }
  const probe = await registry.probeConnection(providerId);
  if (!probe.ok) {
    const detail = probe.detail ? `: ${probe.detail}.` : '.';
    return { model: planModel, readiness: notReady(`${name} is not answering${detail}`, 'ai_helpers') };
  }
  return { model: planModel, readiness: READY };
}

/** Photos the request covers, as `(key, 'catalog')` pairs. */
export function scopePairs(db: Db, request: WorkRequest, opts: { excludeVoidSubstance?: boolean } = {}): [string, string][] {
  const metadata = scopeMetadata(request);
  const { months, year } = resolveDateWindow(metadata);
  let pairs = selectCatalogKeys(db, {
    months,
    year,
    minRating: request.min_rating,
    folder: resolveFolderScope(metadata),
    undescribedOnly: false,
    excludeVoidSubstance: opts.excludeVoidSubstance,
  });
  if (request.scope.kind === 'selection') {
    const chosen = new Set(request.scope.image_keys ?? []);
    pairs = pairs.filter(([k]) => chosen.has(k));
  }
  return pairs;
}

function describeWorkKeys(db: Db, request: WorkRequest, pairs: [string, string][]): string[] {
  if (request.backfill_visual_tags && !request.redo.describe) {
    const metadata = scopeMetadata(request);
    const { months, year } = resolveDateWindow(metadata);
    const inScope = new Set(pairs.map(([k]) => k));
    return selectCatalogKeysMissingVisualTags(db, {
      months,
      year,
      minRating: request.min_rating,
      folder: resolveFolderScope(metadata),
    })
      .map(([k]) => k)
      .filter((k) => inScope.has(k));
  }
  return selectKeysWithDescribeWork(db, { force: request.redo.describe }, pairs);
}

/** Photos the run still has culling work for, under its own choice of profiles; nothing is kept. */
function cullWork(db: Db, choice: RunProfileChoice, keys: readonly string[]): { keys: string[]; needsAnswers: Set<string> } {
  return rolledBack(db, () => {
    const pipeline = pipelineSettingForRun(db, choice);
    const modelIds = readStoredStageModelIds(db);
    const stages = isRunChoice(db, pipeline.version)
      ? syncStagesForPipeline(db, pipeline.config, modelIds)
      : readStages(db, pipeline).stages;
    return selectPhotosToCull(db, { pipeline, stages, scoreForecastAvailable: modelIds.score_forecast !== null }, keys);
  });
}

export async function planWorkRequest(db: Db, request: WorkRequest): Promise<WorkPlan> {
  seedCullingDefaults(db);
  const registry = new ProviderRegistry();
  const pairs = scopePairs(db, request);
  const photos = pairs.length;

  const describeNew = request.describe ? describeWorkKeys(db, request, pairs) : [];
  const scoreMeta = { force: request.redo.score, perspective_slugs: request.perspective_slugs ?? undefined };
  const scoreNew = request.score ? selectKeysWithScoreWork(db, scoreMeta, pairs) : [];

  // Culling checks every photo in scope not decided under the run's criteria; redone, every photo in scope.
  const choice: RunProfileChoice = { profiles: request.culling_profiles, combine: request.profiles_combine };
  const current = getCurrentPipelineSetting(db).config;
  const config = configForRun(db, current, choice);
  const resolved = resolveLibraryStages(db, { registry, config });
  const on = stagesOn(config);
  const cullOn = on.culling_profile || on.score_forecast;
  const nonVoid = scopePairs(db, request, { excludeVoidSubstance: true }).map(([k]) => k);
  const nonVoidKeys = new Set(nonVoid);
  let cullNew = 0;
  let cullReused = 0;
  let redecided = 0;
  let answersNeeded = 0;
  let cullLeft = 0;
  let describeWork = describeNew;
  let scoreWork = scoreNew;
  if (cullOn && request.redecide_only) {
    const culled = new Set(listCulledImageKeys(db));
    const { needsAnswers } = cullWork(db, choice, nonVoid);
    const decided = nonVoid.filter((k) => culled.has(k));
    answersNeeded = decided.filter((k) => needsAnswers.has(k)).length;
    redecided = decided.length - answersNeeded;
    cullReused = nonVoid.length - decided.length;
  } else if (cullOn) {
    const work = cullWork(db, choice, nonVoid);
    const undecided = work.keys;
    answersNeeded = undecided.filter((k) => work.needsAnswers.has(k)).length;
    redecided = undecided.length - answersNeeded;
    const toCheck = new Set(request.redo.cull ? nonVoid : undecided);
    cullNew = toCheck.size;
    // A photo kept or set aside by you is decided, though culling would still check it.
    const decisions = loadPhotoDecisions(db, nonVoid);
    cullReused = nonVoid.filter((k) => !toCheck.has(k) && decisions.get(k)?.decision !== 'not_checked').length;
    cullLeft = photos - cullNew - cullReused;
    // Describing and scoring run on the photos culling keeps: those it checks now and those already kept.
    const notChecked = pairs.filter(([k]) => !toCheck.has(k) && nonVoidKeys.has(k));
    const keptBefore = new Set(dropFilteredPhotosFromDescribeAndScoringSelection(db, notChecked).kept.map(([k]) => k));
    const runsOn = (k: string) => toCheck.has(k) || keptBefore.has(k);
    describeWork = describeNew.filter(runsOn);
    scoreWork = scoreNew.filter(runsOn);
  }
  const all = listCullProfiles(db).map((p) => ({
    slug: p.slug,
    name: p.name,
    version: currentCriterionVersion(db, 'culling_profile', p.slug)?.version ?? p.version,
  }));
  const profiles = on.culling_profile
    ? config.culling_profiles.flatMap((c) => all.filter((p) => p.slug === c.profile_slug))
    : [];
  const choosable = current.culling_profiles_enabled
    ? all.map((p) => ({ ...p, active: current.culling_profiles.some((c) => c.profile_slug === p.slug) }))
    : [];
  const stageReadinesses = [
    stageReadiness('culling_profile', resolved.culling_profile),
    stageReadiness('score_forecast', resolved.score_forecast),
  ];
  const stageLabels = [
    stageModelLabel(resolved.culling_profile, registry),
    stageModelLabel(resolved.score_forecast, registry),
  ].filter((x): x is string => x !== null);
  const cullModel = [...new Set(stageLabels)].join(' · ');
  const forecastVersion = on.score_forecast ? (currentCriterionVersion(db, 'forecast', FORECAST_SUBJECT)?.version ?? null) : null;

  const active = listPerspectives(db, { activeOnly: true });
  const chosenSlugs = request.perspective_slugs?.length ? new Set(request.perspective_slugs) : null;
  const perspectives = active
    .filter((p) => chosenSlugs === null || chosenSlugs.has(p.slug))
    .map((p) => ({ slug: p.slug, name: p.display_name }));

  // Callers may close `db` once this yields: every read comes before the first await.
  if (cullOn && !request.redecide_only && stageReadinesses.every((r) => r.ready)) {
    stageReadinesses.push(
      ...(await Promise.all([
        stageAnswers('culling_profile', resolved.culling_profile, registry),
        stageAnswers('score_forecast', resolved.score_forecast, registry),
      ])),
    );
  }
  const cullReadiness =
    stageReadinesses.find((r) => !r.ready) ?? stageReadinesses.find((r) => r.message !== null) ?? READY;

  const needsVision = request.describe || request.score;
  const vision = needsVision
    ? await visionModel(request, registry)
    : { model: { provider_id: null, provider_name: null, model: null, for_this_run: false }, readiness: READY };
  const scoreReadiness =
    request.score && perspectives.length === 0
      ? notReady('No perspective is active to score through.', 'criteria')
      : vision.readiness;

  const describeReadiness = request.describe ? vision.readiness : READY;
  const scoreLineReadiness = request.score ? scoreReadiness : READY;
  const ready = (request.redecide_only || cullReadiness.ready) && describeReadiness.ready && scoreLineReadiness.ready;

  return {
    photos,
    cull: {
      on: cullOn,
      profiles,
      choosable,
      combine: profilesCombine(config),
      for_this_run: canonicalJson(config) !== canonicalJson(current),
      forecast: on.score_forecast,
      forecast_version: forecastVersion,
      model: cullModel || null,
      readiness: cullOn && !request.redecide_only ? cullReadiness : READY,
      reused: cullReused,
      new: cullNew,
      redecide_only: request.redecide_only,
      redecided,
      answers_needed: answersNeeded,
      left: cullLeft,
    },
    describe: {
      chosen: request.describe,
      model: vision.model,
      readiness: describeReadiness,
      reused: request.describe ? photos - describeNew.length : 0,
      new: describeWork.length,
    },
    score: {
      chosen: request.score,
      model: vision.model,
      perspectives,
      readiness: scoreLineReadiness,
      reused: request.score ? photos - scoreNew.length : 0,
      new: scoreWork.length,
    },
    ready,
    estimate: estimateRun({
      cull: cullNew,
      describe: describeWork.length,
      score: scoreWork.length * Math.max(perspectives.length, 1),
    }),
  };
}
