/**
 * The local-signal layer's catalog status, for the Cull module UI: one entry per signal module, its
 * declared role, its model identity, and its current state across the library (installed / computed),
 * so the UI can show the same per-signal modules the prototype drew — role badge, model, and a state
 * chip — without reading any photo rows directly.
 *
 * Role and model are declared (a signal's role is not runtime config, per `cull/signals.ts`); only
 * `state` and `count` are derived here. A model-backed signal whose ONNX file is missing is
 * `not_installed`; otherwise it is `computed` when at least one photo has a readout, else
 * `not_computed`. Ranking is a deterministic algorithm with no model file: it is `computed` as soon as
 * the library has a pipeline, and `learned` once enough labelled user actions have fitted its ranker.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../connection.js';
import type { SignalRole } from '../../cull/signals.js';
import { RANKING_LABEL_FLOOR } from '../../cull/ranking.js';

export type SignalStatusState = 'not_installed' | 'not_computed' | 'computed';

/** One signal module's catalog entry, enough for the Cull UI to draw its block. */
export interface SignalStatus {
  id: string;
  role: SignalRole;
  /** Human model identity, or the algorithm name for deterministic signals. */
  model: string;
  state: SignalStatusState;
  /** How many photos have a readout (or labels for ranking). Null when not countable. */
  count: number | null;
  /** Ranking only: whether the learned ranker is fitted (above the label floor). */
  learned: boolean | null;
}

interface CatalogEntry {
  id: string;
  role: SignalRole;
  model: string;
  /** Relative model file under `signal_models/`, or null for deterministic/no-file signals. */
  file: string | null;
  /** Table whose row count means "computed". */
  table: string | null;
}

const CATALOG: readonly CatalogEntry[] = [
  { id: 'sharpness', role: 'filter', model: 'Laplacian', file: null, table: 'image_frame_substance' },
  { id: 'eye state', role: 'filter', model: 'FaceAttribNet', file: 'face_attrib_net/face_attrib_net.onnx', table: 'image_eye_state' },
  { id: 'faces+pose', role: 'filter', model: 'YuNet + MediaPipe', file: 'yunet/face_detection_yunet_2023mar.onnx', table: 'image_face_pose' },
  { id: 'ranking', role: 'priority', model: 'local enrichment', file: null, table: null },
  { id: 'aesthetics', role: 'annotation', model: 'LAION head + CLIP', file: 'aesthetics/aesthetics_predictor.onnx', table: 'image_aesthetics' },
];

function tableCount(db: Db, table: string): number {
  // Every signal table is keyed by `image_key`; one row per judged photo.
  const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number } | undefined;
  return Number(row?.c ?? 0);
}

/** Ranking's learned state: fitted only once at least the label floor of preference actions exists. */
function rankingStatus(db: Db): Pick<SignalStatus, 'state' | 'count' | 'learned'> {
  const labels = db
    .prepare(
      `SELECT COUNT(*) AS c FROM cull_user_actions
       WHERE action IN ('sent_by_hand','agrees_with_filter','should_have_been_filtered','set_aside_by_hand')`,
    )
    .get() as { c: number } | undefined;
  const count = Number(labels?.c ?? 0);
  return { state: 'computed', count, learned: count >= RANKING_LABEL_FLOOR };
}

/** The full catalog status, in catalog order. */
export function signalStatus(db: Db, signalModelsDir: string): SignalStatus[] {
  return CATALOG.map((entry) => {
    if (entry.id === 'ranking') {
      return { id: entry.id, role: entry.role, model: entry.model, ...rankingStatus(db) };
    }
    // Deterministic or deferred signals with no file and no table are placeholders.
    if (entry.file === null && entry.table === null) {
      return { id: entry.id, role: entry.role, model: entry.model, state: 'not_installed', count: null, learned: null };
    }
    if (entry.file !== null && !existsSync(join(signalModelsDir, entry.file))) {
      return { id: entry.id, role: entry.role, model: entry.model, state: 'not_installed', count: null, learned: null };
    }
    const count = entry.table !== null ? tableCount(db, entry.table) : 0;
    return {
      id: entry.id,
      role: entry.role,
      model: entry.model,
      state: count > 0 ? 'computed' : 'not_computed',
      count,
      learned: null,
    };
  });
}
