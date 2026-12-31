/**
 * Setup on Home: the step the photographer is on and the choices made so far, kept in the library so
 * quitting Fixer keeps them and reopening it lands on the same step.
 *
 * A new library starts setup; a library that existed before setup did never sees it. Setup reopened
 * later from Home or AI helpers skips the archive and remembers the choices it opened with, so Review
 * and start can mark what changed.
 */
import { createHash } from 'node:crypto';
import { config, loadLibraryConfig } from '../config.js';
import { currentCriteria } from '../criteria/made-under.js';
import type { Db } from '../db/connection.js';
import { getLibraryMeta, setLibraryMeta } from '../db/library/bootstrap.js';
import { getCurrentPipelineSetting } from '../db/library/cull-pipeline.js';
import { ONBOARDING_META_KEY as STATE_KEY } from '../db/library/onboarding-meta.js';
import { libraryWrite } from '../db/library/write.js';
import { ProviderRegistry } from '../providers/registry.js';
import { resolveModel } from '../providers/resolution.js';
import { currentWorkRequest, lastStartedRequest } from '../review-and-start/store.js';

/** The steps setup walks the photographer through, in order; `done` is leaving setup. */
export const SETUP_STEPS = ['capabilities', 'ai', 'criteria', 'scope', 'review'] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export const ONBOARDING_STEPS = [...SETUP_STEPS, 'done'] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** The steps setup can be reopened at: the first two; the archive is never revisited. */
export const ONBOARDING_REOPEN_AT = ['capabilities', 'ai'] as const;
export type OnboardingReopenAt = (typeof ONBOARDING_REOPEN_AT)[number];

export interface OnboardingCapabilities {
  cull: boolean;
  describe: boolean;
  score: boolean;
  /** Reads the scores; on only with scoring. */
  rediscover: boolean;
}

/** What each part of the choices was, as a fingerprint, when setup was reopened. */
export interface OnboardingFingerprint {
  capabilities: string;
  ai: string;
  criteria: string;
  scope: string;
}

export interface OnboardingState {
  step: OnboardingStep;
  capabilities: OnboardingCapabilities;
  /** The starting scope chosen, by its id among the offered ones. */
  scope_choice: string | null;
  /** The run setup started first. */
  first_run_id: string | null;
  /** Set while setup is reopened: the choices it opened with. */
  reopened_with: OnboardingFingerprint | null;
}

export const DEFAULT_CAPABILITIES: OnboardingCapabilities = { cull: true, describe: true, score: true, rediscover: true };

const isStep = (v: unknown): v is OnboardingStep => ONBOARDING_STEPS.includes(v as OnboardingStep);

function normalizeCapabilities(raw: unknown): OnboardingCapabilities {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const flag = (k: keyof OnboardingCapabilities) => (typeof r[k] === 'boolean' ? (r[k] as boolean) : DEFAULT_CAPABILITIES[k]);
  const score = flag('score');
  return { cull: flag('cull'), describe: flag('describe'), score, rediscover: score && flag('rediscover') };
}

function normalizeFingerprint(raw: unknown): OnboardingFingerprint | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const s = (k: string) => (typeof r[k] === 'string' ? (r[k] as string) : '');
  return { capabilities: s('capabilities'), ai: s('ai'), criteria: s('criteria'), scope: s('scope') };
}

/** A stored state, read leniently: anything missing or malformed takes the default. */
export function normalizeOnboardingState(raw: unknown): OnboardingState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v : null);
  return {
    step: isStep(r['step']) ? r['step'] : 'capabilities',
    capabilities: normalizeCapabilities(r['capabilities']),
    scope_choice: str(r['scope_choice']),
    first_run_id: str(r['first_run_id']),
    reopened_with: normalizeFingerprint(r['reopened_with']),
  };
}

/** The stored state; null for a library that never went through setup. */
export function readOnboarding(db: Db): OnboardingState | null {
  const raw = getLibraryMeta(db, STATE_KEY);
  if (raw === null) return null;
  try {
    return normalizeOnboardingState(JSON.parse(raw));
  } catch {
    return normalizeOnboardingState({});
  }
}

export function saveOnboarding(db: Db, state: OnboardingState): void {
  libraryWrite(db, () => setLibraryMeta(db, STATE_KEY, JSON.stringify(state)));
}

/** Whether Home shows setup's steps. */
export const onboardingActive = (state: OnboardingState | null): boolean => state !== null && state.step !== 'done';

/**
 * The setup step machine. A photographer can go to any setup step, forward or back to change a
 * choice; setup ends only through `close` or `start`, and reopens only at `capabilities` or `ai`.
 */
export type OnboardingEvent =
  | { type: 'goto'; step: OnboardingStep }
  | { type: 'reopen'; at: OnboardingReopenAt; reopened_with: OnboardingFingerprint }
  | { type: 'close' }
  | { type: 'start'; run_id: string };

const isSetupStep = (v: unknown): v is SetupStep => SETUP_STEPS.includes(v as SetupStep);

/** Whether setup may move to `step`: every step of the walk, and `done` only through close/start. */
export function canGotoSetupStep(step: OnboardingStep): boolean {
  return isSetupStep(step);
}

/** The state after `event`; `goto` refuses to leave setup, so `done` comes only from close/start. */
export function transitionOnboarding(state: OnboardingState, event: OnboardingEvent): OnboardingState {
  switch (event.type) {
    case 'goto':
      if (!canGotoSetupStep(event.step)) return state;
      return { ...state, step: event.step };
    case 'reopen':
      return { ...state, step: event.at, scope_choice: null, reopened_with: event.reopened_with };
    case 'close':
      return { ...state, step: 'done', reopened_with: null };
    case 'start':
      return {
        ...state,
        step: 'done',
        reopened_with: null,
        first_run_id: state.first_run_id ?? event.run_id,
      };
  }
}

const digest = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

/** The describe model and the culling models, as chosen now. */
async function aiChoice(): Promise<unknown> {
  let describe: string | null = null;
  try {
    const resolved = await resolveModel({ registry: new ProviderRegistry() });
    describe = `${resolved.providerId}/${resolved.model}`;
  } catch {
    describe = null;
  }
  return { describe, culling: loadLibraryConfig(config.LT_CONFIG_YAML).cullingModels };
}

function criteriaChoice(db: Db): unknown {
  const perspectives = db
    .prepare('SELECT slug, active, description, prompt_markdown FROM perspectives ORDER BY slug')
    .all();
  return { pipeline: getCurrentPipelineSetting(db).version, refs: currentCriteria(db), perspectives };
}

/** The photos asked for: the draft's, else the ones the last run started on, a selection included. */
function scopeChoice(db: Db): unknown {
  const { request, source } = currentWorkRequest(db);
  const scope = source === 'last' ? (lastStartedRequest(db)?.scope ?? request.scope) : request.scope;
  return scope.image_keys ? { ...scope, image_keys: [...scope.image_keys].sort() } : scope;
}

export async function fingerprintChoices(db: Db, state: OnboardingState): Promise<OnboardingFingerprint> {
  return {
    capabilities: digest(state.capabilities),
    ai: digest(await aiChoice()),
    criteria: digest(criteriaChoice(db)),
    scope: digest(scopeChoice(db)),
  };
}

export type OnboardingChanges = Record<keyof OnboardingFingerprint, boolean>;

/** What changed since setup was reopened; null when it is not reopened. */
export async function changesSinceReopened(db: Db, state: OnboardingState): Promise<OnboardingChanges | null> {
  if (!state.reopened_with) return null;
  const now = await fingerprintChoices(db, state);
  const was = state.reopened_with;
  return {
    capabilities: now.capabilities !== was.capabilities,
    ai: now.ai !== was.ai,
    criteria: now.criteria !== was.criteria,
    scope: now.scope !== was.scope,
  };
}
