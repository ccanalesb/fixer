/**
 * One photo's cull, stored: new stage answers (if any), every current stage's verdict re-decided, and
 * the summary row — in one `libraryWrite`, so a photo is never half-decided.
 *
 * The culling job and the re-decide job both end here; re-decide passes no
 * new answers and so never needs a model.
 */
import type { Db } from '../db/connection.js';
import type { PipelineSetting } from '../db/library/cull-pipeline.js';
import { updateStageDecision, upsertStageAnswer } from '../db/library/cull-stages.js';
import { upsertCullVerdict } from '../db/library/cull-verdicts.js';
import { isSetAsideByHand } from '../db/library/sent-by-hand.js';
import { libraryWrite } from '../db/library/write.js';
import { decidePhoto, type LocalSignalInput } from './decide.js';
import type { PhotoDecision, ResolvedStage, StageAnswers } from './types.js';
import { sharpnessReadout } from '../db/library/frame-substance.js';
import { facesPoseReadout } from '../db/library/face-pose.js';
import { eyeStateReadout } from '../db/library/eye-state.js';
import { cullPickReadout } from '../db/library/cull-signal.js';

/** Every local signal's stored readout for one photo, the Cull pick included. */
export function localSignalInput(db: Db, imageKey: string): LocalSignalInput {
  return {
    sharpness: sharpnessReadout(db, imageKey),
    facesPose: facesPoseReadout(db, imageKey),
    eyeState: eyeStateReadout(db, imageKey),
    cullPick: cullPickReadout(db, imageKey),
  };
}

/**
 * Pending reason of a photo a stage's endpoint stopped answering on. Kept whatever the verdict (a photo
 * sent by hand is `passed` and still stopped it), so the next fresh job asks it last.
 */
export const ENDPOINT_DOWN_REASON = 'endpoint_down';

export function asksLast(pendingReason: string | undefined): boolean {
  return pendingReason === ENDPOINT_DOWN_REASON;
}

/** Everything a decision depends on, resolved once per run. */
export interface CullContext {
  stages: ResolvedStage[];
  pipeline: PipelineSetting;
  /** False when the Score forecast has no model identity (off, never answered): the profile decides alone. */
  scoreForecastAvailable: boolean;
}

/** The current stage versions a summary was decided under, as stored on the summary row. */
export function stageVersionIds(ctx: CullContext): number[] {
  return ctx.stages.map((s) => s.versionId);
}

export interface FreshAnswers {
  answers: Record<string, StageAnswers>;
  source: 'job' | 'import';
  /** The endpoint that answered (`this_app` or its URL), one for all or by stage key. */
  producedBy: string | Readonly<Record<string, string>>;
  imagePath: string;
  imageSignature: string | null;
}

export interface StorePhotoArgs {
  imageKey: string;
  /** Answers already stored under the current stage versions. */
  stored: Record<string, StageAnswers>;
  fresh?: FreshAnswers;
  sentByHand: boolean;
  /** Read from the photo's actions when not given. */
  setAsideByHand?: boolean;
  runId: number | null;
  pendingReason?: string;
}

export function decideAndStorePhoto(db: Db, ctx: CullContext, args: StorePhotoArgs): PhotoDecision {
  const fresh = args.fresh?.answers ?? {};
  const answers = { ...args.stored, ...fresh };
  const decision = decidePhoto(ctx.pipeline.config, ctx.stages, answers, {
    sentByHand: args.sentByHand,
    setAsideByHand: args.setAsideByHand ?? isSetAsideByHand(db, args.imageKey),
    scoreForecastAvailable: ctx.scoreForecastAvailable,
    localSignals: localSignalInput(db, args.imageKey),
  });
  libraryWrite(db, () => {
    for (const stage of ctx.stages) {
      const d = decision.stages[stage.stageKey];
      if (!d) continue;
      if (fresh[stage.stageKey] && args.fresh) {
        if (args.runId === null) throw new Error('new stage answers need a cull run');
        upsertStageAnswer(db, {
          imageKey: args.imageKey,
          stageVersionId: stage.versionId,
          answers: fresh[stage.stageKey]!,
          verdict: d.verdict,
          decision: d.detail,
          pipelineSettingVersion: ctx.pipeline.version,
          source: args.fresh.source,
          producedBy:
            typeof args.fresh.producedBy === 'string' ? args.fresh.producedBy : (args.fresh.producedBy[stage.stageKey] ?? ''),
          imagePath: args.fresh.imagePath,
          imageSignature: args.fresh.imageSignature,
          runId: args.runId,
        });
      } else {
        updateStageDecision(db, args.imageKey, stage.versionId, d.verdict, d.detail, ctx.pipeline.version);
      }
    }
    upsertCullVerdict(db, {
      imageKey: args.imageKey,
      verdict: decision.verdict,
      filteredBy: decision.filteredBy,
      filteredByStageKey: decision.filteredByStageKey,
      filteredBySignal: decision.filteredBySignal,
      cullingProfileVerdict: decision.cullingProfileVerdict,
      sentByHand: args.sentByHand,
      pendingStages: decision.pendingStages,
      pendingReason:
        decision.verdict === 'pending'
          ? (args.pendingReason ?? '')
          : asksLast(args.pendingReason)
            ? args.pendingReason!
            : '',
      scoreForecastOff: !ctx.scoreForecastAvailable || !ctx.pipeline.config.score_forecast.enabled,
      scoreForecastP8: decision.scoreForecastP8,
      pipelineSettingVersion: ctx.pipeline.version,
      stageVersionIds: stageVersionIds(ctx),
      runId: args.runId,
    });
  });
  return decision;
}
