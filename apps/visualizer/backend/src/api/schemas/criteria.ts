/** Criteria API models (`/api/criteria*`): culling profiles, the Forecast and perspectives, with versions. */
import { z } from '@hono/zod-openapi';
import { ProfileDefinitionSchema, ProfileRuleSchema } from './culling-profiles.js';
import { ScoreForecastQuestionSchema } from './score-forecast-questions.js';

export const ProfilesCombineSchema = z.enum(['any', 'all']).openapi('ProfilesCombine');

export const CriterionKindSchema = z.enum(['culling_profile', 'forecast', 'perspective']).openapi('CriterionKind');

export const ProfileContentSchema = z
  .object({ name: z.string(), definition: ProfileDefinitionSchema, rule: ProfileRuleSchema })
  .openapi('ProfileContent');

export const ForecastContentSchema = z
  .object({
    questions: z.array(ScoreForecastQuestionSchema),
    enabled: z.boolean(),
    threshold: z.number().openapi({ description: 'Keep a photo whose highest chance of reaching high_from_level is at least this' }),
    high_from_level: z.number().int(),
  })
  .openapi('ForecastContent');

export const PerspectiveContentSchema = z
  .object({ display_name: z.string(), description: z.string(), prompt_markdown: z.string() })
  .openapi('PerspectiveContent');

const SavedVersion = {
  version: z.number().int(),
  saved_at: z.string(),
  by_fixer: z.boolean().openapi({ description: "The current version is Fixer's own" }),
  has_fixer_version: z.boolean().openapi({ description: "Fixer ships a version it can be restored to" }),
};

export const CriteriaProfile = z
  .object({ slug: z.string(), active: z.boolean(), measured: z.boolean(), ...SavedVersion, content: ProfileContentSchema })
  .openapi('CriteriaProfile');

export const CriteriaForecast = z.object({ ...SavedVersion, content: ForecastContentSchema }).openapi('CriteriaForecast');

export const CriteriaPerspective = z
  .object({ slug: z.string(), active: z.boolean(), ...SavedVersion, content: PerspectiveContentSchema })
  .openapi('CriteriaPerspective');

export const CullingSetupSchema = z
  .object({
    active_profiles: z.array(z.string()).openapi({ description: 'In the order they run' }),
    culling_profiles_enabled: z.boolean(),
    culling_profiles_filter_enabled: z.boolean(),
    profiles_combine: ProfilesCombineSchema.default('any').openapi({
      description: 'With several active profiles: set a photo aside when any says so, or only when all do',
    }),
  })
  .openapi('CullingSetup');

export const CriterionRef = z
  .object({ kind: CriterionKindSchema, subject: z.string(), name: z.string(), version: z.number().int() })
  .openapi('CriterionRef');

export const CriteriaMadeUnder = z
  .object({
    made_under: z.array(CriterionRef),
    current: z.array(CriterionRef),
    outdated: z.boolean(),
    decided_at: z.string().nullable(),
    chosen_for_run: z.boolean().openapi({
      description: 'The culling profiles were chosen for one run; current holds the same criteria at their current versions',
    }),
    redecidable: z.number().int().openapi({
      description: 'Photos a re-decide under current decides from answers already stored, with no AI',
    }),
  })
  .openapi('CriteriaMadeUnder');

export const CheckedScope = z
  .object({
    job_id: z.string().nullable().openapi({ description: 'The culling run these photos come from; null for every photo checked' }),
    name: z.string().nullable(),
    photos: z.number().int(),
  })
  .openapi('CheckedScope');

export const CriteriaOverview = z
  .object({
    profiles: z.array(CriteriaProfile),
    setup: CullingSetupSchema,
    forecast: CriteriaForecast,
    perspectives: z.array(CriteriaPerspective),
    checked: CheckedScope.extend({ made_under: CriteriaMadeUnder.nullable() }),
  })
  .openapi('CriteriaOverview');

export const CriterionVersionSchema = z
  .object({
    version: z.number().int(),
    change: z.string(),
    by_fixer: z.boolean(),
    created_at: z.string(),
    current: z.boolean(),
    content: z.union([ProfileContentSchema, ForecastContentSchema, PerspectiveContentSchema]),
  })
  .openapi('CriterionVersion');

export const CriterionHistory = z
  .object({
    versions: z.array(CriterionVersionSchema).openapi({ description: 'Newest first' }),
    fixer: z
      .union([ProfileContentSchema, ForecastContentSchema, PerspectiveContentSchema])
      .nullable()
      .openapi({ description: "Fixer's own version, to restore; null when Fixer ships none" }),
  })
  .openapi('CriterionHistory');

export const CriteriaDraftSchema = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('culling_profile'), subject: z.string(), content: ProfileContentSchema }),
    z.object({ kind: z.literal('forecast'), content: ForecastContentSchema }),
    z.object({ kind: z.literal('perspective'), subject: z.string(), content: PerspectiveContentSchema }),
    z.object({ kind: z.literal('setup') }).extend(CullingSetupSchema.shape),
  ])
  .openapi('CriteriaDraft');

export const ForecastQuestionFollowSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    linked: z.boolean().openapi({ description: 'False when written by hand: Fixer leaves it as it is' }),
    before: ScoreForecastQuestionSchema,
    after: ScoreForecastQuestionSchema.nullable().openapi({ description: 'Written from the edited rubric; null when written by hand' }),
  })
  .openapi('ForecastQuestionFollow');

export const CriteriaEffectRequest = z.object({ draft: CriteriaDraftSchema }).openapi('CriteriaEffectRequest');

const DraftWorkSchema = z
  .object({
    instant: z
      .object({ to_kept: z.number().int(), to_set_aside: z.number().int() })
      .nullable()
      .openapi({ description: 'Known at once from stored answers; null while some photos need new answers' }),
    answers_needed: z.number().int(),
    scores_needed: z.number().int(),
    estimate: z.object({ seconds: z.number().int(), basis: z.enum(['measured', 'typical']) }),
  })
  .openapi('CriteriaDraftWork');

export const CriteriaEffectResponse = DraftWorkSchema.extend({
  scope: CheckedScope,
  forecast_questions: z
    .array(ForecastQuestionFollowSchema)
    .openapi({ description: 'A rubric draft: the Forecast questions that follow the perspective, before and after' }),
  with_forecast_update: DraftWorkSchema.nullable().openapi({
    description: 'A rubric draft with questions that follow it: the effect when they are updated too',
  }),
}).openapi('CriteriaEffect');

export const SaveCriteriaRequest = z
  .object({
    draft: CriteriaDraftSchema,
    note: z.string().optional().openapi({ description: 'What changed, when the photographer went back to a version or restored Fixer’s' }),
    update_forecast: z
      .boolean()
      .optional()
      .openapi({ description: 'A rubric save also updates the Forecast questions that follow it' }),
  })
  .openapi('SaveCriteriaRequest');

export const SaveCriteriaResponse = z
  .object({
    version: z.number().int().nullable().openapi({ description: 'The new version; null for which profiles run' }),
    forecast_version: z
      .number()
      .int()
      .nullable()
      .openapi({ description: 'The Forecast version the save made by updating its questions; null when it did not' }),
  })
  .openapi('SaveCriteriaResponse');

export const CriteriaValidationError = z
  .object({ error: z.string(), validation_errors: z.array(z.object({ field: z.string(), message: z.string() })) })
  .openapi('CriteriaValidationError');
