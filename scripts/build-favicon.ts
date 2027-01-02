/**
 * Render `src/app/icon.svg` into `src/app/favicon.ico`.
 *
 * Next.js serves both files from `src/app` on its own: modern browsers take
 * the SVG, older ones and some bookmark bars still ask for `/favicon.ico`.
 * The `.ico` is therefore a build product, not artwork — the source of truth
 * is the SVG, which is itself a render of the mark in
 * `src/components/brand/AscendryMark.tsx`. Change the mark, change the SVG,
 * then run `npm run build:favicon` and commit the result.
 *
 * `sharp` is not a direct dependency: it arrives with Next, which uses it for
 * image optimisation. That is enough for a script that runs by hand a few
 * times a year, and if an install ever skips it the catch below says so
 * instead of dying on a module path.
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** The sizes Windows, macOS and pinned-tab UIs actually ask an .ico for. */
const SIZES = [16, 32, 48];

/**
 * The 16px frame is drawn from this instead of from `icon.svg`.
 *
 * A browser tab is 16 CSS px. At that size the three rim ticks and the gaps
 * they sit in fall below one pixel each and smear the wheel into a blob — you
 * can see it by rendering `icon.svg` at 16 and blowing it back up. So the
 * smallest frame keeps only what survives: one ring, one hub, same colours,
 * same idea. Everything 32px and up uses the real mark.
 */
const SMALL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" fill="none">
  <rect width="32" height="32" rx="7" fill="#5a5fe0"/>
  <circle cx="16" cy="16" r="9.5" fill="none" stroke="#ffffff" stroke-width="3"/>
  <circle cx="16" cy="16" r="3.2" fill="#ffffff"/>
</svg>
`;

const root = path.join(import.meta.dirname, '..');
const source = path.join(root, 'src', 'app', 'icon.svg');
const target = path.join(root, 'src', 'app', 'favicon.ico');

/**
 * An .ico is a 6-byte header, one 16-byte directory entry per image, then the
 * images themselves. The images are PNGs here rather than raw BMP bitmaps —
 * every browser released this decade reads that, and it keeps the file small.
 */
function packIco(images: { size: number; png: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // 1 = icon
  header.writeUInt16LE(images.length, 4);

  let offset = 6 + images.length * 16;
  const entries: Buffer[] = [];

  for (const { size, png } of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size === 256 ? 0 : size, 0); // width, 0 means 256
    entry.writeUInt8(size === 256 ? 0 : size, 1); // height
    entry.writeUInt8(0, 2); // palette size, 0 for truecolour
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // colour planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

async function main() {
  let sharp: typeof import('sharp');
  try {
    sharp = (await import('sharp')).default;
  } catch {
    console.error(
      'This script needs sharp, which normally arrives with Next.js.\n' +
        'Install it for this run with: npm i -D sharp',
    );
    process.exit(1);
  }

  const svg = await readFile(source);
  const small = Buffer.from(SMALL_SVG);

  const images = await Promise.all(
    SIZES.map(async (size) => ({
      size,
      // density: sharp rasterises the SVG at this DPI before resizing, so a
      // 16px icon is drawn at 16px rather than shrunk from 32 and smeared.
      png: await sharp(size < 32 ? small : svg, { density: (72 * size) / 32 })
        .resize(size, size)
        .png({ compressionLevel: 9 })
        .toBuffer(),
    })),
  );

  const ico = packIco(images);
  await writeFile(target, ico);

  console.log(
    `${path.relative(root, target)}: ${SIZES.join('/')} px, ${ico.length} bytes, ` +
      `sha256 ${createHash('sha256').update(ico).digest('hex').slice(0, 16)}`,
  );
}

main();
