// Address lookup join data, lazy-loaded by src/scripts/lookup.ts after a point-in-polygon match.
//   lookup/data/state.json          legislative districts, regions, congressional districts, statewide layer
//   lookup/data/county-<slug>.json  one county committee plus its precinct records (keyed by unit slug)
// Only what the records hold: names, status, flags, sources and as-of dates. Nothing is inferred here.
import { units, unit, exists, pathFor, person as personRec, photoPath, sourceById } from '../../../lib/data';
import type { Term, UnitPage } from '../../../lib/types';

const srcCache = new Map<string, NonNullable<ReturnType<typeof sourceById>>>();
const prime = (u: UnitPage) => { for (const [k, v] of Object.entries(u.sources ?? {})) srcCache.set(k, v); };
type Src = { l: string; t: string | null; u: string | null; d: string | null };
const src = (ids: string[] | undefined, max = 4): Src[] => {
  const out: Src[] = []; const seen = new Set<string>();
  for (const id of ids ?? []) {
    const s = srcCache.get(id) ?? sourceById(id); if (!s) continue; srcCache.set(id, s);
    const key = s.url ?? s.title ?? s.publisher; if (seen.has(key)) continue; seen.add(key);
    out.push({ l: s.publisher, t: s.title, u: s.url, d: s.retrieved ?? null });
    if (out.length >= max) break;
  }
  return out;
};
const termSrc = (ts: Term[]) => [...new Set(ts.flatMap((t) => t.source_ids ?? []))];
const P = (t: Term, opts: { note?: boolean } = {}) => {
  const pr = t.person_id ? personRec(t.person_id) : undefined;
  return {
    r: t.role_title + (t.seat && !/^Precinct|^LD /.test(t.seat) ? `, ${t.seat}` : ''),
    n: t.person_name ?? (t.status === 'vacant' ? 'Vacant' : 'Not recorded'),
    u: t.person_id && exists(t.person_id) ? pathFor(t.person_id) : null,
    s: t.status, f: (t.flags ?? []).filter((f) => f === 'likely_not_confirmed' || f === 'single_source'),
    ph: pr ? photoPath(pr) : null, a: t.as_of ?? null, st: t.start_date ?? null,
    ...(opts.note && t.note ? { no: t.note } : {}),
  };
};
const live = (ts: Term[] | undefined) => (ts ?? []).filter((t) => t.status !== 'former');
const web = (u: UnitPage) => u.links.filter((l) => l.kind === 'website').slice(0, 1).map((l) => ({ l: l.label ?? l.url, u: l.url }));
const asOf = (u: UnitPage, ts: Term[] = []) => [u.as_of, ...ts.map((t) => t.as_of)].filter(Boolean).sort().at(-1) ?? null;
const body = (u: UnitPage | undefined, max = 8) => u ? (prime(u), { n: u.name, u: pathFor(u.id), o: live(u.terms).slice(0, max).map((t) => P(t)), src: src(termSrc(live(u.terms)).concat(Object.keys(u.sources ?? {}))), as_of: asOf(u, live(u.terms)) }) : null;

export function getStaticPaths() {
  return [{ params: { part: 'state' } }, ...units('county').map((c) => ({ params: { part: c.slug } }))];
}

export function GET({ params }: { params: { part: string } }) {
  let data: unknown;
  if (params.part === 'state') {
    const lds: Record<number, unknown> = {};
    for (const d of units('legislative_district')) {
      if (d.number == null) continue;
      prime(d); const leg = live(d.elected_terms);
      lds[d.number] = { ...body(d), leg: leg.map((t) => P(t)), legSrc: src(termSrc(leg).concat(d.elected_note_source_ids ?? [])),
        missing: d.elected_missing_seats ?? [], note: d.elected_note ?? null, geoid: d.geo?.geoid ?? null };
    }
    const regions: Record<string, unknown> = {};
    for (const r of units('region')) regions[r.slug] = { ...body(r), counties: (r.counties ?? []).map((c) => c.id.replace(/^unit\//, '')) };
    const cds: Record<number, unknown> = {};
    for (const n of [1, 2]) { const u = unit(`unit/us-house-id-${n}`); if (u) cds[n] = body(u); }
    const gov = unit('unit/state-of-idaho');
    const order = ['Governor', 'Lieutenant Governor', 'Attorney General', 'Secretary of State', 'State Controller', 'State Treasurer'];
    data = {
      lds, regions, cds,
      senate: body(unit('unit/us-senate-idaho')),
      party: body(unit('unit/idaho-republican-party'), 6),
      gov: gov ? { ...body(gov, 12), o: live(gov.terms).filter((t) => order.includes(t.role_title)).sort((a, b) => order.indexOf(a.role_title) - order.indexOf(b.role_title)).map((t) => P(t)) } : null,
    };
  } else {
    const c = unit(`unit/${params.part}`)!;
    const precincts: Record<string, unknown> = {};
    for (const p of units('precinct')) {
      if (p.parent?.id !== c.id) continue;
      prime(p);
      const ts = p.terms.filter((t) => t.status !== 'former');
      precincts[p.slug] = { n: p.name.replace(/^.*?,\s*/, ''), u: pathFor(p.id, 'precinct'), t: ts.map((t) => P(t, { note: true })), src: src(termSrc(ts).concat(Object.keys(p.sources ?? {})), 3), as_of: asOf(p, ts) };
    }
    data = { id: c.slug, ...body(c, 12), fips: c.geo?.geoid ?? null, region: c.region ? c.region.id.replace(/^unit\//, '') : null,
      counts: c.counts, web: web(c), precincts };
  }
  return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
}
