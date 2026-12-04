/**
 * The folders photos live in, for choosing a folder as the scope of a run.
 */
import type { Db } from '../db/connection.js';
import { selectCatalogKeys } from '../jobs/handlers/common.js';

export interface PhotoFolder {
  /** The folder as stored in the photos' paths; a run's `folder` scope. */
  path: string;
  /** The path below the folder every photo shares, or the last part when there is one folder. */
  label: string;
  /** Photos in this folder and below it. */
  photos: number;
}

function parentOf(filepath: string): string | null {
  const cut = Math.max(filepath.lastIndexOf('/'), filepath.lastIndexOf('\\'));
  return cut > 0 ? filepath.slice(0, cut) : null;
}

function commonRoot(paths: readonly string[]): string {
  if (paths.length === 0) return '';
  const split = (p: string) => p.split(/[\\/]/);
  let root = split(paths[0]!);
  for (const p of paths.slice(1)) {
    const parts = split(p);
    let i = 0;
    while (i < root.length && i < parts.length && root[i] === parts[i]) i++;
    root = root.slice(0, i);
  }
  return root.join('/');
}

/** Every folder that holds photos directly, with the photos in it and below it, by path. */
export function listPhotoFolders(db: Db): PhotoFolder[] {
  const keys = new Set(selectCatalogKeys(db, { months: null, year: null, minRating: null, undescribedOnly: false }).map(([k]) => k));
  const rows = db.prepare('SELECT key, filepath FROM images WHERE filepath IS NOT NULL').all() as {
    key: string;
    filepath: string;
  }[];
  const direct = new Map<string, number>();
  for (const r of rows) {
    if (!keys.has(r.key)) continue;
    const parent = parentOf(r.filepath);
    if (parent !== null) direct.set(parent, (direct.get(parent) ?? 0) + 1);
  }
  const folders = [...direct.keys()].sort((a, b) => a.localeCompare(b));
  const root = folders.length > 1 ? commonRoot(folders) : '';
  const below = (folder: string, other: string) =>
    other === folder || other.startsWith(`${folder}/`) || other.startsWith(`${folder}\\`);
  return folders.map((path) => {
    const photos = folders.filter((f) => below(path, f)).reduce((n, f) => n + (direct.get(f) ?? 0), 0);
    const rel = root && path.startsWith(root) ? path.slice(root.length).replace(/^[\\/]/, '') : '';
    const label = rel || path.split(/[\\/]/).pop() || path;
    return { path, label, photos };
  });
}
