/**
 * The per-photo write-back state machine: which statuses may follow which, and the row builders
 * that keep the written fields consistent with the status.
 */
import { describe, expect, it } from 'vitest';
import {
  WRITEBACK_TRANSITIONS,
  canTransitionWriteback,
  markSkipped,
  markUndone,
  pendingState,
  requeuePending,
  skippedState,
  writtenState,
} from '../src/lightroom/writeback-state.js';

describe('WRITEBACK_TRANSITIONS', () => {
  it('lets a fresh row reach only pending, written or skipped, never undone', () => {
    expect(WRITEBACK_TRANSITIONS.none).not.toContain('undone');
  });

  it('lets an undone mark be written again', () => {
    expect(canTransitionWriteback('undone', 'written')).toBe(true);
    expect(canTransitionWriteback('undone', 'pending')).toBe(true);
  });

  it('lets a skipped row be written again and a written row be offered again', () => {
    expect(canTransitionWriteback('skipped', 'written')).toBe(true);
    expect(canTransitionWriteback('written', 'pending')).toBe(true);
  });
});

describe('row builders', () => {
  it('fills every field with null unless the caller passes one', () => {
    expect(pendingState('k', 'stars')).toEqual({
      image_key: 'k',
      kind: 'stars',
      status: 'pending',
      before_pick: null,
      before_rating: null,
      written_pick: null,
      written_rating: null,
      stars_profile_version_id: null,
      written_at: null,
    });
    expect(skippedState('k', 'reject', { before_pick: 1 }).before_pick).toBe(1);
    expect(skippedState('k', 'reject').status).toBe('skipped');
  });

  it('stamps written_at on a written row unless one is carried', () => {
    expect(writtenState('k', 'stars').written_at).toBeTruthy();
    expect(writtenState('k', 'stars', { written_at: 'earlier' }).written_at).toBe('earlier');
  });
});

describe('status helpers', () => {
  const written = writtenState('k', 'reject', { written_pick: 1, written_rating: 2 });

  it('markUndone clears only the field of its own kind', () => {
    expect(markUndone(written)).toEqual({
      ...written,
      status: 'undone',
      written_pick: null,
      written_rating: 2,
      written_at: null,
    });
  });

  it('requeuePending clears the write record of its own kind', () => {
    expect(requeuePending(written)).toEqual({
      ...written,
      status: 'pending',
      written_pick: null,
      written_rating: 2,
      written_at: null,
    });
  });

  it('markSkipped keeps the written facts for the record', () => {
    expect(markSkipped(written)).toEqual({ ...written, status: 'skipped' });
  });
});
