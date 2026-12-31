/**
 * The sharpness signal module: default thresholds, tiering, and how a readout's state gates filtering.
 * Pure — the `decide.ts` integration (opt-in default-off, sent-by-hand exempt, stale annotates only)
 * lives in `cull-decide.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import {
  blurTier,
  decideCullNotSelected,
  decideEyeState,
  decideFacesPose,
  decideSharpness,
  sharpnessCuts,
  SHARPNESS_ADAPTIVE_MAX,
  SHARPNESS_ADAPTIVE_MIN,
  SHARPNESS_ADAPTIVE_RATIO,
  SHARPNESS_BLURRED_DEFAULT,
  SHARPNESS_SOFT_DEFAULT,
} from '../src/cull/signals.js';
import type { CullPickReadout } from '../src/cull/signals.js';
import type { LocalSignalBlock } from '../src/cull/types.js';

const block = (enabled: boolean, threshold?: number): LocalSignalBlock => ({
  id: 'sharpness',
  enabled,
  threshold,
});

describe('sharpness cuts', () => {
  it('tracks the soft cut at the default ratio from the blurred cut', () => {
    expect(sharpnessCuts(SHARPNESS_BLURRED_DEFAULT)).toEqual({ blurredCut: 10, softCut: 25 });
    expect(sharpnessCuts(20)).toEqual({ blurredCut: 20, softCut: 50 });
  });
});

describe('blur tier', () => {
  const cuts = sharpnessCuts(SHARPNESS_BLURRED_DEFAULT);
  it('blurred below the blurred cut, soft below the soft cut, sharp above', () => {
    expect(blurTier(5, cuts)).toBe('blurred');
    expect(blurTier(9.9, cuts)).toBe('blurred');
    expect(blurTier(10, cuts)).toBe('soft');
    expect(blurTier(24.9, cuts)).toBe('soft');
    expect(blurTier(25, cuts)).toBe('sharp');
    expect(blurTier(null, cuts)).toBe('unknown');
  });
});

describe('decide sharpness', () => {
  it('filters a present readout below the blurred cut only when enabled', () => {
    const present = { state: 'present' as const, lapVar: 5 };
    expect(decideSharpness(present, block(true)).filtered).toBe(true);
    expect(decideSharpness(present, block(false)).filtered).toBe(false);
  });

  it('never filters a stale or not-computed readout, whatever the toggle', () => {
    expect(decideSharpness({ state: 'stale', lapVar: 5 }, block(true)).filtered).toBe(false);
    expect(decideSharpness({ state: 'not_computed', lapVar: null }, block(true)).filtered).toBe(false);
  });

  it('passes a present readout at or above the blurred cut', () => {
    expect(decideSharpness({ state: 'present', lapVar: 10 }, block(true)).filtered).toBe(false);
    expect(decideSharpness({ state: 'present', lapVar: 20 }, block(true)).filtered).toBe(false);
  });

  it('honours a custom threshold', () => {
    expect(decideSharpness({ state: 'present', lapVar: 15 }, block(true, 20)).filtered).toBe(true);
    expect(decideSharpness({ state: 'present', lapVar: 15 }, block(true, 10)).filtered).toBe(false);
  });

  it('carries the adaptive floors as constants', () => {
    expect(SHARPNESS_ADAPTIVE_MIN).toBe(8);
    expect(SHARPNESS_ADAPTIVE_MAX).toBe(36);
    expect(SHARPNESS_ADAPTIVE_RATIO).toBe(0.42);
    expect(SHARPNESS_SOFT_DEFAULT).toBe(25);
  });
});

describe('decide faces+pose', () => {
  const fpBlock = (enabled: boolean, threshold?: number): LocalSignalBlock => ({
    id: 'faces+pose',
    enabled,
    threshold,
  });

  it('filters a present readout whose worst yaw exceeds the cut, only when enabled', () => {
    const readout = { state: 'present' as const, faceCount: 1, maxAbsYaw: 45 };
    expect(decideFacesPose(readout, fpBlock(true)).filtered).toBe(true);
    expect(decideFacesPose(readout, fpBlock(false)).filtered).toBe(false);
  });

  it('uses the configured threshold over the default', () => {
    const readout = { state: 'present' as const, faceCount: 1, maxAbsYaw: 20 };
    expect(decideFacesPose(readout, fpBlock(true, 15)).filtered).toBe(true);
    expect(decideFacesPose(readout, fpBlock(true, 30)).filtered).toBe(false);
  });

  it('never filters a photo with no face, whatever the yaw', () => {
    const readout = { state: 'present' as const, faceCount: 0, maxAbsYaw: null };
    expect(decideFacesPose(readout, fpBlock(true)).filtered).toBe(false);
  });

  it('never filters a stale or not-computed readout', () => {
    expect(decideFacesPose({ state: 'stale', faceCount: 1, maxAbsYaw: 45 }, fpBlock(true)).filtered).toBe(false);
    expect(decideFacesPose({ state: 'not_computed', faceCount: null, maxAbsYaw: null }, fpBlock(true)).filtered).toBe(false);
  });
});

describe('decide eye state', () => {
  const esBlock = (enabled: boolean, threshold?: number): LocalSignalBlock => ({
    id: 'eye state',
    enabled,
    threshold,
  });

  it('filters a present readout with both eyes closed below the cut, only when enabled', () => {
    const readout = { state: 'present' as const, leftEyeOpen: 0.2, rightEyeOpen: 0.3 };
    expect(decideEyeState(readout, esBlock(true)).filtered).toBe(true);
    expect(decideEyeState(readout, esBlock(false)).filtered).toBe(false);
  });

  it('does not filter when either eye is open at or above the cut', () => {
    const readout = { state: 'present' as const, leftEyeOpen: 0.6, rightEyeOpen: 0.1 };
    expect(decideEyeState(readout, esBlock(true)).filtered).toBe(false);
  });

  it('uses the configured threshold', () => {
    const readout = { state: 'present' as const, leftEyeOpen: 0.4, rightEyeOpen: 0.4 };
    expect(decideEyeState(readout, esBlock(true, 0.3)).filtered).toBe(false);
    expect(decideEyeState(readout, esBlock(true, 0.5)).filtered).toBe(true);
  });

  it('never filters a stale or not-computed readout', () => {
    expect(decideEyeState({ state: 'stale', leftEyeOpen: 0.2, rightEyeOpen: 0.3 }, esBlock(true)).filtered).toBe(false);
    expect(decideEyeState({ state: 'not_computed', leftEyeOpen: null, rightEyeOpen: null }, esBlock(true)).filtered).toBe(false);
  });
});

describe('decide cull pick signal', () => {
  const pickBlock = (enabled: boolean): LocalSignalBlock => ({ id: 'cull-not-selected', enabled });
  const outcome = (overrides: Partial<CullPickReadout> = {}): CullPickReadout => ({
    state: 'present',
    bucket: 'selected',
    ...overrides,
  });

  it('sets aside what Cull did not pick only with its switch on', () => {
    expect(decideCullNotSelected(outcome({ bucket: 'unrated' }), pickBlock(true)).filtered).toBe(true);
    expect(decideCullNotSelected(outcome({ bucket: 'blurred' }), pickBlock(true)).filtered).toBe(true);
    expect(decideCullNotSelected(outcome({ bucket: 'unrated' }), pickBlock(false)).filtered).toBe(false);
  });

  it('passes a pick, an outcome with no pick, a stale pick and a photo Cull never checked', () => {
    expect(decideCullNotSelected(outcome(), pickBlock(true)).filtered).toBe(false);
    expect(decideCullNotSelected(outcome({ bucket: null }), pickBlock(true)).filtered).toBe(false);
    expect(decideCullNotSelected(outcome({ state: 'stale', bucket: 'unrated' }), pickBlock(true)).filtered).toBe(false);
    expect(
      decideCullNotSelected(outcome({ state: 'not_computed', bucket: 'unrated' }), pickBlock(true)).filtered,
    ).toBe(false);
  });
});
