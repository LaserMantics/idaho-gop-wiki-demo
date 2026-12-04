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
const r2 = (n) => Math.round(n * 100) / 100;
function toPath(geom, tol = 0.35, R = r1) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  return polys.map((poly) => poly.map((ring) => {
    const all = ring.map(proj);
    // closed ring: split at the vertex farthest from the start so Douglas–Peucker has a real baseline
    let far = 1, fd = -1;
    all.forEach(([x, y], i) => { const d = Math.hypot(x - all[0][0], y - all[0][1]); if (d > fd) { fd = d; far = i; } });
    const pts = [...dp(all.slice(0, far + 1), tol), ...dp(all.slice(far), tol).slice(1)];
    if (pts.length < 3) return '';
    return 'M' + pts.map(([x, y]) => `${R(x)} ${R(y)}`).join('L') + 'Z';
  }).join('')).join('');
}
const slug = (s) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const counties = {}, districts = {};
// Keyed by Census GEOID (contract 0.3 unit.geo.geoid): counties 16001.., LDs 16001..16035 (separate namespaces).
for (const f of geo.counties.features) counties[f.properties.fips] = toPath(f.geometry);
for (const f of geo.districts.features) districts[f.properties.geoid] = toPath(f.geometry, 0.3);
// silhouettes: near-source detail (tol 0.03 viewBox units ~ 60 m), 2-decimal coords; build-time only (inlined per page)
const countiesHi = {}, districtsHi = {};
for (const f of geo.counties.features) countiesHi[f.properties.fips] = toPath(f.geometry, 0.03, r2);
for (const f of geo.districts.features) districtsHi[f.properties.geoid] = toPath(f.geometry, 0.03, r2);
const outline = Object.values(counties).join('');
fs.mkdirSync('src/generated', { recursive: true });
// lines SVG (fetched once, cached by the browser)
fs.mkdirSync('public/maps', { recursive: true });
const lines = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><g fill="none" stroke="#1F211C" stroke-linejoin="round"><path d="${Object.values(counties).join('')}" stroke-opacity=".34" stroke-width=".45"/></g></svg>`;
fs.writeFileSync('public/maps/idaho-lines.svg', lines);

// terrain: crop Idaho bbox from the Mercator-stretched hillshade, colour-grade it (earthy book-plate palette),
// mask to the state outline. The source render is very dark, so grading = levels + gentle saturation + warm shift + paper veil.
const img = sharp(path.join(SRC, terr.file));
const meta = await img.metadata();
const B = terr.bounds;
const tx = (lon) => ((lon - B.west) / (B.east - B.west)) * meta.width;
const ty = (lat) => ((mercY(B.north) - mercY(lat)) / (mercY(B.north) - mercY(B.south))) * meta.height;
const left = Math.round(tx(BBOX.west)), top = Math.round(ty(BBOX.north));
const cw = Math.round(tx(BBOX.east)) - left, ch = Math.round(ty(BBOX.south)) - top;
const LO = 8, HI = 120, GAMMA = 0.75, VEIL = 0.22, SAT = 1.3;
const PAPER = [247, 244, 238], WARM = [1, 240 / 255, 215 / 255];
const lut = new Uint8Array(256);
for (let i = 0; i < 256; i++) lut[i] = i <= LO ? 0 : i >= HI ? 255 : Math.round(255 * ((i - LO) / (HI - LO)) ** GAMMA);
async function graded(buf) {               // buf: sharp pipeline -> raw RGB
  const { data, info } = await buf.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 3) {
    let r = lut[data[i]], g = lut[data[i + 1]], b = lut[data[i + 2]];
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    r = l + (r - l) * SAT; g = l + (g - l) * SAT; b = l + (b - l) * SAT;
    g *= 0.95; b *= 0.8;                                   // warm: mute cyan/blue toward sage
    r *= WARM[0]; g *= WARM[1]; b *= WARM[2];
    data[i] = Math.max(0, Math.min(255, r * (1 - VEIL) + PAPER[0] * VEIL));
    data[i + 1] = Math.max(0, Math.min(255, g * (1 - VEIL) + PAPER[1] * VEIL));
    data[i + 2] = Math.max(0, Math.min(255, b * (1 - VEIL) + PAPER[2] * VEIL));
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } });
}
// full-resolution graded Idaho crop, kept in memory for per-unit crops
const fullRaw = await (await graded(sharp(path.join(SRC, terr.file)).extract({ left, top, width: cw, height: ch }))).png().toBuffer();
const outlineMask = (w, h) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${w}" height="${h}" preserveAspectRatio="none"><path d="${outline}" fill="#fff"/></svg>`);
for (const OW of [600, 1000]) {
  const OH = Math.round((OW * H) / W);
  await sharp(await sharp(fullRaw).resize(OW, OH, { fit: 'fill' }).sharpen({ sigma: 0.7, m1: 0.4, m2: 1.4 }).ensureAlpha().toBuffer())
    .composite([{ input: await sharp(outlineMask(OW, OH)).resize(OW, OH).toBuffer(), blend: 'dest-in' }])
    .webp({ quality: 55, alphaQuality: 60, effort: 6 }).toFile(`public/maps/idaho-terrain${OW === 1000 ? '' : '-' + OW}.webp`);
}

// per-unit terrain crops for masthead silhouettes (true relief, same projection): ~2x the 13rem x 5:7 slot
fs.mkdirSync('public/maps/units', { recursive: true });
const pxX = cw / W, pxY = ch / H;                       // source px per viewBox unit
const bboxOf = (ds) => {
  const pts = ds.flatMap((d) => [...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])]));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const pad = Math.max(w, h, 1) * 0.08;
  return { x: r1(x0 - pad), y: r1(y0 - pad), w: r1(w + 2 * pad), h: r1(h + 2 * pad) };
};
// regions = union of member counties, read from the data contract (county unit.geo.geoid)
const DATA = path.resolve(process.env.WIKI_DATA_DIR || '../backend/data/site', 'unit');
const regionsIn = fs.existsSync(DATA) ? fs.readdirSync(DATA).filter((f) => /^region-\d+\.json$/.test(f)).map((f) => {
  const r = JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
  const fips = (r.counties ?? []).map((c) => { const cf = path.join(DATA, c.id.replace(/^unit\//, '') + '.json'); return fs.existsSync(cf) ? JSON.parse(fs.readFileSync(cf, 'utf8')).geo?.geoid : null; }).filter(Boolean);
  return { id: r.slug ?? f.replace(/\.json$/, ''), fips };
}) : [];
const unitShapes = {
  ...Object.fromEntries(Object.entries(counties).map(([k, d]) => [`county-${k}`, [d]])),
  ...Object.fromEntries(Object.entries(districts).map(([k, d]) => [`ld-${k}`, [d]])),
  ...Object.fromEntries((regionsIn ?? []).map((r) => [`region-${r.id}`, r.fips.map((f) => counties[f]).filter(Boolean)])),
};
const crops = {};
// detail pass: local contrast (CLAHE) + unsharp, both stronger for small units where the source has few pixels.
// Palette is unchanged: CLAHE in sharp works on lightness only.
const fullMeta = { width: cw, height: ch };
for (const [id, ds] of Object.entries(unitShapes)) {
  const bb = bboxOf(ds);
  const sx = Math.max(0, Math.floor(bb.x * pxX)), sy = Math.max(0, Math.floor(bb.y * pxY));
  const sw = Math.min(fullMeta.width - sx, Math.ceil(bb.w * pxX)), sh = Math.min(fullMeta.height - sy, Math.ceil(bb.h * pxY));
  // exact viewBox rect covered by the integer pixel crop
  const rect = { x: r1(sx / pxX), y: r1(sy / pxY), w: r1(sw / pxX), h: r1(sh / pxY) };
  const scale = Math.min(420 / sw, 588 / sh);
  const ow = Math.max(8, Math.round(sw * scale)), oh = Math.max(8, Math.round(sh * scale));
  const file = `maps/units/${id}.webp`;
  const up = Math.min(6, Math.max(1, scale));          // 1 = big county, 6 = tiny Boise-area LD
  const tile = Math.max(3, Math.round(Math.min(ow, oh) / 6));
  let q = 70, out;
  const img2 = await sharp(fullRaw).extract({ left: sx, top: sy, width: sw, height: sh })
    .resize(ow, oh, { kernel: up > 2 ? 'cubic' : 'lanczos3' })
    // tiny units: the source has ~10 px across them, so soften JPEG block edges before boosting relief (no invented detail)
    .blur(up > 2 ? 0.5 + (up - 2) * 0.9 : 0.3)
    .clahe({ width: tile, height: tile, maxSlope: Math.round(2 + up * 0.8) })
    .sharpen({ sigma: 0.6 + up * 0.25, m1: 0.5, m2: 1.6 + up * 0.3 }).toBuffer();
  for (;;) { out = await sharp(img2).webp({ quality: q, effort: 6 }).toBuffer(); if (out.length < 60 * 1024 || q <= 40) break; q -= 6; }
  fs.writeFileSync(`public/${file}`, out);
  crops[id] = { file, ...rect, box: bb };
}
fs.writeFileSync('src/generated/geo-hi.json', JSON.stringify({ counties: countiesHi, districts: districtsHi }));
fs.writeFileSync('src/generated/geo.json', JSON.stringify({ w: W, h: H, counties, districts, crops,
  attribution: 'Terrain: CGIAR-CSI SRTM v4.1 (NASA SRTM). Boundaries: U.S. Census Bureau TIGER/Line cartographic boundaries, 2023.' }));
const kb = (f) => Math.round(fs.statSync(f).size / 1024) + ' KB';
const sizes = fs.readdirSync('public/maps/units').map((f) => fs.statSync('public/maps/units/' + f).size);
const unitKB = sizes.reduce((a, b) => a + b, 0);
console.log(`[maps] largest crop ${Math.round(Math.max(...sizes) / 1024)} KB`);
console.log(`[maps] units ${Object.keys(crops).length} crops, ${Math.round(unitKB / 1024)} KB total`);
console.log(`[maps] viewBox ${W}x${H}; ${Object.keys(counties).length} counties, ${Object.keys(districts).length} districts; terrain ${kb('public/maps/idaho-terrain.webp')}, lines ${kb('public/maps/idaho-lines.svg')}, geo.json ${kb('src/generated/geo.json')}`);
