// "Find my officials" data, lazy-loaded by the home picker. Only links that exist in the data:
// county officers, region chair, precincts and their committee seats, and county->LD overlaps (contract 0.3 ld_overlaps).
// There is no precinct->LD link in the contract, so the client says so instead of guessing.
import { units, unit, exists, pathFor } from '../lib/data';
import type { Term } from '../lib/types';
const person = (t: Term) => ({ r: t.role_title + (t.seat && !/^Precinct/.test(t.seat) ? ` (${t.seat})` : ''), n: t.person_name ?? (t.status === 'vacant' ? 'Vacant' : 'Not recorded'),
  u: t.person_id && exists(t.person_id) ? pathFor(t.person_id) : null, s: t.status });
export function GET() {
  const precinctsBy = new Map<string, ReturnType<typeof units>>();
  for (const p of units('precinct')) if (p.parent) (precinctsBy.get(p.parent.id) ?? precinctsBy.set(p.parent.id, []).get(p.parent.id)!).push(p);
  const counties = units('county').map((c) => {
    const reg = c.region ? unit(c.region.id) : undefined;
    const rchair = reg?.terms.find((t) => /^region chair/i.test(t.role_title));
    return {
      id: c.slug, n: c.name, u: pathFor(c.id, 'county'),
      o: c.terms.filter((t) => t.status !== 'former').map(person),
      rg: reg ? { n: reg.name, u: pathFor(reg.id, 'region'), chair: rchair ? person(rchair) : null } : null,
      p: (precinctsBy.get(c.id) ?? []).map((p) => ({ n: p.name.replace(/^.*?,\s*/, ''), u: pathFor(p.id, 'precinct'), t: p.terms.map(person) }))
        .sort((a, b) => a.n.localeCompare(b.n, 'en', { numeric: true })),
      ld: (c.ld_overlaps ?? []).map((o) => ({ n: o.ld!.name, u: exists(o.ld!.id) ? pathFor(o.ld!.id, 'legislative_district') : null,
        a: o.area_pct_of_county, pp: o.pop_pct_of_county, note: unit(o.ld!.id)?.elected_note ?? null,
        l: (o.legislators ?? []).map((l) => ({ r: l.role_title, n: l.person_name ?? 'Not recorded', u: l.person_id && exists(l.person_id) ? pathFor(l.person_id) : null, s: l.status })) })),
    };
  }).sort((a, b) => a.n.localeCompare(b.n));
  return new Response(JSON.stringify({ counties }), { headers: { 'Content-Type': 'application/json' } });
}
