/**
 * The per-photo write-back state machine.
 *
 * Each kind (`stars`, `reject`) moves between four statuses:
 *
 *   pending  the mark is not written yet, or was written and is offered again;
 *   written  Fixer wrote the mark and the photo still holds it;
 *   skipped  the photo has the photographer's own mark, so Fixer leaves it alone;
 *   undone   the photographer cleared Fixer's mark: it is not written again.
 *
 * Every row the plan, the shared helpers and the undo write is built here, so a status never
 * appears without the fields that go with it.
 */
import type { LrWritebackStateRow } from '../db/library/lr-writeback-state.js';
import { nowIsoUtc } from '../utils/datetime.js';
import type { WritebackKind, WritebackStatus } from './writeback-types.js';

export type WritebackState = Omit<LrWritebackStateRow, 'updated_at'>;

/** The transitions the state machine allows, keyed by status; `none` is a photo with no row yet. */
export const WRITEBACK_TRANSITIONS: Record<WritebackStatus | 'none', readonly WritebackStatus[]> = {
  none: ['pending', 'written', 'skipped'],
  pending: ['pending', 'written', 'skipped', 'undone'],
  written: ['written', 'pending', 'skipped', 'undone'],
  skipped: ['written', 'pending', 'skipped'],
  undone: ['written', 'pending', 'skipped', 'undone'],
};

export function canTransitionWriteback(
  from: WritebackStatus | 'none',
  to: WritebackStatus,
): boolean {
  return WRITEBACK_TRANSITIONS[from].includes(to);
}

interface WritebackFields {
  before_pick?: number | null;
  before_rating?: number | null;
  written_pick?: number | null;
  written_rating?: number | null;
  stars_profile_version_id?: number | null;
  written_at?: string | null;
}

function state(
  imageKey: string,
  kind: WritebackKind,
  status: WritebackStatus,
  fields: WritebackFields,
): WritebackState {
  return {
    image_key: imageKey,
    kind,
    status,
    before_pick: fields.before_pick ?? null,
    before_rating: fields.before_rating ?? null,
    written_pick: fields.written_pick ?? null,
    written_rating: fields.written_rating ?? null,
    stars_profile_version_id: fields.stars_profile_version_id ?? null,
    written_at: fields.written_at ?? null,
  };
}

/** Not written (yet): keeps any earlier before/written facts the caller passes. */
export function pendingState(
  imageKey: string,
  kind: WritebackKind,
  fields: WritebackFields = {},
): WritebackState {
  return state(imageKey, kind, 'pending', fields);
}

/** Left alone: the photo has the photographer's own mark. */
export function skippedState(
  imageKey: string,
  kind: WritebackKind,
  fields: WritebackFields = {},
): WritebackState {
  return state(imageKey, kind, 'skipped', fields);
}

/** Written by Fixer; `written_at` is stamped now unless the caller carries an earlier one. */
export function writtenState(
  imageKey: string,
  kind: WritebackKind,
  fields: WritebackFields = {},
): WritebackState {
  return state(imageKey, kind, 'written', { written_at: nowIsoUtc(), ...fields });
}

/** The photographer changed the mark after Fixer wrote it: their mark keeps Fixer's off. */
export function markSkipped(row: WritebackState): WritebackState {
  return { ...row, status: 'skipped' };
}

/** The photographer cleared Fixer's mark: it is not written again. */
export function markUndone(row: WritebackState): WritebackState {
  return {
    ...row,
    status: 'undone',
    written_pick: row.kind === 'reject' ? null : row.written_pick,
    written_rating: row.kind === 'stars' ? null : row.written_rating,
    written_at: null,
  };
}

/** The mark is to be written again: no write is recorded against the photo. */
export function requeuePending(row: WritebackState): WritebackState {
  return {
    ...row,
    status: 'pending',
    written_pick: row.kind === 'reject' ? null : row.written_pick,
    written_rating: row.kind === 'stars' ? null : row.written_rating,
    written_at: null,
  };
}
