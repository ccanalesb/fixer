/**
 * The setup step machine: the photographer may move to any setup step, and only close/start end
 * setup, with `done` never reachable through `goto`.
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CAPABILITIES,
  ONBOARDING_REOPEN_AT,
  SETUP_STEPS,
  canGotoSetupStep,
  transitionOnboarding,
  type OnboardingState,
} from '../src/onboarding/state.js';

const base: OnboardingState = {
  capabilities: DEFAULT_CAPABILITIES,
  step: 'capabilities',
  scope_choice: null,
  reopened_with: null,
  first_run_id: null,
};

describe('setup step machine', () => {
  it('walks forward and back to every setup step', () => {
    for (const step of SETUP_STEPS) {
      expect(canGotoSetupStep(step)).toBe(true);
      expect(transitionOnboarding(base, { type: 'goto', step }).step).toBe(step);
    }
  });

  it('never reaches done through goto', () => {
    expect(canGotoSetupStep('done')).toBe(false);
    expect(transitionOnboarding({ ...base, step: 'review' }, { type: 'goto', step: 'done' }).step).toBe(
      'review',
    );
  });

  it('ends setup only through close or start, and only start records the first run', () => {
    const closed = transitionOnboarding({ ...base, step: 'review' }, { type: 'close' });
    expect(closed.step).toBe('done');
    expect(closed.first_run_id).toBeNull();
    const started = transitionOnboarding(
      { ...base, step: 'review', first_run_id: 'first' },
      { type: 'start', run_id: 'later' },
    );
    expect(started.step).toBe('done');
    expect(started.first_run_id).toBe('first');
  });

  it('reopens only at the first two steps and clears the scope choice', () => {
    for (const at of ONBOARDING_REOPEN_AT) {
      const reopened = transitionOnboarding(
        { ...base, step: 'done', scope_choice: 'recent' },
        {
          type: 'reopen',
          at,
          reopened_with: { capabilities: 'a', ai: 'b', criteria: 'c', scope: 'd' },
        },
      );
      expect(reopened.step).toBe(at);
      expect(reopened.scope_choice).toBeNull();
      expect(reopened.reopened_with).toEqual({ capabilities: 'a', ai: 'b', criteria: 'c', scope: 'd' });
    }
  });
});
