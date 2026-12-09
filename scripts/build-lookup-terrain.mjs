// Address lookup map background: the dark SRTM hillshade (geo-src/terrain.jpg), cropped to the same Idaho bbox and
// Mercator projection as build-maps.mjs (300-wide viewBox), lifted slightly (brightness 1.5, contrast 1.1) like design D.
// Unmasked, so neighbouring states show as terrain. Loaded only on /lookup/ after a result.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
const SRC = 'geo-src', OUT = 'public/maps/lookup-terrain.webp';
const terr = JSON.parse(fs.readFileSync(path.join(SRC, 'terrain.json'), 'utf8'));
const BBOX = { west: -117.32, east: -110.98, south: 41.93, north: 49.06 };   // keep in sync with build-maps.mjs
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const srcFile = path.join(SRC, terr.file);
if (fs.existsSync(OUT) && fs.statSync(OUT).mtimeMs > fs.statSync(srcFile).mtimeMs && fs.statSync(OUT).mtimeMs > fs.statSync(new URL(import.meta.url)).mtimeMs) {
  console.log('[lookup-terrain] up to date'); process.exit(0);
}
const meta = await sharp(srcFile).metadata();
const B = terr.bounds;
const tx = (lon) => ((lon - B.west) / (B.east - B.west)) * meta.width;
const ty = (lat) => ((mercY(B.north) - mercY(lat)) / (mercY(B.north) - mercY(B.south))) * meta.height;
const left = Math.round(tx(BBOX.west)), top = Math.round(ty(BBOX.north));
const width = Math.round(tx(BBOX.east)) - left, height = Math.round(ty(BBOX.south)) - top;
await sharp(srcFile).extract({ left, top, width, height }).modulate({ brightness: 1.5 }).linear(1.1, -0.05 * 255 * 0.1)
  .webp({ quality: 62, effort: 6 }).toFile(OUT);
console.log(`[lookup-terrain] ${width}x${height} -> ${OUT} ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
