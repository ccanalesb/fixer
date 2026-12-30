/**
 * `eval sample` — draw the frozen held-out snapshot into `evaluation.db`.
 *
 * Reads `library.db` read-only and writes only `evaluation.db`. The sampler is pure
 * (see `../../eval/sample.ts`); this command reads the frame and writes the rows.
 */
import { dirname, join } from 'node:path';
import type { Db } from '../../db/connection.js';
import { drawSnapshot, snapshotId, tonalStratum, type SnapshotInput } from '../../eval/sample.js';
import { gateA, gateB, gateC, gateE, runHash, type GateRow } from '../../eval/gates.js';
import { openEvaluationDb } from '../../eval/evaluation-db.js';
import { nowIsoUtc } from '../../utils/datetime.js';
import { withLibraryDb } from '../library-db.js';
import { intFlag, stringFlag } from '../parse.js';
import type { CommandContext } from '../registry.js';

/** Every catalog photo with a cached preview and the columns the sampler needs. */
function snapshotInputs(db: Db): SnapshotInput[] {
  const rows = db
    .prepare(
      `SELECT i.key AS imageKey, i.date_taken AS dateTaken, i.iso AS iso,
              fs.black_frac_25 AS blackFrac, fs.blown_frac_235 AS blownFrac
       FROM images i
       JOIN vision_cache vc ON vc.key = i.key
       LEFT JOIN image_frame_substance fs ON fs.image_key = i.key
       WHERE i.catalog_missing_since IS NULL`,
    )
    .all() as {
    imageKey: string;
    dateTaken: string | null;
    iso: string | null;
    blackFrac: number | null;
    blownFrac: number | null;
  }[];
  return rows.map((r) => ({
    imageKey: r.imageKey,
    dateTaken: r.dateTaken,
    iso: r.iso,
    blackFrac: r.blackFrac,
    blownFrac: r.blownFrac,
  }));
}

/** The evaluation store, defaulting to `evaluation.db` next to the library. */
function resolveEvalDbPath(dbPath: string, ctx: CommandContext): string {
  const flag = stringFlag(ctx.args, 'eval-db');
  if (flag) return flag;
  return join(dirname(dbPath), 'evaluation.db');
}

export function cmdEvalSample(ctx: CommandContext): number {
  const seed = stringFlag(ctx.args, 'seed') ?? 'fixer';
  const size = intFlag(ctx.args, 'size') ?? 260;

  return withLibraryDb(ctx, { mustExist: true }, (db, dbPath) => {
    const inputs = snapshotInputs(db);
    const photos = drawSnapshot(inputs, { size, seed });
    const id = snapshotId(photos, seed);

    const evalDb = openEvaluationDb(resolveEvalDbPath(dbPath, ctx));
    try {
      const now = nowIsoUtc();
      const insert = evalDb.prepare(
        `INSERT OR IGNORE INTO eval_snapshots
           (snapshot_id, image_key, stratum, group_key, fold, inclusion_probability, sampled_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      const strata = new Map<string, { catalog: number; sampled: number }>();
      for (const s of photos) {
        insert.run(id, s.imageKey, s.stratum, s.groupKey, s.fold, s.inclusionProbability, now);
        const entry = strata.get(s.stratum) ?? { catalog: 0, sampled: 0 };
        entry.sampled += 1;
        strata.set(s.stratum, entry);
      }
      // Catalog counts per stratum over the same frame, for the stratum table.
      const catalogByStratum = new Map<string, number>();
      for (const input of inputs) {
        const s = tonalStratum(input);
        catalogByStratum.set(s, (catalogByStratum.get(s) ?? 0) + 1);
      }
      const insertStratum = evalDb.prepare(
        `INSERT OR IGNORE INTO eval_strata (snapshot_id, stratum, catalog_count, sampled_count)
         VALUES (?, ?, ?, ?)`,
      );
      for (const [stratum, counts] of strata) {
        insertStratum.run(id, stratum, catalogByStratum.get(stratum) ?? 0, counts.sampled);
      }

      ctx.out(`Snapshot ${id}: ${photos.length} photos from ${inputs.length} catalog images`);
      return 0;
    } finally {
      evalDb.close();
    }
  });
}

/**
 * `evaluate` joins a snapshot's blind labels with one signal's scores and reports
 * Gates A–C and E over them. Gate D is reported separately by `audit` once Lightroom
 * writes exist, since a signal never writes to Lightroom in phase one.
 */
export function cmdEvalEvaluate(ctx: CommandContext): number {
  const snapshotId = stringFlag(ctx.args, 'snapshot');
  const signalId = stringFlag(ctx.args, 'signal');
  const modelVersion = stringFlag(ctx.args, 'model-version');

  return withLibraryDb(ctx, { mustExist: true }, (db, dbPath) => {
    const evalDb = openEvaluationDb(resolveEvalDbPath(dbPath, ctx), { readonly: true });
    try {
      if (!snapshotId || !signalId || !modelVersion) {
        ctx.out('Error: evaluate needs --snapshot, --signal and --model-version');
        return 1;
      }
      const rows = evalDb
        .prepare(
          `SELECT l.image_key AS imageKey, l.set_aside_in_fixer AS labelPositive,
                  l.failure_kind AS failureKind, s.score AS score
           FROM eval_labels l
           JOIN signal_scores s
             ON s.snapshot_id = l.snapshot_id AND s.image_key = l.image_key
           WHERE l.snapshot_id = ? AND s.signal_id = ? AND s.model_version = ?
             AND l.set_aside_in_fixer IS NOT NULL`,
        )
        .all(snapshotId, signalId, modelVersion) as {
        imageKey: string;
        labelPositive: number | null;
        failureKind: string | null;
        score: number;
      }[];

      if (rows.length === 0) {
        ctx.out('No labelled, scored photos for that snapshot and signal.');
        return 0;
      }

      const hardNegatives = new Set(['deliberate-low-key', 'deliberate-high-key', 'deliberate-night']);
      const gateRows: GateRow[] = rows.map((r) => ({
        imageKey: r.imageKey,
        labelPositive: r.labelPositive === 1,
        score: r.score,
        hardNegative: r.failureKind !== null && hardNegatives.has(r.failureKind),
      }));
      const prevalence = gateRows.filter((r) => r.labelPositive).length / gateRows.length;
      const results = [
        gateA(gateRows, prevalence),
        gateB(gateRows),
        gateC(gateRows, 0.02),
        gateE(gateRows, 0.02),
      ];
      for (const g of results) {
        ctx.out(`${g.gate} ${g.passes ? 'PASS' : 'FAIL'} ${g.value.toFixed(4)} (${g.note})`);
      }
      ctx.out(`run ${runHash(gateRows)}`);
      return 0;
    } finally {
      evalDb.close();
    }
  });
}
