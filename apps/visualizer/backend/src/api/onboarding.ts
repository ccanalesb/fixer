/**
 * Setup on Home, after the archive is chosen: what Fixer does, the AI each capability needs, the
 * criteria, a starting scope, and Review and start. The step and the choices live in the library;
 * the run itself starts the same way Review and start starts one.
 */
import { createRoute } from '@hono/zod-openapi';
import { config } from '../config.js';
import type { Db } from '../db/connection.js';
import { getCurrentPipelineSetting } from '../db/library/cull-pipeline.js';
import { initJobsDb } from '../db/jobs/jobs.js';
import { acceptDecideModel, decideModelOffer, decideModelOffered } from '../onboarding/decide-model.js';
import { startingScopes } from '../onboarding/scopes.js';
import {
  changesSinceReopened,
  fingerprintChoices,
  normalizeOnboardingState,
  onboardingActive,
  readOnboarding,
  saveOnboarding,
  transitionOnboarding,
  type OnboardingState,
} from '../onboarding/state.js';
import { currentWorkRequest, saveDraft } from '../review-and-start/store.js';
import { savePipelineChange } from './culling-profiles.js';
import { libraryDb, type LibraryEnv } from './library-db.js';
import { createOpenApiApp } from './openapi.js';
import { ErrorBody } from './schemas/errors.js';
import { startWork } from './review-and-start.js';
import { jsonBody, withValidationError } from './route-helpers.js';
import {
  OnboardingNotReady,
  OnboardingReopen,
  OnboardingResponse,
  OnboardingStartResponse,
  OnboardingUpdate,
  StartingScopesResponse,
} from './schemas/onboarding.js';

export const onboardingRoutes = createOpenApiApp<LibraryEnv>();

// Matches `/onboarding` itself too.
onboardingRoutes.use('/onboarding/*', libraryDb({ writeForMethods: ['PUT', 'POST'] }));

function withJobsDb<T>(fn: (db: Db) => T): T {
  const db = initJobsDb(config.VISUALIZER_DB);
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

async function view(db: Db) {
  const state = readOnboarding(db);
  return {
    state: state
      ? {
          step: state.step,
          capabilities: state.capabilities,
          scope_choice: state.scope_choice,
          first_run_id: state.first_run_id,
          reopened: state.reopened_with !== null,
        }
      : null,
    active: onboardingActive(state),
    decide_model: withJobsDb(decideModelOffer),
    changes: state ? await changesSinceReopened(db, state) : null,
  };
}

/** Both culling stages on or off together: the culling profile and the Forecast. */
function setCullingStages(db: Db, on: boolean, note: string): void {
  const { config: pipe } = getCurrentPipelineSetting(db);
  if (pipe.culling_profiles_enabled === on && pipe.score_forecast.enabled === on) return;
  savePipelineChange(
    db,
    { ...pipe, culling_profiles_enabled: on, score_forecast: { ...pipe.score_forecast, enabled: on } },
    note,
  );
}

/** Review and start's draft follows setup: the capabilities chosen and the starting scope, fresh. */
function draftFromSetup(db: Db, state: OnboardingState): void {
  const { request } = currentWorkRequest(db);
  const chosen = state.scope_choice ? startingScopes(db).find((s) => s.id === state.scope_choice) : undefined;
  saveDraft(db, {
    ...request,
    describe: state.capabilities.describe,
    score: state.capabilities.score,
    redecide_only: false,
    scope: chosen?.scope ?? request.scope,
  });
}

/** Setup reopened on a library that never went through it starts from what is set up now. */
function stateFromCurrentSetup(db: Db): OnboardingState {
  const { request } = currentWorkRequest(db);
  const cull = getCurrentPipelineSetting(db).config.culling_profiles_enabled;
  return normalizeOnboardingState({
    step: 'done',
    capabilities: { cull, describe: request.describe, score: request.score, rediscover: request.score },
  });
}

const getRoute = createRoute({
  method: 'get',
  path: '/onboarding',
  tags: ['onboarding'],
  responses: withValidationError({
    200: { description: 'The step, the choices, and the Decide model on offer', content: jsonBody(OnboardingResponse) },
  }),
});

onboardingRoutes.openapi(getRoute, async (c) => c.json(await view(c.get('libraryDb')), 200));

const putRoute = createRoute({
  method: 'put',
  path: '/onboarding',
  tags: ['onboarding'],
  request: { body: { content: jsonBody(OnboardingUpdate) } },
  responses: withValidationError({
    200: { description: 'Kept', content: jsonBody(OnboardingResponse) },
  }),
});

onboardingRoutes.openapi(putRoute, async (c) => {
  const db = c.get('libraryDb');
  const body = c.req.valid('json');
  const before = readOnboarding(db) ?? stateFromCurrentSetup(db);
  const stepped = body.step ? transitionOnboarding(before, { type: 'goto', step: body.step }) : before;
  const next = normalizeOnboardingState({
    ...stepped,
    ...(body.capabilities ? { capabilities: body.capabilities } : {}),
    ...(body.scope_choice !== undefined ? { scope_choice: body.scope_choice } : {}),
  });
  saveOnboarding(db, next);
  if (before.capabilities.cull && !next.capabilities.cull) {
    setCullingStages(db, false, 'set aside frames left out in setup');
  }
  draftFromSetup(db, next);
  return c.json(await view(db), 200);
});

const decideModelRoute = createRoute({
  method: 'post',
  path: '/onboarding/decide-model',
  tags: ['onboarding'],
  summary: 'Download the Decide model in the background, and use it to set aside frames and for the Forecast',
  responses: withValidationError({
    200: { description: 'Preparing, or ready', content: jsonBody(OnboardingResponse) },
    409: { description: 'Fixer cannot offer a Decide model', content: jsonBody(ErrorBody) },
  }),
});

onboardingRoutes.openapi(decideModelRoute, async (c) => {
  const db = c.get('libraryDb');
  if (!decideModelOffered()) {
    return c.json({ error: 'There is no Decide model Fixer can offer yet.' }, 409);
  }
  withJobsDb(acceptDecideModel);
  setCullingStages(db, true, 'Decide model chosen in setup');
  return c.json(await view(db), 200);
});

const scopesRoute = createRoute({
  method: 'get',
  path: '/onboarding/scopes',
  tags: ['onboarding'],
  responses: withValidationError({
    200: { description: 'Photos a first run can start with, and how many each holds', content: jsonBody(StartingScopesResponse) },
  }),
});

onboardingRoutes.openapi(scopesRoute, (c) => c.json({ scopes: startingScopes(c.get('libraryDb')) }, 200));

const reopenRoute = createRoute({
  method: 'post',
  path: '/onboarding/reopen',
  tags: ['onboarding'],
  request: { body: { content: jsonBody(OnboardingReopen) } },
  responses: withValidationError({
    200: { description: 'Setup reopened with the current choices', content: jsonBody(OnboardingResponse) },
  }),
});

onboardingRoutes.openapi(reopenRoute, async (c) => {
  const db = c.get('libraryDb');
  const state = readOnboarding(db) ?? stateFromCurrentSetup(db);
  const reopened = { ...state, step: c.req.valid('json').at, scope_choice: null };
  saveOnboarding(
    db,
    transitionOnboarding(state, {
      type: 'reopen',
      at: c.req.valid('json').at,
      reopened_with: await fingerprintChoices(db, reopened),
    }),
  );
  return c.json(await view(db), 200);
});

const closeRoute = createRoute({
  method: 'post',
  path: '/onboarding/close',
  tags: ['onboarding'],
  summary: 'Leave setup without starting a run; the choices made stay',
  responses: withValidationError({
    200: { description: 'Setup closed', content: jsonBody(OnboardingResponse) },
  }),
});

onboardingRoutes.openapi(closeRoute, async (c) => {
  const db = c.get('libraryDb');
  const state = readOnboarding(db) ?? stateFromCurrentSetup(db);
  saveOnboarding(db, transitionOnboarding(state, { type: 'close' }));
  return c.json(await view(db), 200);
});

const startRoute = createRoute({
  method: 'post',
  path: '/onboarding/start',
  tags: ['onboarding'],
  summary: 'Start the run setup chose, the way Review and start starts one',
  responses: withValidationError({
    201: { description: 'Started', content: jsonBody(OnboardingStartResponse) },
    409: { description: 'A chosen capability cannot run', content: jsonBody(OnboardingNotReady) },
  }),
});

onboardingRoutes.openapi(startRoute, async (c) => {
  const db = c.get('libraryDb');
  const state = readOnboarding(db) ?? stateFromCurrentSetup(db);
  draftFromSetup(db, state);
  const started = await startWork(db, currentWorkRequest(db).request);
  if ('error' in started) return c.json(started, 409);
  saveOnboarding(db, transitionOnboarding(state, { type: 'start', run_id: started.job.id }));
  return c.json(started, 201);
});
