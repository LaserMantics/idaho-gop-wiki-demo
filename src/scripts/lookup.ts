// Find your districts. Privacy: the address goes only from this browser to the geocoder (Census, then Nominatim).
// It is never sent to The Record, written to storage, or logged; the page URL holds districts only unless the user
// explicitly copies a link with the address. No console logging of addresses anywhere in this file.
type LL = [number, number];
type Ring = LL[];
type Geom = { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };
type Feat<P> = { type: 'Feature'; properties: P; geometry: Geom; _bb?: number[]; _d?: string };
type FC<P> = { features: Feat<P>[] };
type Person = { r: string; n: string; u: string | null; s: string; f: string[]; ph: string | null; a: string | null; st: string | null; no?: string };
type Src = { l: string; t: string | null; u: string | null; d: string | null };
type Body = { n: string; u: string; o: Person[]; src: Src[]; as_of: string | null };
type LdData = Body & { leg: Person[]; legSrc: Src[]; missing: string[]; note: string | null };
type StateData = { lds: Record<string, LdData>; regions: Record<string, Body & { counties: string[] }>; cds: Record<string, Body>; senate: Body | null; party: Body | null; gov: Body | null };
type PrecRec = { n: string; u: string; t: Person[]; src: Src[]; as_of: string | null };
type CountyData = Body & { id: string; fips: string; region: string | null; counts: { seats: number; named: number; vacant: number; precincts?: number }; web: { l: string; u: string }[]; precincts: Record<string, PrecRec> };
type PcP = { k: string; n: string; no: string; ld: number | null; cd: number | null; u: string | null; how: string | null };
type Cfg = { base: string; geo: string; data: string; terrain: string; W: number; H: number; bbox: { west: number; east: number; south: number; north: number }; coverage: string[]; counties: string[] };

const root = document.querySelector<HTMLElement>('[data-lookup]');
if (root) init(root);

function init(root: HTMLElement) {
  const cfg: Cfg = JSON.parse(root.dataset.lookup!);
  const $ = <T extends Element = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const form = $<HTMLFormElement>('[data-lk-form]'), input = $<HTMLInputElement>('[data-lk-q]'), go = $<HTMLButtonElement>('[data-lk-go]');
  const statusEl = $('[data-lk-status]'), errEl = $('[data-lk-error]'), results = $('[data-lk-results]');
  const ladder = $('[data-lk-ladder]'), notesEl = $('[data-lk-notes]'), addrEl = $('[data-lk-addr]');
  const svg = $<SVGSVGElement>('[data-lk-map]'), pinpop = $('[data-lk-pinpop]'), mapbox = $('[data-lk-mapbox]');
  const locBtn = $<HTMLButtonElement>('[data-lk-locate]');
  const shareAddrBtn = $<HTMLButtonElement>('[data-lk-share="address"]');
  const B = cfg.base;
  const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
  const href = (p: string) => esc(B + p);
  const fmtDate = (d: string | null | undefined) => {
    if (!d) return 'unknown';
    const [y, m, dd] = d.split('-').map(Number);
    return new Date(Date.UTC(y, (m || 1) - 1, dd || 1)).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
  };
  // Census returns UPPERCASE addresses: show them in title case (short words such as ID, N, SE stay capitals)
  const tc = (t: string) => t === t.toUpperCase() ? t.toLowerCase().replace(/\b[a-z][a-z']*/g, (w) => /^(id|n|s|e|w|ne|nw|se|sw|po)$/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)).replace(/\b(\d+)(St|Nd|Rd|Th)\b/g, (_m, n, x) => n + x.toLowerCase()) : t;
  const slugify = (s: string) => s.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  // ------------------------------------------------------------ loading (lazy, cached)
  const cache = new Map<string, Promise<any>>();
  const getJSON = <T>(u: string): Promise<T> => {
    if (!cache.has(u)) cache.set(u, fetch(u).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).catch((e) => { cache.delete(u); throw e; }));
    return cache.get(u)!;
  };
  const geoFile = (n: string) => getJSON<FC<any>>(cfg.geo + n);

  // ------------------------------------------------------------ geometry
  const bboxOf = (g: Geom) => {
    let w = 180, s = 90, e = -180, n = -90;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    for (const p of polys) for (const [x, y] of p[0]) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
    return [w, s, e, n];
  };
  const bb = (f: Feat<any>) => (f._bb ??= bboxOf(f.geometry));
  const inRing = (pt: LL, r: Ring) => {
    let inside = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const inGeom = (pt: LL, g: Geom) => {
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    return polys.some((p) => inRing(pt, p[0]) && !p.slice(1).some((h) => inRing(pt, h)));
  };
  // distance in metres from pt to the nearest edge of g (equirectangular, fine at this scale)
  const edgeDist = (pt: LL, g: Geom) => {
    const kx = 111320 * Math.cos((pt[1] * Math.PI) / 180), ky = 110540;
    let best = Infinity;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    for (const p of polys) for (const r of p) for (let i = 1; i < r.length; i++) {
      const ax = (r[i - 1][0] - pt[0]) * kx, ay = (r[i - 1][1] - pt[1]) * ky, bx = (r[i][0] - pt[0]) * kx, by = (r[i][1] - pt[1]) * ky;
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
      const d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d < best) best = d;
    }
    return best;
  };
  const NEAR = 60;   // metres: simplified lines can be off by ~5-30 m, so anything this close is flagged
  type Hit<P> = { f: Feat<P>; near: number; snapped: boolean } | null;
  function locateIn<P>(fc: FC<P>, pt: LL): Hit<P> {
    const pad = 0.001;
    const cands = fc.features.filter((f) => { const b = bb(f); return pt[0] >= b[0] - pad && pt[0] <= b[2] + pad && pt[1] >= b[1] - pad && pt[1] <= b[3] + pad; });
    const inside = cands.find((f) => inGeom(pt, f.geometry));
    if (inside) return { f: inside, near: edgeDist(pt, inside.geometry), snapped: false };
    let best: Feat<P> | null = null, bd = Infinity;
    for (const f of cands) { const d = edgeDist(pt, f.geometry); if (d < bd) { bd = d; best = f; } }
    return best && bd <= NEAR ? { f: best, near: 0, snapped: true } : null;
  }

  // ------------------------------------------------------------ projection (same as scripts/build-maps.mjs)
  const { W, H, bbox } = cfg;
  const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const kx = W / (bbox.east - bbox.west), pxPerRad = W / (((bbox.east - bbox.west) * Math.PI) / 180), yTop = mercY(bbox.north);
  const proj = (p: LL): [number, number] => [(p[0] - bbox.west) * kx, (yTop - mercY(p[1])) * pxPerRad];
  const pathD = (f: Feat<any>) => {
    if (f._d) return f._d;
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    let d = '';
    for (const p of polys) for (const r of p) {
      d += 'M' + r.map((c) => { const [x, y] = proj(c); return `${x.toFixed(3)} ${y.toFixed(3)}`; }).join('L') + 'Z';
    }
    return (f._d = d);
  };
  const projBB = (b: number[]) => { const [x0, y0] = proj([b[0], b[3]]); const [x1, y1] = proj([b[2], b[1]]); return [x0, y0, x1, y1]; };
  const centroid = (f: Feat<any>) => {   // label point: centre of the largest ring's bbox, nudged inside if needed
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    let big = polys[0], area = 0;
    for (const p of polys) { const b = bboxOf({ type: 'Polygon', coordinates: p }); const a = (b[2] - b[0]) * (b[3] - b[1]); if (a > area) { area = a; big = p; } }
    let sx = 0, sy = 0; for (const [x, y] of big[0]) { sx += x; sy += y; }
    const c: LL = [sx / big[0].length, sy / big[0].length];
    return inGeom(c, { type: 'Polygon', coordinates: big }) ? c : big[0][Math.floor(big[0].length / 3)];
  };

  // ------------------------------------------------------------ UI state helpers
  const setStatus = (s: string) => { statusEl.textContent = s; };
  const showError = (html: string) => { errEl.innerHTML = html; errEl.hidden = false; results.hidden = true; setStatus(''); };
  const clearError = () => { errEl.hidden = true; errEl.innerHTML = ''; };
  const busy = (on: boolean) => { go.disabled = on; locBtn.disabled = on; form.setAttribute('aria-busy', String(on)); };
  const LIST = (county?: string) => `${B}precincts/${county ? `?county=${encodeURIComponent(county)}` : ''}`;
  const officialHelp = `Check your registration and polling place at <a href="https://voteidaho.gov/" rel="noopener">VoteIdaho.gov</a>.`;

  // ------------------------------------------------------------ geocoding
  type Geo = { pt: LL; label: string; via: 'census' | 'osm' | 'device'; census?: { county?: string; ld?: number; cd?: number } };
  class OutsideIdaho extends Error { constructor(public where: string) { super('outside'); } }
  class NotFound extends Error {}
  let jsonpN = 0;
  function jsonp(u: string, timeout = 12000): Promise<any> {
    return new Promise((resolve, reject) => {
      const cb = `__lkCensus${Date.now().toString(36)}${jsonpN++}`;
      const s = document.createElement('script');
      const done = (fn: () => void) => { clearTimeout(t); delete (window as any)[cb]; s.remove(); fn(); };
      const t = setTimeout(() => done(() => reject(new Error('timeout'))), timeout);
      (window as any)[cb] = (data: any) => done(() => resolve(data));
      s.onerror = () => done(() => reject(new Error('network')));
      s.src = `${u}&format=jsonp&callback=${cb}`;
      s.referrerPolicy = 'no-referrer';
      document.head.appendChild(s);
    });
  }
  async function census(q: string): Promise<Geo | null> {
    const u = 'https://geocoding.geo.census.gov/geocoder/geographies/onelineaddress?' + new URLSearchParams({ address: q, benchmark: 'Public_AR_Current', vintage: 'Current_Current', layers: 'all' }).toString();
    const j = await jsonp(u);
    const m = j?.result?.addressMatches?.[0];
    if (!m) return null;
    if (m.addressComponents?.state && m.addressComponents.state !== 'ID') throw new OutsideIdaho(m.addressComponents.state);
    const g = m.geographies ?? {};
    const pick = (re: RegExp) => { const k = Object.keys(g).find((x) => re.test(x)); return k ? g[k]?.[0] : undefined; };
    const co = pick(/^Counties$/), sl = pick(/Legislative Districts - Upper/), cd = pick(/Congressional Districts/);
    return { pt: [m.coordinates.x, m.coordinates.y], label: m.matchedAddress, via: 'census',
      census: { county: co?.GEOID, ld: sl?.BASENAME ? Number(sl.BASENAME) : undefined, cd: cd?.BASENAME ? Number(cd.BASENAME) : undefined } };
  }
  let lastOsm = 0;
  async function nominatim(q: string): Promise<Geo | null> {
    const wait = 1100 - (Date.now() - lastOsm);                     // policy: at most 1 request per second
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastOsm = Date.now();
    const u = 'https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'us', limit: '1', addressdetails: '1' }).toString();
    const r = await fetch(u, { referrerPolicy: 'strict-origin-when-cross-origin', headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`Nominatim HTTP ${r.status}`);
    const j = await r.json();
    const m = j?.[0];
    if (!m) return null;
    const st = m.address?.state;
    if (st && st !== 'Idaho') throw new OutsideIdaho(st);
    return { pt: [Number(m.lon), Number(m.lat)], label: m.display_name.replace(/, United States$/, ''), via: 'osm' };
  }
  async function geocode(q: string): Promise<Geo> {
    let censusFailed = false;
    try { const g = await census(q); if (g) return g; } catch (e) { if (e instanceof OutsideIdaho) throw e; censusFailed = true; }
    setStatus(censusFailed ? 'The Census geocoder did not answer; trying OpenStreetMap…' : 'No Census match; trying OpenStreetMap…');
    const g = await nominatim(q);
    if (g) return g;
    throw new NotFound();
  }

  // ------------------------------------------------------------ the match
  type Result = {
    geo: Geo | null; county: Feat<{ fips: string; name: string }>; countyHit: NonNullable<Hit<any>> | null;
    ld: Feat<{ ld: number }> | null; ldHit: Hit<any>; cd: Feat<{ cd: number }> | null; cdHit: Hit<any>;
    pc: Feat<PcP> | null; pcHit: Hit<any>; pcFileMissing: boolean; cslug: string;
    state: StateData; cdata: CountyData; lds: FC<{ ld: number }>; countiesFC: FC<{ fips: string; name: string }>; pcs: FC<PcP> | null;
  };
  async function resolvePoint(geo: Geo): Promise<Result> {
    const countiesFC = await geoFile('county.json') as FC<{ fips: string; name: string }>;
    const ch = locateIn(countiesFC, geo.pt);
    if (!ch) throw new OutsideIdaho('');
    const cslug = slugify(ch.f.properties.name);
    const hasPc = cfg.coverage.includes(cslug);
    const [lds, cds, pcs, state, cdata] = await Promise.all([
      geoFile('ld.json') as Promise<FC<{ ld: number }>>, geoFile('cd.json') as Promise<FC<{ cd: number }>>,
      hasPc ? geoFile(`precincts/${cslug}.json`) as Promise<FC<PcP>> : Promise.resolve(null),
      getJSON<StateData>(cfg.data + 'state.json'), getJSON<CountyData>(cfg.data + `county-${cslug}.json`)]);
    const ldHit = locateIn(lds, geo.pt), cdHit = locateIn(cds, geo.pt), pcHit = pcs ? locateIn(pcs, geo.pt) : null;
    return { geo, county: ch.f, countyHit: ch, ld: ldHit?.f ?? null, ldHit, cd: cdHit?.f ?? null, cdHit, pc: pcHit?.f ?? null, pcHit, pcFileMissing: !hasPc, cslug, state, cdata, lds, countiesFC, pcs };
  }
  async function resolveIds(p: URLSearchParams): Promise<Result | null> {
    const cslug = p.get('county'); if (!cslug || !cfg.counties.includes(`county-${cslug}`)) return null;
    const countiesFC = await geoFile('county.json') as FC<{ fips: string; name: string }>;
    const county = countiesFC.features.find((f) => slugify(f.properties.name) === cslug); if (!county) return null;
    const hasPc = cfg.coverage.includes(cslug);
    const [lds, cds, pcs, state, cdata] = await Promise.all([
      geoFile('ld.json') as Promise<FC<{ ld: number }>>, geoFile('cd.json') as Promise<FC<{ cd: number }>>,
      hasPc ? geoFile(`precincts/${cslug}.json`) as Promise<FC<PcP>> : Promise.resolve(null),
      getJSON<StateData>(cfg.data + 'state.json'), getJSON<CountyData>(cfg.data + `county-${cslug}.json`)]);
    const pc = pcs?.features.find((f) => f.properties.k === p.get('precinct')) ?? null;
    const ldN = Number(p.get('ld') ?? pc?.properties.ld), cdN = Number(p.get('cd') ?? pc?.properties.cd);
    return { geo: null, county, countyHit: null, ld: lds.features.find((f) => f.properties.ld === ldN) ?? null, ldHit: null, cdHit: null,
      cd: cds.features.find((f) => f.properties.cd === cdN) ?? null, pc, pcHit: null, pcFileMissing: !hasPc, cslug, state, cdata, lds, countiesFC, pcs };
  }

  // ------------------------------------------------------------ rendering: people + sources
  const initials = (n: string) => n.replace(/\b(Jr|Sr|II|III)\.?$/i, '').split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).map((w) => w[0]).filter(Boolean).slice(0, 1).concat(n.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(-1).map((w) => w[0])).join('').toUpperCase();
  const statusTag = (p: Person) => p.s === 'vacant' ? '<span class="lk-tag lk-tag--vac">Vacant</span>' : p.s === 'unknown' ? '<span class="lk-tag">Not recorded</span>' : p.s && p.s !== 'current' ? `<span class="lk-tag">${esc(p.s[0].toUpperCase() + p.s.slice(1))}</span>` : '';
  const flagTag = (p: Person) => p.f.includes('likely_not_confirmed') ? '<span class="lk-tag lk-tag--warn">Likely</span>' : p.f.includes('single_source') ? '<span class="lk-tag">Single source</span>' : '';
  const av = (p: Person, cls = '') => p.s === 'vacant' || !p.u && p.n === 'Vacant' ? `<span class="lk-av lk-av--vac ${cls}" aria-hidden="true">—</span>`
    : p.ph ? `<span class="lk-av ${cls}"><img src="${href(p.ph)}" alt="" loading="lazy" width="48" height="60"></span>` : `<span class="lk-av ${cls}" aria-hidden="true">${esc(initials(p.n))}</span>`;
  const nameOf = (p: Person) => p.u ? `<a href="${href(p.u)}">${esc(p.n)}</a>` : esc(p.n);
  const person = (p: Person) => `<div class="lk-person">${av(p)}<div><div class="lk-pn">${nameOf(p)}</div><div class="lk-pr">${esc(p.r)}${statusTag(p)}${flagTag(p)}</div></div></div>`;
  const people = (ps: Person[]) => ps.length ? `<div class="lk-grid">${ps.map(person).join('')}</div>` : '<p class="lk-body">No officers on record.</p>';
  const srcLine = (srcs: Src[], asOf: string | null, extra = '') => {
    const s = srcs.map((x) => x.u ? `<a href="${esc(x.u)}" rel="noopener" title="${esc(x.t ?? '')}">${esc(x.l)}</a>` : esc(x.t ?? x.l)).join(' · ');
    return `<p class="lk-src"><b>Sources</b>${s || 'None recorded'}${extra ? ` · ${extra}` : ''}<br><b>As of</b>${esc(fmtDate(asOf))}</p>`;
  };
  const BOUND = {
    pc: 'Boundary: <a href="https://the-idaho-map-open-data-idaho.hub.arcgis.com/datasets/0b4fbe4f3104487da8bc5087f9321705_0" rel="noopener">Idaho SOS precinct layer</a> (updated Sep 2, 2026)',
    co: 'Boundary: <a href="https://www2.census.gov/geo/tiger/TIGER2026/COUNTY/" rel="noopener">Census TIGER/Line 2026</a>',
    ld: 'Boundary: <a href="https://www2.census.gov/geo/tiger/TIGER2026/SLDU/" rel="noopener">Census TIGER/Line 2026</a> (2022 plan)',
    cd: 'Boundary: <a href="https://www2.census.gov/geo/tiger/TIGER2026/CD/" rel="noopener">Census TIGER/Line 2026</a> (120th Congress)',
  };
  const sw = (k: string) => `<i class="lk-sw ${k}" aria-hidden="true"></i>`;
  const rung = (n: number, k: string, lvl: string, title: string, badge: string, body: string, opts: { you?: boolean; tags?: string; top?: boolean } = {}) =>
    `<li class="lk-rung${opts.top ? ' lk-rung--top' : ''}" data-n="${n}"><div class="lk-bar ${k}"></div>${opts.you ? '<div class="lk-you" aria-hidden="true">You are here</div>' : ''}
      <div class="lk-head"><div><div class="lk-lvl">${sw(k)}<span><span class="sr-only">Level ${n}: </span>${lvl}</span></div><h3>${title}</h3></div>
      <div class="lk-side">${opts.tags ?? ''}<span class="lk-badge">${sw(k)}${badge}</span></div></div>${body}</li>`;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

  function render(R: Result) {
    const { cdata: C, state: S } = R;
    const cname = R.county.properties.name + ' County';
    const chair = C.o.find((p) => /^chair$/i.test(p.r) && p.s === 'current');
    const contact = `${chair ? `County chair ${nameOf(chair)}` : 'The county committee'}${C.web[0] ? ` · <a href="${esc(C.web[0].u)}" rel="noopener">${esc(C.web[0].l)}</a>` : ''} · <a href="${href(C.u)}">${esc(cname)} committee page</a>`;
    // 1 precinct
    let r1: string;
    const pcp = R.pc?.properties;
    const rec = pcp?.u ? C.precincts[pcp.u] : undefined;
    if (rec) {
      const vacant = rec.t.length > 0 && rec.t.every((t) => t.s === 'vacant');
      const t0 = rec.t[0];
      r1 = rung(1, 'pc', 'Precinct', `<a href="${href(rec.u)}">${esc(cname)}, ${esc(/^precinct\b/i.test(rec.n) ? rec.n : 'Precinct ' + rec.n)}</a>`, 'Pin on map',
        `${rec.t.length ? `<div class="lk-grid">${rec.t.map(person).join('')}</div>` : '<p class="lk-body">No committee seat on record.</p>'}
         ${vacant ? `<div class="lk-callout"><p><strong>This precinct committee seat is vacant.</strong> Vacancies are filled by appointment through the county central committee. To ask about it, contact:</p><p>${contact}</p></div>` : ''}
         ${t0?.no ? `<details class="lk-body"><summary>Record note</summary><p>${esc(t0.no)}</p></details>` : ''}
         <div class="lk-more"><a href="${href(rec.u)}">View precinct record</a><a href="${esc(LIST(R.cslug))}">All ${esc(cname)} precincts</a></div>
         ${srcLine(rec.src, rec.as_of, BOUND.pc)}`,
        { you: true, tags: vacant ? '<span class="lk-tag lk-tag--vac">Vacant seat</span>' : t0?.s === 'current' ? '<span class="lk-tag lk-tag--ok">Current</span>' : '' });
    } else if (R.pc) {
      r1 = rung(1, 'pc', 'Precinct', `${esc(cname)}, ${esc(pcp!.n)}`, 'Pin on map',
        `<div class="lk-callout"><p><strong>Precinct found on the state map, but not matched to a record.</strong> The Secretary of State's precinct map names this precinct “${esc(pcp!.n)}” (state ID ${esc(pcp!.k)}). Its name or number does not line up with any ${esc(cname)} precinct record on The Record, so we show it unmatched rather than guess.</p>
         <p>Find it in the <a href="${esc(LIST(R.cslug))}">${esc(cname)} precinct list</a>, or ask: ${contact}</p></div>
         ${srcLine([], null, BOUND.pc)}`, { you: true, tags: '<span class="lk-tag lk-tag--warn">Unmatched</span>' });
    } else if (R.pcFileMissing) {
      r1 = rung(1, 'pc', 'Precinct', 'Precinct map not available for this county yet', 'No precinct outline',
        `<div class="lk-callout"><p>There is no precinct boundary file for ${esc(cname)} yet, so the page cannot tell which precinct this address is in.</p><p><a href="${esc(LIST(R.cslug))}">Browse the ${esc(cname)} precinct list</a> · ${contact}</p></div>`,
        { you: true, tags: '<span class="lk-tag">No precinct map</span>' });
    } else {
      r1 = rung(1, 'pc', 'Precinct', 'Precinct not found at this point', R.geo ? 'Pin on map' : 'No pin',
        `<div class="lk-callout"><p>${R.geo ? `The point is inside ${esc(cname)} but not inside any precinct outline (it may sit on a line or in an unpopulated area).` : 'This shared link does not name a precinct.'}</p><p><a href="${esc(LIST(R.cslug))}">Browse the ${esc(cname)} precinct list</a> · ${officialHelp}</p></div>`,
        { you: true, tags: '<span class="lk-tag">Not found</span>' });
    }
    // 2 county
    const k = C.counts;
    const r2 = rung(2, 'co', 'County', `<a href="${href(C.u)}">${esc(cname)} Republican Central Committee</a>`, 'County line on map',
      `${people(C.o.filter((p) => p.s !== 'former'))}
       <div class="lk-more">${C.web.map((w) => `<a href="${esc(w.u)}" rel="noopener">${esc(w.l)}</a>`).join('')}<a href="${href(C.u)}">County page</a>${k.precincts ? `<a href="${esc(LIST(R.cslug))}">${plural(k.precincts, 'precinct')}</a>` : ''}<a href="${esc(LIST(R.cslug))}&status=vacant">Vacant precinct seats</a></div>
       ${srcLine(C.src, C.as_of, BOUND.co)}`,
      { tags: `<span class="lk-tag${k.named === k.seats ? ' lk-tag--ok' : ''}">${k.named} of ${k.seats} officers named</span>` });
    // 3 legislative district
    const ldN = R.ld?.properties.ld ?? null;
    const L = ldN != null ? S.lds[String(ldN)] : undefined;
    let r3: string;
    if (L) {
      const legs = L.leg.filter((p) => p.s === 'current' || p.s === 'incoming');
      const legHtml = legs.length ? `<div class="lk-legs">${legs.map((p) => `<div class="lk-leg">${av(p)}<div><div class="lk-pn">${nameOf(p)}</div><div class="lk-pr">${esc(p.r.replace(/, Seat/, ' · Seat'))}${statusTag(p)}</div></div></div>`).join('')}</div>` : '';
      const missingHtml = L.missing.length || !legs.length ? `<div class="lk-callout"><p><strong>${legs.length ? 'Some seats have no Republican legislator on record.' : 'No Republican legislators on record for this district.'}</strong></p>${L.note ? `<p>${esc(L.note)}</p>` : ''}</div>` : '';
      r3 = rung(3, 'ld', 'Legislative district', `<a href="${href(L.u)}">Legislative District ${ldN}</a>`, `LD ${ldN} outline on map`,
        `${people(L.o)}<h4 class="lk-sub">Your Republican legislators</h4>${legHtml}${missingHtml}
         <div class="lk-more"><a href="${href(L.u)}">District page</a><a href="https://legislature.idaho.gov/legislators/whosmylegislator/" rel="noopener">Idaho Legislature: who is my legislator</a></div>
         ${srcLine([...L.src, ...L.legSrc].filter((s, i, a) => a.findIndex((x) => (x.u ?? x.l) === (s.u ?? s.l)) === i).slice(0, 5), L.as_of, BOUND.ld)}`,
        { tags: legs.length ? `<span class="lk-tag lk-tag--ok">${legs.length} of 3 seats Republican</span>` : '<span class="lk-tag lk-tag--warn">No R legislators on record</span>' });
    } else {
      r3 = rung(3, 'ld', 'Legislative district', 'District not determined', 'No outline',
        `<p class="lk-body">The point did not fall inside a legislative district outline. Use the <a href="https://legislature.idaho.gov/legislators/whosmylegislator/" rel="noopener">Idaho Legislature lookup</a>.</p>`);
    }
    // 4 region
    const G = C.region ? S.regions[C.region] : undefined;
    const rCount = G?.counties.length ?? 0;
    const r4 = G ? rung(4, 'rg', 'Region', `<a href="${href(G.u)}">${esc(G.n)}</a>`, rCount === 1 ? 'Same line as county' : 'Dotted outline on map',
      `${people(G.o)}<p class="lk-body" style="margin-top:.8rem">${esc(G.n)} covers ${rCount === 1 ? esc(cname) + ' only' : plural(rCount, 'county')}.${G.o.some((p) => p.f.includes('likely_not_confirmed')) ? ' Officers marked “Likely” rest on a single unconfirmed source.' : ''}</p>
       ${srcLine(G.src, G.as_of)}`, { tags: G.o.some((p) => p.f.includes('likely_not_confirmed')) ? '<span class="lk-tag lk-tag--warn">Likely, single source</span>' : '' })
      : rung(4, 'rg', 'Region', 'Region not on record', 'No outline', '<p class="lk-body">This county has no party region on record.</p>');
    // 5 state + congress
    const cdN = R.cd?.properties.cd ?? null;
    const CD = cdN != null ? S.cds[String(cdN)] : undefined;
    const party = S.party, gov = S.gov, sen = S.senate;
    const stSrc = [...(party?.src ?? []).slice(0, 2), ...(gov?.src ?? []).slice(0, 1), ...(CD?.src ?? []).slice(0, 1), ...(sen?.src ?? []).slice(0, 1)];
    const asOf5 = [party?.as_of, gov?.as_of, CD?.as_of, sen?.as_of].filter(Boolean).sort().at(-1) ?? null;
    const r5 = rung(5, 'st', 'State', party ? `<a href="${href(party.u)}">Idaho Republican Party</a> and statewide offices` : 'Statewide', 'Whole map',
      `${party ? people(party.o.slice(0, 3)) : ''}
       ${gov ? `<h4 class="lk-sub">Statewide elected officials</h4>${people(gov.o.slice(0, 3))}` : ''}
       <h4 class="lk-sub">Congress${cdN ? ` · Congressional District ${cdN}` : ''}</h4>
       ${people([...(CD?.o ?? []).map((p) => ({ ...p, r: `${p.r}, CD ${cdN}` })), ...(sen?.o ?? [])])}
       <div class="lk-more">${party ? `<a href="${href(party.u)}">State party page</a>` : ''}${gov ? `<a href="${href(gov.u)}">State of Idaho offices</a>` : ''}${CD ? `<a href="${href(CD.u)}">CD ${cdN} page</a>` : ''}</div>
       ${srcLine(stSrc, asOf5, BOUND.cd)}`, { top: true });
    ladder.innerHTML = r1 + r2 + r3 + r4 + r5;

    // notes: near a line, snapped, or disagreements with Census / the precinct layer
    const notes: string[] = [];
    if (!R.geo) notes.push('<div class="lk-note"><p>Shared link: showing districts only. No address was shared, so there is no pin.</p></div>');
    const near: string[] = [];
    if (R.countyHit && (R.countyHit.snapped || R.countyHit.near < NEAR)) near.push('county');
    if (R.ldHit && (R.ldHit.snapped || R.ldHit.near < NEAR)) near.push('legislative district');
    if (R.cdHit && (R.cdHit.snapped || R.cdHit.near < NEAR)) near.push('congressional district');
    if (R.pcHit && (R.pcHit.snapped || R.pcHit.near < NEAR / 2)) near.push('precinct');
    if (near.length) notes.push(`<div class="lk-note lk-note--warn"><p><strong>This address is close to a ${near.length > 1 ? near.slice(0, -1).join(', ') + ' and ' + near.at(-1) : near[0]} line.</strong> Our outlines are simplified by a few metres, so confirm with your county clerk. ${officialHelp}</p></div>`);
    const c = R.geo?.census;
    const diff: string[] = [];
    if (c?.ld && ldN && c.ld !== ldN) diff.push(`legislative district ${c.ld} (we found ${ldN})`);
    if (c?.county && c.county !== R.county.properties.fips) diff.push(`a different county (FIPS ${esc(c.county)})`);
    if (c?.cd && cdN && c.cd !== cdN) diff.push(`congressional district ${c.cd} (we found ${cdN})`);
    if (diff.length) notes.push(`<div class="lk-note lk-note--warn"><p><strong>The Census Geocoder places this address in ${diff.join(' and ')}.</strong> Treat the result as uncertain and confirm with your county clerk.</p></div>`);
    if (pcp?.ld && ldN && pcp.ld !== ldN) notes.push(`<div class="lk-note lk-note--warn"><p>The state precinct layer lists this precinct in LD ${pcp.ld}, but the point falls in LD ${ldN}. Confirm with your county clerk.</p></div>`);
    if (R.geo?.via === 'osm') notes.push('<div class="lk-note"><p>Location from OpenStreetMap Nominatim (the Census geocoder found no match). It may be approximate. Data © <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap contributors</a>, ODbL.</p></div>');
    notesEl.innerHTML = notes.join('');

    // key text
    const key = (k2: string, t: string) => { const el = root.querySelector(`[data-key="${k2}"]`); if (el) el.textContent = t; };
    key('pc', R.geo ? 'Pin marks the address' : (R.pc ? 'Precinct outline' : '—'));
    key('co', `${cname} line`);
    key('ld', ldN ? `LD ${ldN} outline` : '—');
    key('rg', G ? (rCount === 1 ? `${G.n} = ${cname}` : `${G.n} outline`) : '—');
    // header
    addrEl.textContent = R.geo ? (R.geo.via === 'device' ? 'Your current location' : tc(R.geo.label)) : `${cname}${ldN ? ` · LD ${ldN}` : ''}${R.pc ? ` · ${R.pc.properties.n}` : ''} (shared districts)`;
    drawMap(R, G?.counties ?? []);
    results.hidden = false;
  }

  // ------------------------------------------------------------ map
  const NS = 'http://www.w3.org/2000/svg';
  let vb = [0, 0, W, H], fitVB = [0, 0, W, H], pinXY: [number, number] | null = null, pinLabel = '';
  const aspect = () => { const r = mapbox.getBoundingClientRect(); return r.width && r.height ? r.width / r.height : 0.78; };
  const fitTo = (b: number[], padFrac = 0.18) => {
    let [x0, y0, x1, y1] = b; let w = x1 - x0, h = y1 - y0;
    const minSpan = 0.6; if (w < minSpan) { x0 -= (minSpan - w) / 2; w = minSpan; } if (h < minSpan) { y0 -= (minSpan - h) / 2; h = minSpan; }
    x0 -= w * padFrac; y0 -= h * padFrac; w *= 1 + 2 * padFrac; h *= 1 + 2 * padFrac;
    const a = aspect();
    if (w / h > a) { const nh = w / a; y0 -= (nh - h) / 2; h = nh; } else { const nw = h * a; x0 -= (nw - w) / 2; w = nw; }
    return [x0, y0, w, h];
  };
  const applyVB = () => {
    svg.setAttribute('viewBox', vb.map((v) => v.toFixed(3)).join(' '));
    const s = vb[2] / W;   // scale labels with zoom
    svg.style.setProperty('--lk-fs', `${(vb[2] * 0.034).toFixed(4)}px`);
    svg.querySelectorAll<SVGTextElement>('text').forEach((t) => t.setAttribute('font-size', (vb[2] * 0.034).toFixed(4)));
    svg.querySelectorAll<SVGCircleElement>('[data-pin]').forEach((c) => c.setAttribute('r', String(vb[2] * (c.dataset.pin === 'o' ? 0.026 : 0.012))));
    void s;
    if (pinXY) {
      const x = (pinXY[0] - vb[0]) / vb[2], y = (pinXY[1] - vb[1]) / vb[3];
      const vis = x > 0.02 && x < 0.98 && y > 0.12 && y < 0.98;
      pinpop.hidden = !vis || !pinLabel;
      pinpop.style.left = `${Math.min(80, Math.max(20, x * 100))}%`; pinpop.style.top = `${y * 100}%`;
    } else pinpop.hidden = true;
  };
  const el = (tag: string, attrs: Record<string, string | number>, parent: Element = svg) => {
    const e = document.createElementNS(NS, tag);
    for (const [k2, v] of Object.entries(attrs)) e.setAttribute(k2, String(v));
    parent.appendChild(e); return e;
  };
  function drawMap(R: Result, regionCounties: string[]) {
    svg.replaceChildren();
    const ldN = R.ld?.properties.ld;
    const cname = R.county.properties.name;
    el('title', { id: 'lk-map-t' }).textContent = `Map: ${cname} County${ldN ? `, Legislative District ${ldN}` : ''}${R.pc ? `, precinct ${R.pc.properties.n}` : ''}${R.geo ? ', with a pin at the address' : ''}.`;
    svg.setAttribute('aria-labelledby', 'lk-map-t');
    el('image', { href: cfg.terrain, x: 0, y: 0, width: W, height: H, preserveAspectRatio: 'none' });
    el('rect', { x: -W, y: -H, width: W * 3, height: H * 3, fill: '#1F211C', 'fill-opacity': 0.25 });
    const ns = { 'vector-effect': 'non-scaling-stroke', fill: 'none', 'stroke-linejoin': 'round' };
    // neighbouring LDs (dashed)
    el('path', { ...ns, d: R.lds.features.filter((f) => f !== R.ld).map(pathD).join(''), stroke: '#F7F4EE', 'stroke-opacity': 0.55, 'stroke-width': 1, 'stroke-dasharray': '4 3' });
    // region (dotted sage): outlines of the region's counties
    const regionFs = R.countiesFC.features.filter((f) => regionCounties.includes(`county-${slugify(f.properties.name)}`));
    if (regionFs.length > 1) el('path', { ...ns, d: regionFs.map(pathD).join(''), stroke: '#9DB096', 'stroke-width': 2.4, 'stroke-dasharray': '1 4', 'stroke-linecap': 'round' });
    // LD fill
    if (R.ld) el('path', { ...ns, d: pathD(R.ld), fill: '#C98A4B', 'fill-opacity': 0.32, stroke: '#E9B676', 'stroke-width': 2.2, 'fill-rule': 'evenodd' });
    // county line
    el('path', { ...ns, d: pathD(R.county), stroke: '#8FB4CA', 'stroke-width': 2.6 });
    // precinct
    if (R.pc) el('path', { ...ns, d: pathD(R.pc), fill: '#F7F4EE', 'fill-opacity': 0.22, stroke: '#F7F4EE', 'stroke-width': 1.8, 'fill-rule': 'evenodd' });
    // LD labels for districts near the view
    const fit = fitTo(projBB(R.ld ? bb(R.ld) : bb(R.county)));
    const lbls = el('g', { 'font-family': 'Geist, sans-serif', 'font-weight': 600, 'text-anchor': 'middle', 'aria-hidden': 'true' });
    for (const f of R.lds.features) {
      const [x, y] = proj(centroid(f));
      if (x < fit[0] - fit[2] || x > fit[0] + 2 * fit[2] || y < fit[1] - fit[3] || y > fit[1] + 2 * fit[3]) continue;
      const t = el('text', { x, y, fill: f === R.ld ? '#F7F4EE' : 'rgba(247,244,238,.78)', stroke: 'rgba(31,33,28,.55)', 'stroke-width': 3, 'paint-order': 'stroke', 'vector-effect': 'non-scaling-stroke' }, lbls);
      t.textContent = `LD ${f.properties.ld}`;
    }
    // pin
    pinXY = null; pinLabel = '';
    if (R.geo) {
      pinXY = proj(R.geo.pt);
      el('circle', { cx: pinXY[0], cy: pinXY[1], r: 1, 'data-pin': 'o', fill: '#F7F4EE', stroke: '#1F211C', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' });
      el('circle', { cx: pinXY[0], cy: pinXY[1], r: 1, 'data-pin': 'i', fill: '#1F211C' });
      pinLabel = R.geo.via === 'device' ? 'Your location' : tc(R.geo.label.split(',')[0]);
      pinpop.innerHTML = `<b>${esc(pinLabel)}</b>${R.pc ? esc(R.pc.properties.n) + ' · ' : ''}${ldN ? `LD ${ldN}` : ''}`;
    }
    requestAnimationFrame(() => { fitVB = fitTo(projBB(R.ld ? bb(R.ld) : bb(R.county))); vb = [...fitVB]; applyVB(); });
  }
  const zoom = (f: number, cx = vb[0] + vb[2] / 2, cy = vb[1] + vb[3] / 2) => {
    const nw = Math.min(W * 1.6, Math.max(0.25, vb[2] * f)), nh = nw / (vb[2] / vb[3]);
    vb = [cx - (cx - vb[0]) * (nw / vb[2]), cy - (cy - vb[1]) * (nh / vb[3]), nw, nh]; applyVB();
  };
  root.querySelectorAll<HTMLButtonElement>('[data-lk-zoom]').forEach((b) => b.addEventListener('click', () => {
    const z = b.dataset.lkZoom;
    if (z === 'in') zoom(0.6); else if (z === 'out') zoom(1 / 0.6);
    else if (z === 'fit') { vb = [...fitVB]; applyVB(); } else { vb = fitTo([0, 0, W, H], 0.02); applyVB(); }
  }));
  // drag to pan, wheel to zoom
  let drag: { x: number; y: number; vb: number[] } | null = null;
  svg.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, vb: [...vb] }; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return; const r = svg.getBoundingClientRect();
    vb = [drag.vb[0] - ((e.clientX - drag.x) / r.width) * drag.vb[2], drag.vb[1] - ((e.clientY - drag.y) / r.height) * drag.vb[3], drag.vb[2], drag.vb[3]]; applyVB();
  });
  svg.addEventListener('pointerup', () => { drag = null; });
  svg.addEventListener('wheel', (e) => {
    e.preventDefault(); const r = svg.getBoundingClientRect();
    zoom(e.deltaY > 0 ? 1.25 : 0.8, vb[0] + ((e.clientX - r.left) / r.width) * vb[2], vb[1] + ((e.clientY - r.top) / r.height) * vb[3]);
  }, { passive: false });
  let rz = 0;
  addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { if (!results.hidden) { const a = aspect(); const cx = vb[0] + vb[2] / 2, cy = vb[1] + vb[3] / 2; const h = vb[2] / a; vb = [vb[0], cy - h / 2, vb[2], h]; void cx; applyVB(); } }); });

  // ------------------------------------------------------------ URL: districts only by default
  let lastQuery = '';
  let last: Result | null = null;
  const districtParams = (R: Result) => {
    const p = new URLSearchParams({ county: R.cslug });
    if (R.ld) p.set('ld', String(R.ld.properties.ld));
    if (R.cd) p.set('cd', String(R.cd.properties.cd));
    if (R.pc) p.set('precinct', R.pc.properties.k);
    return p;
  };
  const pageUrl = (p: URLSearchParams) => `${location.origin}${location.pathname}?${p.toString()}`;
  root.querySelectorAll<HTMLButtonElement>('[data-lk-share]').forEach((b) => b.addEventListener('click', async () => {
    if (!last) return;
    const p = districtParams(last);
    if (b.dataset.lkShare === 'address') {
      if (!lastQuery) return;
      if (!confirm('This link will contain your street address. Anyone you send it to, and any site that records links, will see it. Copy it anyway?')) return;
    }
    // the address rides in the #fragment, which browsers never send to a web server
    const u = pageUrl(p) + (b.dataset.lkShare === 'address' ? `#q=${encodeURIComponent(lastQuery)}` : '');
    try { await navigator.clipboard.writeText(u); setStatus(b.dataset.lkShare === 'address' ? 'Link with your address copied.' : 'Link copied. It contains districts only, not your address.'); }
    catch { prompt('Copy this link:', u); }
  }));

  // ------------------------------------------------------------ flows
  async function run(getGeo: () => Promise<Geo>, query: string) {
    clearError(); busy(true); setStatus('Finding the address…');
    try {
      const geo = await getGeo();
      setStatus('Matching districts…');
      const R = await resolvePoint(geo);
      last = R; lastQuery = query;
      shareAddrBtn.hidden = !query;
      history.replaceState(null, '', `?${districtParams(R).toString()}`);
      render(R);
      const pn = R.pc ? ((R.pc.properties.u && R.cdata.precincts[R.pc.properties.u]?.n) || R.pc.properties.n) : '';
      setStatus(`Found: ${R.county.properties.name} County${R.ld ? `, Legislative District ${R.ld.properties.ld}` : ''}${pn ? `, ${/^precinct\b/i.test(pn) ? pn : 'precinct ' + pn}` : ''}.`);
      results.focus({ preventScroll: true });
      if (matchMedia('(max-width: 899px)').matches) results.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    } catch (e) {
      if (e instanceof OutsideIdaho) showError(`<p><strong>That location is outside Idaho${e.where ? ` (${esc(e.where)})` : ''}.</strong> This lookup covers Idaho addresses only.</p><p>Check the spelling and the state, or <a href="${href('counties/')}">browse Idaho counties</a>.</p>`);
      else if (e instanceof NotFound) showError(`<p><strong>We couldn't find that address.</strong> Try the house number, street, city and “ID”, for example “700 W Jefferson St, Boise, ID”. P.O. boxes and rural routes often can't be mapped.</p><p>You can also pick your county and precinct from the <a href="${href('')}#find-h">home page picker</a> or the <a href="${esc(LIST())}">precinct list</a>.</p>`);
      else if (e instanceof GeolocationPositionError) showError(`<p><strong>${e.code === e.PERMISSION_DENIED ? 'Location permission was declined.' : 'Your device could not provide a location.'}</strong> Type an address instead.</p>`);
      else showError(`<p><strong>Something went wrong while looking this up.</strong> The geocoder or a boundary file did not load. Check your connection and try again.</p><p class="small">${esc((e as Error)?.message ?? '')}</p>`);
    } finally { busy(false); }
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.trim().replace(/\s+/g, ' ');
    if (q.length < 5) { showError('<p>Type a street address with the city, for example “33 E Broadway Ave, Meridian, ID”.</p>'); input.focus(); return; }
    run(() => geocode(q), q);
  });
  root.querySelectorAll<HTMLButtonElement>('[data-lk-example]').forEach((b) => b.addEventListener('click', () => { input.value = b.dataset.lkExample!; form.requestSubmit(); }));
  if ('geolocation' in navigator) {
    locBtn.hidden = false;
    locBtn.addEventListener('click', () => run(() => new Promise<Geo>((res, rej) => {
      setStatus('Asking your device for its location…');
      navigator.geolocation.getCurrentPosition((p) => res({ pt: [p.coords.longitude, p.coords.latitude], label: 'Your location', via: 'device' }), rej, { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
    }), ''));
  }
  // deep links: #q= (address, only when the user shared it on purpose or typed it on the home page; read once, then
  // dropped from the address bar and history) or district params (?county=&ld=&cd=&precinct=)
  const params = new URLSearchParams(location.search);
  const q0 = new URLSearchParams(location.hash.slice(1)).get('q') ?? params.get('q');
  if (q0) history.replaceState(null, '', location.pathname + (params.get('county') ? `?${params.toString().replace(/(^|&)q=[^&]*/g, '')}` : ''));
  if (q0) { input.value = q0; run(() => geocode(q0), q0); }
  else if (params.get('county')) {
    setStatus('Loading shared districts…');
    resolveIds(params).then((R) => { if (R) { last = R; shareAddrBtn.hidden = true; render(R); setStatus('Showing shared districts.'); } else setStatus(''); })
      .catch(() => showError('<p>The shared link could not be loaded. Try typing an address.</p>'));
  }
}
