import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';

const dir = mkdtempSync(join(tmpdir(), 'diag-'));
const code = (e: unknown) => `${(e as NodeJS.ErrnoException).code ?? ''} ${(e as Error).message}`;
const make = (path: string, r: number) =>
  sharp({ create: { width: 8, height: 8, channels: 3, background: { r, g: 2, b: 3 } } }).jpeg().toFile(path);

// 5. fsync a handle opened read-only vs read-write
for (const flags of ['r', 'r+']) {
  const p = join(dir, `sync-${flags}.txt`);
  writeFileSync(p, 'x');
  const h = await open(p, flags);
  try { await h.sync(); console.log(`5 sync flags=${flags} ok`); } catch (e) { console.log(`5 sync flags=${flags}`, code(e)); }
  await h.close();
}

// 6. read by buffer, then overwrite (default cache)
{
  const p = join(dir, 'buf.jpg');
  await make(p, 1);
  await sharp(readFileSync(p)).resize(4).toBuffer();
  await sharp(readFileSync(p)).metadata();
  try { await make(p, 9); console.log('6 buffer read then overwrite ok'); } catch (e) { console.log('6 buffer', code(e)); }
}

// 7. sharp.cache(false), read by path, then overwrite
{
  sharp.cache(false);
  const p = join(dir, 'nocache.jpg');
  await make(p, 1);
  await sharp(p).resize(4).toBuffer();
  await sharp(p).metadata();
  try { await make(p, 9); console.log('7 cache(false) path read then overwrite ok'); } catch (e) { console.log('7 cache(false)', code(e)); }
  try { writeFileSync(p, 'y'); console.log('7 writeFileSync ok'); } catch (e) { console.log('7 writeFileSync', code(e)); }
}
