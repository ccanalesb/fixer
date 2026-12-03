/**
 * Schema v21: which photos catalog similarity has ranked.
 *
 * Before v21 every similarity run ranked the whole catalog, so a library with
 * groups and no change since its last ranking has ranked every embedded photo the
 * grid shows. When a change is pending, which photos it touched is unknown, and
 * the table starts empty.
 */
import type { Db } from '../connection.js';
import { CHANGED_SINCE_RANKING_META_KEY } from './ranking-stale.js';

export function upgradeSimilaritySeededTable(db: Db): void {
  db.exec('CREATE TABLE IF NOT EXISTS catalog_similarity_seeded (image_key TEXT PRIMARY KEY)');

  const hasGroups = db.prepare('SELECT 1 FROM catalog_similarity_groups LIMIT 1').get();
  const changePending = db
    .prepare('SELECT 1 FROM library_meta WHERE key = ?')
    .get(CHANGED_SINCE_RANKING_META_KEY);
  if (!hasGroups || changePending) return;

  const hidden = new Set(
    (
      db
        .prepare(
          `SELECT m.image_key AS image_key FROM image_stack_members m
           INNER JOIN image_stacks s ON s.stack_id = m.stack_id
           WHERE m.image_key <> s.representative_key`,
        )
        .all() as { image_key: string }[]
    ).map((r) => String(r.image_key)),
  );
  const embedded = db.prepare('SELECT image_key FROM image_clip_embeddings').all() as {
    image_key: string;
  }[];
  const insert = db.prepare(
    'INSERT OR IGNORE INTO catalog_similarity_seeded (image_key) VALUES (?)',
  );
  for (const { image_key } of embedded) {
    if (!hidden.has(String(image_key))) insert.run(String(image_key));
  }
}
