// Prebuilt client search index. URLs are base-relative (no leading slash); the client prefixes BASE_URL.
import { db, pathFor } from '../lib/data';
const KIND: Record<string, string> = { person: 'Person', dispute: 'Dispute' };
const UT: Record<string, string> = { county: 'County', region: 'Region', legislative_district: 'District', state_party: 'Party', auxiliary: 'Auxiliary', auxiliary_chapter: 'Chapter', elected_body: 'Office', executive_committee: 'Committee', precinct: 'Precinct', government: 'Office' };
export function GET() {
  const d = db();
  const docs = d.index
    .filter((e) => d.people.has(e.id) || d.units.has(e.id) || d.disputes.has(e.id))
    .map((e) => ({
      t: e.title,
      s: e.subtitle ?? '',
      k: e.type === 'unit' ? UT[e.unit_type ?? ''] ?? 'Unit' : KIND[e.type],
      u: pathFor(e.id, e.unit_type ?? undefined),
      a: [...e.aliases, e.region ? `Region ${e.region}` : '', e.type === 'unit' && e.unit_type === 'legislative_district' ? e.title.replace('Legislative District ', 'LD ') : ''].filter(Boolean).join(' '),
    }));
  return new Response(JSON.stringify({ v: d.manifest.contract_version, as_of: d.manifest.as_of, docs }), { headers: { 'Content-Type': 'application/json' } });
}
