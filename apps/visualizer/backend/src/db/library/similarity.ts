/**
 * Catalog similarity job output.
 *
 * `batch_catalog_similarity` materializes these rows; the API only reads them.
 */
import { nowIsoLocal } from '../../utils/datetime.js';
import type { Db } from '../connection.js';

export interface SimilarityGroupRow {
  group_id: number;
  seed_key: string;
  candidate_count: number | null;
  best_similarity: number | null;
  job_id: string | null;
  created_at: string | null;
}

export interface SimilarityCandidateRow {
  candidate_key: string;
  similarity: number | null;
  rank: number;
  why_matched: string | null;
}

/** Catalog keys with CLIP embeddings, newest first, as batch jobs consume them. */
export function listClipEmbeddedCatalogKeysNewestFirst(db: Db): string[] {
  const rows = db
    .prepare(
      `
        SELECT e.image_key AS key, i.date_taken AS date_taken
        FROM image_clip_embeddings e
        INNER JOIN images i ON i.key = e.image_key
        ORDER BY i.date_taken DESC, i.key DESC
        `,
    )
    .all() as { key: string | null }[];
  return rows.filter((r) => r.key).map((r) => String(r.key));
}

/** Drop every materialized group and candidate, and which photos they were ranked from. */
export function clearCatalogSimilarityResults(db: Db): void {
  db.exec('DELETE FROM catalog_similarity_candidates');
  db.exec('DELETE FROM catalog_similarity_groups');
  db.exec('DELETE FROM catalog_similarity_seeded');
}

/** Photos whose neighbours, ranked from their current vector, are in the tables. */
export function listSimilaritySeededKeys(db: Db): Set<string> {
  const rows = db.prepare('SELECT image_key FROM catalog_similarity_seeded').all() as {
    image_key: string;
  }[];
  return new Set(rows.map((r) => String(r.image_key)));
}

/** Record that `imageKey` has been ranked as a seed. Call inside `libraryWrite`. */
export function markSimilaritySeeded(db: Db, imageKey: string): void {
  db.prepare('INSERT OR IGNORE INTO catalog_similarity_seeded (image_key) VALUES (?)').run(
    imageKey,
  );
}

/** Forget that `imageKey` was ranked, so the next pass ranks it again. Call inside `libraryWrite`. */
export function forgetSimilaritySeeded(db: Db, imageKey: string): void {
  db.prepare('DELETE FROM catalog_similarity_seeded WHERE image_key = ?').run(imageKey);
}

/**
 * Drop every group whose seed, and every candidate whose photo, `keep` rejects;
 * a group left with no candidates goes too. Returns how many groups went.
 * Call inside `libraryWrite`.
 */
export function pruneCatalogSimilarity(db: Db, keep: (imageKey: string) => boolean): number {
  const groups = db
    .prepare('SELECT group_id, seed_key FROM catalog_similarity_groups')
    .all() as { group_id: number; seed_key: string }[];
  const candidates = db
    .prepare('SELECT group_id, candidate_key FROM catalog_similarity_candidates')
    .all() as { group_id: number; candidate_key: string }[];

  const dropCandidates = db.prepare('DELETE FROM catalog_similarity_candidates WHERE group_id = ?');
  const dropGroup = db.prepare('DELETE FROM catalog_similarity_groups WHERE group_id = ?');
  const dropCandidate = db.prepare(
    'DELETE FROM catalog_similarity_candidates WHERE group_id = ? AND candidate_key = ?',
  );
  const remaining = db.prepare(
    `
      SELECT COUNT(*) AS c, MAX(similarity) AS best
      FROM catalog_similarity_candidates WHERE group_id = ?
      `,
  );
  const refresh = db.prepare(
    'UPDATE catalog_similarity_groups SET candidate_count = ?, best_similarity = ? WHERE group_id = ?',
  );

  const dropped = new Set<number>();
  const drop = (groupId: number): void => {
    dropCandidates.run(groupId);
    dropGroup.run(groupId);
    dropped.add(groupId);
  };
  for (const g of groups) if (!keep(String(g.seed_key))) drop(g.group_id);

  const thinned = new Set<number>();
  for (const c of candidates) {
    if (dropped.has(c.group_id) || keep(String(c.candidate_key))) continue;
    dropCandidate.run(c.group_id, c.candidate_key);
    thinned.add(c.group_id);
  }
  for (const groupId of thinned) {
    if (dropped.has(groupId)) continue;
    const left = remaining.get(groupId) as { c: number; best: number | null };
    if (Math.trunc(left.c) === 0) drop(groupId);
    else refresh.run(Math.trunc(left.c), left.best ?? 0, groupId);
  }
  return dropped.size;
}

export interface SimilarityCandidateInput {
  candidate_key: string;
  similarity: number;
  rank?: number;
  why_matched?: string;
}

/** Persist one group and its ranked candidates. Returns the new `group_id`. */
export function insertCatalogSimilarityGroup(
  db: Db,
  args: { seedKey: string; candidates: readonly SimilarityCandidateInput[]; jobId?: string | null },
): number {
  if (args.candidates.length === 0) throw new Error('candidates must not be empty');
  const bestSimilarity = Math.max(...args.candidates.map((c) => Number(c.similarity) || 0));
  const info = db
    .prepare(
      `
        INSERT INTO catalog_similarity_groups
          (seed_key, candidate_count, best_similarity, job_id, created_at)
        VALUES (?, ?, ?, ?, ?)
        `,
    )
    .run(
      args.seedKey,
      args.candidates.length,
      bestSimilarity,
      args.jobId ?? null,
      nowIsoLocal(),
    );
  const groupId = Number(info.lastInsertRowid);

  const stmt = db.prepare(
    `
      INSERT INTO catalog_similarity_candidates
        (group_id, candidate_key, similarity, rank, why_matched)
      VALUES (?, ?, ?, ?, ?)
      `,
  );
  args.candidates.forEach((c, idx) => {
    stmt.run(
      groupId,
      String(c.candidate_key),
      Number(c.similarity),
      Math.trunc(c.rank || idx + 1),
      String(c.why_matched ?? ''),
    );
  });
  return groupId;
}

export function getSimilarityGroupsCount(db: Db): number {
  const row = db.prepare('SELECT COUNT(*) AS c FROM catalog_similarity_groups').get() as
    | { c: number }
    | undefined;
  return row ? Math.trunc(row.c) : 0;
}

/** A page of similarity group summary rows plus the total, newest first. */
export function getCatalogSimilarityGroupsPaginated(
  db: Db,
  opts: { limit: number; offset: number },
): { rows: SimilarityGroupRow[]; total: number } {
  const total = getSimilarityGroupsCount(db);
  const rows = db
    .prepare(
      `
        SELECT group_id, seed_key, candidate_count, best_similarity, job_id, created_at
        FROM catalog_similarity_groups
        ORDER BY created_at DESC, group_id DESC
        LIMIT ? OFFSET ?
        `,
    )
    .all(Math.trunc(opts.limit), Math.trunc(opts.offset)) as SimilarityGroupRow[];
  return { rows, total };
}

/** Ranked candidate rows for one similarity group. */
export function getSimilarityCandidatesForGroup(
  db: Db,
  groupId: number,
): SimilarityCandidateRow[] {
  return db
    .prepare(
      `
        SELECT candidate_key, similarity, rank, why_matched
        FROM catalog_similarity_candidates
        WHERE group_id = ?
        ORDER BY rank ASC, similarity DESC
        `,
    )
    .all(Math.trunc(groupId)) as SimilarityCandidateRow[];
}
