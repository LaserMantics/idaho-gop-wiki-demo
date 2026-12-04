// Locator-map selection. Uses ONLY units the contract links to the page: never guesses geography.
import geo from '../generated/geo.json';
import { unit, termFacets } from './data';
import type { PersonPage, UnitPage } from './types';

export interface MapSel {
  counties: { id: string; name: string }[];
  district: { id: string; name: string } | null;
  region: { id: string; name: string; countyIds: string[] } | null;
  mode: 'person' | 'county' | 'district' | 'region';
}
const G = geo as { w: number; h: number; counties: Record<string, string>; districts: Record<string, string>; attribution: string };
export const geoData = G;
const hasCounty = (id: string) => Boolean(G.counties[id]);
const hasLd = (id: string) => Boolean(G.districts[id]);

function regionSel(id: string | undefined | null) {
  const r = id ? unit(id) : undefined;
  if (!r || r.unit_type !== 'region') return null;
  const countyIds = (r.counties ?? []).map((c) => c.id).filter(hasCounty);
  return countyIds.length ? { id: r.id, name: r.name, countyIds } : null;
}

/** Person: counties from county/precinct terms, district from term.district_id or an LD term; region only if the person holds a region term. */
export function mapForPerson(p: PersonPage): MapSel | null {
  const counties = new Map<string, string>();
  let district: MapSel['district'] = null;
  let region: MapSel['region'] = null;
  for (const t of p.terms) {
    const u = unit(t.unit_id);
    if (t.unit_type === 'county' && hasCounty(t.unit_id)) counties.set(t.unit_id, t.unit_name);
    if (t.unit_type === 'precinct' && u?.parent && hasCounty(u.parent.id)) counties.set(u.parent.id, u.parent.name);
    const ld = t.district_id ?? (t.unit_type === 'legislative_district' ? t.unit_id : null);
    if (ld && hasLd(ld) && !district) district = { id: ld, name: unit(ld)?.name ?? termFacets(t).district };
    if (t.unit_type === 'region' && !region) region = regionSel(t.unit_id);
  }
  if (!counties.size && !district) return null;     // no county or district on record: no map
  return { counties: [...counties].map(([id, name]) => ({ id, name })), district, region, mode: 'person' };
}

export function mapForUnit(u: UnitPage): MapSel | null {
  if (u.unit_type === 'county' && hasCounty(u.id)) return { counties: [{ id: u.id, name: u.name }], district: null, region: null, mode: 'county' };
  if (u.unit_type === 'legislative_district' && hasLd(u.id)) return { counties: [], district: { id: u.id, name: u.name }, region: null, mode: 'district' };
  if (u.unit_type === 'precinct' && u.parent && hasCounty(u.parent.id)) return { counties: [{ id: u.parent.id, name: u.parent.name }], district: null, region: null, mode: 'county' };
  if (u.unit_type === 'region') { const r = regionSel(u.id); return r ? { counties: [], district: null, region: r, mode: 'region' } : null; }
  return null;
}

export function mapCaption(s: MapSel): string {
  const parts: string[] = [];
  if (s.counties.length) parts.push(`${s.counties.map((c) => c.name).join(', ')} (green fill)`);
  if (s.district) parts.push(`${s.district.name} (brown outline)`);
  if (s.region) parts.push(`${s.region.name}${s.mode === 'region' ? ` (${s.region.countyIds.length} counties, green fill)` : ' (dashed outline)'}`);
  const both = s.counties.length > 0 && Boolean(s.district);
  return `Locator map of Idaho highlighting ${parts.join(' and ')}.${both ? ' Each is drawn from its own boundary; the record does not say how they overlap.' : ''}`;
}
