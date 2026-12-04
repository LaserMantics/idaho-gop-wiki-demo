// Build-time locator-map assets (no runtime JS):
//   public/maps/idaho-terrain.webp  terrain cropped to Idaho, masked to the state outline, lightened toward paper
//   public/maps/idaho-lines.svg     faint county lines + state outline (one cached file for every page)
//   src/generated/geo.json          simplified, projected path data for each county (county-<slug>) and LD (ld-N)
// Sources: geo-src/ (Census 2023 boundaries and the CGIAR-CSI SRTM hillshade, copied from the map demo).
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SRC = path.resolve('geo-src');
const geo = JSON.parse(fs.readFileSync(path.join(SRC, 'idaho-boundaries.json'), 'utf8'));
const terr = JSON.parse(fs.readFileSync(path.join(SRC, 'terrain.json'), 'utf8'));
const W = 300;                                         // viewBox width
const BBOX = { west: -117.32, east: -110.98, south: 41.93, north: 49.06 };
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const kx = W / (BBOX.east - BBOX.west);
const yTop = mercY(BBOX.north), yBot = mercY(BBOX.south);
// keep Mercator aspect: scale y with the same px-per-radian as x
const pxPerRad = W / (((BBOX.east - BBOX.west) * Math.PI) / 180);
const H = Math.round((yTop - yBot) * pxPerRad * 10) / 10;
const proj = ([lon, lat]) => [(lon - BBOX.west) * kx, (yTop - mercY(lat)) * pxPerRad];

function dp(pts, tol) {               // Douglas–Peucker
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let idx = -1, max = tol;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / L; if (d > max) { max = d; idx = i; } }
    if (idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const r1 = (n) => Math.round(n * 10) / 10;
function toPath(geom, tol = 0.35) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  return polys.map((poly) => poly.map((ring) => {
    const all = ring.map(proj);
    // closed ring: split at the vertex farthest from the start so Douglas–Peucker has a real baseline
    let far = 1, fd = -1;
    all.forEach(([x, y], i) => { const d = Math.hypot(x - all[0][0], y - all[0][1]); if (d > fd) { fd = d; far = i; } });
    const pts = [...dp(all.slice(0, far + 1), tol), ...dp(all.slice(far), tol).slice(1)];
    if (pts.length < 3) return '';
    return 'M' + pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L') + 'Z';
  }).join('')).join('');
}
const slug = (s) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const counties = {}, districts = {};
for (const f of geo.counties.features) counties[`unit/county-${slug(f.properties.name)}`] = toPath(f.geometry);
for (const f of geo.districts.features) districts[`unit/ld-${Number(f.properties.district)}`] = toPath(f.geometry, 0.3);
const outline = Object.values(counties).join('');
fs.mkdirSync('src/generated', { recursive: true });
fs.writeFileSync('src/generated/geo.json', JSON.stringify({ w: W, h: H, counties, districts,
  attribution: 'Terrain: CGIAR-CSI SRTM v4.1 (NASA SRTM). Boundaries: U.S. Census Bureau TIGER/Line cartographic boundaries, 2023.' }));

// lines SVG (fetched once, cached by the browser)
fs.mkdirSync('public/maps', { recursive: true });
const lines = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><g fill="none" stroke="#1F211C" stroke-linejoin="round"><path d="${Object.values(counties).join('')}" stroke-opacity=".34" stroke-width=".45"/></g></svg>`;
fs.writeFileSync('public/maps/idaho-lines.svg', lines);

// terrain: crop Idaho bbox from the Mercator-stretched hillshade, lighten, mask to state outline
const img = sharp(path.join(SRC, terr.file));
const meta = await img.metadata();
const B = terr.bounds;
const tx = (lon) => ((lon - B.west) / (B.east - B.west)) * meta.width;
const ty = (lat) => ((mercY(B.north) - mercY(lat)) / (mercY(B.north) - mercY(B.south))) * meta.height;
const left = Math.round(tx(BBOX.west)), top = Math.round(ty(BBOX.north));
const cw = Math.round(tx(BBOX.east)) - left, ch = Math.round(ty(BBOX.south)) - top;
const OW = 1000, OH = Math.round((OW * H) / W);   // 2x the viewBox for crisp display at ~240-300 CSS px
const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${OW}" height="${OH}"><path d="${outline}" fill="#fff"/></svg>`);
const paper = { r: 247, g: 244, b: 238 };
const base = await img.extract({ left, top, width: cw, height: ch }).resize(OW, OH, { fit: 'fill' })
  .modulate({ saturation: 0.55, brightness: 1.06 }).toBuffer();
const lightened = await sharp(base)
  .composite([{ input: { create: { width: OW, height: OH, channels: 4, background: { ...paper, alpha: 0.5 } } } }]).toBuffer();
await sharp(lightened).ensureAlpha()
  .composite([{ input: await sharp(mask).resize(OW, OH).toBuffer(), blend: 'dest-in' }])
  .webp({ quality: 58, alphaQuality: 70 }).toFile('public/maps/idaho-terrain.webp');
const kb = (f) => Math.round(fs.statSync(f).size / 1024) + ' KB';
console.log(`[maps] viewBox ${W}x${H}; ${Object.keys(counties).length} counties, ${Object.keys(districts).length} districts; terrain ${kb('public/maps/idaho-terrain.webp')}, lines ${kb('public/maps/idaho-lines.svg')}, geo.json ${kb('src/generated/geo.json')}`);
