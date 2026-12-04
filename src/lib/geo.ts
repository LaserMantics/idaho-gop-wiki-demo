// Locator-map selection. Uses ONLY units the contract links to the page: never guesses geography.
import geo from '../generated/geo.json';
import geoHi from '../generated/geo-hi.json';
const HI = geoHi as { counties: Record<string, string>; districts: Record<string, string> };
import { unit, termFacets } from './data';
import type { PersonPage, UnitPage } from './types';

export interface MapSel {
  counties: { id: string; name: string }[];
  district: { id: string; name: string } | null;
  region: { id: string; name: string; countyIds: string[] } | null;
  mode: 'person' | 'county' | 'district' | 'region';
}
export interface Crop { file: string; x: number; y: number; w: number; h: number }
const G = geo as unknown as { w: number; h: number; counties: Record<string, string>; districts: Record<string, string>; crops: Record<string, Crop>; attribution: string };
export const geoData = G;
/** Boundaries are keyed by Census GEOID (contract 0.3 unit.geo.geoid), never by slug. */
const geoidOf = (id: string) => unit(id)?.geo?.geoid ?? null;
export function countyPath(id: string): string | null {
  const g = geoidOf(id); const u = unit(id);
  return g && u?.unit_type === 'county' ? G.counties[g] ?? null : null;
}
export function districtPath(id: string): string | null {
  const g = geoidOf(id); const u = unit(id);
  return g && u?.unit_type === 'legislative_district' ? G.districts[g] ?? null : null;
}
const hasCounty = (id: string) => Boolean(countyPath(id));
const hasLd = (id: string) => Boolean(districtPath(id));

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

/** Tight viewBox around one or more projected paths, with a little padding. */
function pathBox(ds: string[]) {
  const pts = ds.flatMap((d) => [...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])]));
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const pad = Math.max(w, h, 1) * 0.08;
  const r = (n: number) => Math.round(n * 10) / 10;
  return { viewBox: `${r(x0 - pad)} ${r(y0 - pad)} ${r(w + 2 * pad)} ${r(h + 2 * pad)}`, stroke: r(Math.max(w, h, 1) * 0.012) };
}

export interface Silhouette {
  paths: string[]; viewBox: string; alt: string; kind: 'county' | 'district' | 'region';
  /** real neighbouring boundaries crossing the unit (LDs in a county, counties in an LD/region), drawn faintly inside */
  inner: string[];
  /** terrain raster placed in viewBox (projected) coordinates so the relief is true to place */
  terrain: Crop;
}

/** County, district or region shape filled with the graded terrain. Null when the unit has no geometry (monogram fallback). */
export function silhouetteForUnit(u: UnitPage): Silhouette | null {
  const hiC = (id: string) => { const g = geoidOf(id); return g && unit(id)?.unit_type === 'county' ? HI.counties[g] ?? countyPath(id) : null; };
  const hiD = (id: string) => { const g = geoidOf(id); return g && unit(id)?.unit_type === 'legislative_district' ? HI.districts[g] ?? districtPath(id) : null; };
  let paths: string[] = [], inner: string[] = [];
  let kind: Silhouette['kind'] = 'county';
  if (u.unit_type === 'county' && hasCounty(u.id)) {
    paths = [hiC(u.id)!];
    inner = (u.ld_overlaps ?? []).map((o) => (o.ld ? hiD(o.ld.id) : null)).filter((d): d is string => Boolean(d));
  } else if (u.unit_type === 'legislative_district' && hasLd(u.id)) {
    paths = [hiD(u.id)!]; kind = 'district';
    inner = (u.county_overlaps ?? []).map((o) => (o.county ? hiC(o.county.id) : null)).filter((d): d is string => Boolean(d));
  } else if (u.unit_type === 'region') {
    const r = regionSel(u.id);
    if (r) { paths = r.countyIds.map((id) => hiC(id)!).filter(Boolean); kind = 'region'; inner = paths; }
  }
  const box = pathBox(paths);
  if (!box) return null;
  const cropKey = u.unit_type === 'region' ? `region-${u.slug}` : u.geo?.geoid ? `${u.unit_type === 'county' ? 'county' : 'ld'}-${u.geo.geoid}` : '';
  const terrain = G.crops?.[cropKey] || { file: 'maps/idaho-terrain.webp', x: 0, y: 0, w: G.w, h: G.h };
  return { paths, inner, viewBox: box.viewBox, alt: `Outline of ${u.name}, shaded with terrain relief`, kind, terrain };
}
