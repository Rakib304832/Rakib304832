// build-avatar.mjs
// Converts the profile photo into a 40x40 colour grid, a 7-shade brightness
// grid, a PNG preview and a static SVG. Adapted from the supplied build-avatar.js.
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const config = JSON.parse(fs.readFileSync(path.join(root, 'profile/config.json'), 'utf8'));

const INPUT = process.argv[2] || path.join(root, config.photo);
const OUT_DIR = path.join(root, 'profile');
const GRID = 40;
// Face detected around x=440, y=129..330. Square crop keeps hair to chin
// without the neck and surrounding background dominating the 40x40 grid.
const CROP = { left: 310, top: 100, width: 260, height: 260 };

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.copyFileSync(INPUT, path.join(OUT_DIR, 'avatar.jpg'));

const { data, info } = await sharp(INPUT)
  .extract(CROP)
  .greyscale()
  .normalise()
  .linear(1.4, -60)
  .resize(GRID, GRID, { kernel: 'lanczos3', fit: 'fill' })
  .removeAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });

const grid = [];
const shades = [];
for (let y = 0; y < info.height; y++) {
  const row = [];
  const shadeRow = [];
  for (let x = 0; x < info.width; x++) {
    const i = (y * info.width + x) * info.channels;
    const lum = info.channels === 1 ? data[i] : 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    const hex = Math.round(lum).toString(16).padStart(2, '0').repeat(3);
    row.push('#' + hex);
    // Bright background -> 0 (empty), dark hair/eyes -> 6 (full).
    shadeRow.push(Math.max(0, Math.min(6, 6 - Math.floor((lum / 256) * 7))));
  }
  grid.push(row);
  shades.push(shadeRow);
}

fs.writeFileSync(path.join(OUT_DIR, 'avatar-grid.json'), JSON.stringify(grid));
fs.writeFileSync(path.join(OUT_DIR, 'avatar-shades.json'), JSON.stringify(shades));

const raw = { raw: { width: GRID, height: GRID, channels: info.channels } };
await sharp(data, raw).png().toFile(path.join(OUT_DIR, 'avatar-40.png'));
await sharp(data, raw).resize(800, 800, { kernel: 'nearest' }).png()
  .toFile(path.join(OUT_DIR, 'avatar-preview.png'));

const rects = grid
  .flatMap((row, y) => row.map((c, x) => `<rect x="${x}" y="${y}" width="1" height="1" fill="${c}"/>`))
  .join('');
fs.writeFileSync(
  path.join(OUT_DIR, 'avatar-grid.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${GRID} ${GRID}" shape-rendering="crispEdges">${rects}</svg>`
);

console.log('Avatar grid written (40x40, 7 shades).');
