import { mkdtempSync, writeFileSync, renameSync, accessSync, constants, mkdirSync, chmodSync, readdirSync } from 'node:fs';
import { rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { ExifTool } from 'exiftool-vendored';

const dir = mkdtempSync(join(tmpdir(), 'diag-'));
const code = (e: unknown) => `${(e as NodeJS.ErrnoException).code ?? ''} ${(e as Error).message}`;

async function renameWithRetry(src: string, dest: string): Promise<string> {
  const start = Date.now();
  for (let i = 0; ; i++) {
    try {
      await rename(src, dest);
      return `ok after ${i} retries, ${Date.now() - start} ms`;
    } catch (e) {
      if (Date.now() - start > 10000) return `gave up: ${code(e)}`;
      await new Promise((r) => setTimeout(r, 50));
    }
  }
}

// 1. rename over a file sharp just wrote
{
  const photo = join(dir, 'pic.jpg');
  await sharp({ create: { width: 4, height: 4, channels: 3, background: { r: 1, g: 2, b: 3 } } }).jpeg().toFile(photo);
  try { accessSync(dir, constants.W_OK); console.log('1 access dir W_OK ok'); } catch (e) { console.log('1 access dir', code(e)); }
  try { accessSync(photo, constants.W_OK); console.log('1 access photo W_OK ok'); } catch (e) { console.log('1 access photo', code(e)); }
  const tmp = join(dir, '.t1.jpg');
  writeFileSync(tmp, 'x');
  try { renameSync(tmp, photo); console.log('1 rename immediate ok'); } catch (e) { console.log('1 rename immediate', code(e)); console.log('1', await renameWithRetry(tmp, photo)); }
}

// 2. exiftool writes a temp copy, then rename over the original
{
  const tool = new ExifTool({ maxProcs: 1 });
  const photo = join(dir, 'pic2.jpg');
  await sharp({ create: { width: 4, height: 4, channels: 3, background: { r: 1, g: 2, b: 3 } } }).jpeg().toFile(photo);
  const tmp = join(dir, '.t2.jpg');
  writeFileSync(tmp, await sharp(photo).toBuffer());
  try { await tool.write(tmp, { Rating: 2 }, ['-overwrite_original']); console.log('2 exiftool write ok'); } catch (e) { console.log('2 exiftool write', code(e)); }
  try { renameSync(tmp, photo); console.log('2 rename ok'); } catch (e) { console.log('2 rename', code(e)); console.log('2', await renameWithRetry(tmp, photo)); }
  await tool.end();
}

// 3. sharp reads a file, then sharp overwrites it
for (const files of [undefined, 0]) {
  if (files === 0) sharp.cache({ files: 0 });
  const photo = join(dir, `pic3-${files}.jpg`);
  await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 1, g: 2, b: 3 } } }).jpeg().toFile(photo);
  await sharp(photo).resize(4).toBuffer();
  try {
    await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 9, g: 9, b: 9 } } }).jpeg().toFile(photo);
    console.log(`3 cache.files=${files} overwrite ok`);
  } catch (e) { console.log(`3 cache.files=${files} overwrite`, code(e)); }
  try { writeFileSync(photo, 'y'); console.log(`3 cache.files=${files} writeFileSync ok`); } catch (e) { console.log(`3 cache.files=${files} writeFileSync`, code(e)); }
}

// 4. chmod 000 on a directory
{
  const d = join(dir, 'locked');
  mkdirSync(d);
  chmodSync(d, 0o000);
  try { readdirSync(d); console.log('4 readdir after chmod 000 ok'); } catch (e) { console.log('4 readdir', code(e)); }
}
console.log('tmpdir', tmpdir());
