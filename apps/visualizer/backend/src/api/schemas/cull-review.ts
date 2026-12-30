import { z } from '@hono/zod-openapi';
import { QualityOutcomeResponse } from './catalog.js';

export const CullUserActionSchema = z.enum([
  'sent_by_hand',
  'set_aside_by_hand',
  'agrees_with_filter',
  'should_have_been_filtered',
]);

export const DecidingCriterionSchema = z
  .object({
    kind: z.enum(['culling_profile', 'score_forecast']),
    subject: z.string().openapi({ description: "The Decide profile's slug, or `forecast`: where Criteria edits it" }),
    name: z.string().nullable().openapi({ description: "The Decide profile's name; null for the Forecast" }),
    version: z.number().int().nullable(),
    is_current: z.boolean(),
    questions: z.array(z.object({ name: z.string(), text: z.string() }).strict()),
  })
  .strict()
  .openapi('DecidingCriterion');

export const DimensionHighlight = z
  .object({
    slug: z.string(),
    name: z.string(),
    levels: z.array(z.object({ level: z.number().int(), fails: z.boolean(), strong: z.boolean() })),
  })
  .strict();

export const CullReviewProfileBlock = z
  .object({
    slug: z.string(),
    name: z.string(),
    level_sets: z.array(
      z.object({
        id: z.string(),
        dimensions: z.array(DimensionHighlight),
      }),
    ),
  })
  .strict();

export const CullReviewRow = z
  .object({
    image_key: z.string(),
    filename: z.string(),
    date_taken: z.string().nullable(),
    filtered_by: z.enum(['culling_profile', 'score_forecast']).nullable(),
    filtered_by_signal: z.string().nullable(),
    score_forecast_p8: z.number().nullable(),
    profile: CullReviewProfileBlock,
    completion: z.enum(['none', 'some', 'all']),
    needs_send_work: z.boolean(),
    thumbnail_url: z.string(),
  })
  .strict()
  .openapi('CullReviewRow');

export const CullReviewListResponse = z
  .object({
    data: z.array(CullReviewRow),
    total: z.number().int(),
    limit: z.number().int(),
    offset: z.number().int(),
  })
  .strict()
  .openapi('CullReviewListResponse');

export const CullReviewSummaryResponse = z
  .object({
    not_passed_count: z.number().int(),
    sent_manually_count: z.number().int(),
    tab_counts: z.object({
      all: z.number().int(),
      culling_profile: z.number().int(),
      score_forecast: z.number().int(),
    }),
    last_checked_at: z.string().nullable(),
  })
  .strict()
  .openapi('CullReviewSummaryResponse');

export const QualityBucketCounts = z
  .object({
    selected: z.number().int(),
    highlights: z.number().int(),
    duplicates: z.number().int(),
    blurred: z.number().int(),
    closed_eyes: z.number().int(),
    maybe: z.number().int(),
    unrated: z.number().int(),
  })
  .strict()
  .openapi('QualityBucketCounts');

export const CullQualityPreferences = z
  .object({
    cull_type: z.enum(['auto', 'assisted', 'manual']),
    category: z.enum([
      'none',
      'weddings',
      'portrait_headshots',
      'family_portraits',
      'boudoir_photography',
      'sports_photography',
      'school_portraits',
      'school_events',
      'newborn_photography',
      'other',
      'engagements',
    ]),
    ai_threshold: z.enum(['extreme', 'few', 'standard', 'more']),
    ai_threshold_c2t: z.number().int(),
  })
  .strict()
  .openapi('CullQualityPreferences');

export const CullQualityPreferencesResponse = z
  .object({ prefs: CullQualityPreferences })
  .strict()
  .openapi('CullQualityPreferencesResponse');

export const CullQualityPreferencesPatch = z
  .object({
    cull_type: z.enum(['auto', 'assisted', 'manual']).optional(),
    category: CullQualityPreferences.shape.category.optional(),
    ai_threshold: z.enum(['extreme', 'few', 'standard', 'more']).optional(),
    ai_threshold_c2t: z.number().int().optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, { message: 'nothing to change' })
  .openapi('CullQualityPreferencesPatch');

export const CullQualitySummaryResponse = z
  .object({
    last_run: z
      .object({
        run_id: z.number().int(),
        job_id: z.string().nullable(),
        finished_at: z.string().nullable(),
        total: z.number().int(),
        skipped: z.number().int(),
        median_lap: z.number().nullable(),
        blur_cut: z.number().nullable(),
        soft_cut: z.number().nullable(),
        duplicate_groups: z.number().int(),
        selected_count: z.number().int(),
        cull_type: z.enum(['auto', 'assisted', 'manual']).nullable(),
        category: z.string().nullable(),
      })
      .strict()
      .nullable(),
    prefs: CullQualityPreferences,
    counts: QualityBucketCounts,
  })
  .strict()
  .openapi('CullQualitySummaryResponse');

export const ForecastByQuestion = z
  .object({
    name: z.string().openapi({ description: "The question's perspective's name, else the question's own" }),
    p8: z.number().nullable().openapi({ description: 'Null when excused' }),
    excused: z.boolean().openapi({ description: 'Its "applies?" question said it does not apply' }),
  })
  .strict();

export const CullReviewDetail = z
  .object({
    image_key: z.string(),
    filename: z.string(),
    filtered_by: z.enum(['culling_profile', 'score_forecast']).nullable(),
    /** The local signal that set it aside, by module id; null when a stage or you decided. */
    filtered_by_signal: z.string().nullable(),
    score_forecast_p8: z.number().nullable(),
    profile: CullReviewProfileBlock,
    score_forecast: z.array(ForecastByQuestion),
    user_actions: z.array(
      z.object({
        action: CullUserActionSchema,
        acted_at: z.string(),
      }),
    ),
    completion: z.enum(['none', 'some', 'all']),
    needs_send_work: z.boolean(),
    sent_by_hand: z.boolean(),
    verdict: z.enum(['filtered', 'passed', 'pending', 'none']),
    decision: z.enum(['kept', 'set_aside', 'not_checked']),
    decided_by: z.enum(['you', 'culling_profile', 'score_forecast', 'signal', 'fixer']).nullable(),
    decided_by_profile: z.string().nullable(),
    /** The local signal that set it aside, by module id; null for any other decision. */
    decided_by_signal: z.string().nullable(),
    /** The cut that signal applied when it decided the photo; null for any other decision. */
    decided_by_signal_threshold: z.number().nullable(),
    criterion: DecidingCriterionSchema.nullable().openapi({
      description: 'The Decide profile or Forecast version that set it aside',
    }),
    /** The Cull quality pass's outcome and its reasons; null when Cull never checked the photo. */
    quality: QualityOutcomeResponse.nullable(),
  })
  .strict()
  .openapi('CullReviewDetail');
