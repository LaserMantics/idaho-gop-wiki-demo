/**
 * THE ONLY FILE THAT KNOWS WHERE DATA LIVES AND WHAT SHAPE IT HAS.
 *
 * Reads the back-end data contract (see ../contract/CONTRACT.md) at build time:
 * manifest.json, index.json, person/*.json, unit/*.json, dispute/*.json.
 *
 * Data folder:
 *   WIKI_DATA_DIR=/abs/or/relative/path   explicit folder
 *   WIKI_DATA=sample                      ../contract/sample (25 files, quick dev)
 *   default                               ../backend/data/site (full build)
 *
 * manifest.contract_version is checked first; an unsupported MAJOR version fails the build.
 */
import fs from 'node:fs';
import path from 'node:path';
import type {
  PersonPage, UnitPage, DisputePage, IndexEntry, Manifest, Term, Ref, UnitType, Source, Redirect,
} from './types';

export const SUPPORTED_MAJOR = 0;          // contract 0.x.y
export const SUPPORTED_MINOR_MAX = 2;      // newest minor this front end was written against (newer minors: optional fields only)
const ROOT = process.cwd();
function resolveDataDir(): string {
  const env = process.env.WIKI_DATA_DIR;
  const preset = process.env.WIKI_DATA === 'sample' ? '../contract/sample' : '../backend/data/site';
  const dir = path.resolve(ROOT, env || preset);
  if (!fs.existsSync(path.join(dir, 'manifest.json'))) {
    throw new Error(`[wiki data] No manifest.json in ${dir}. Set WIKI_DATA_DIR, or WIKI_DATA=sample, or run the back-end import.`);
  }
  return dir;
}
export const DATA_DIR = resolveDataDir();
const readJSON = <T>(rel: string): T => JSON.parse(fs.readFileSync(path.join(DATA_DIR, rel), 'utf8')) as T;
const listDir = (rel: string) => {
  const p = path.join(DATA_DIR, rel);
  return fs.existsSync(p) ? fs.readdirSync(p).filter((f) => f.endsWith('.json')).sort() : [];
};
function checkVersion(v: string | undefined, where: string) {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(v ?? '');
  if (!m) throw new Error(`[wiki data] ${where}: missing or malformed contract_version "${v}".`);
  if (Number(m[1]) !== SUPPORTED_MAJOR) {
    throw new Error(`[wiki data] ${where}: contract_version ${v} has major ${m[1]}; this front end supports ${SUPPORTED_MAJOR}.x only. Update src/lib/data.ts before building.`);
  }
  if (Number(m[2]) > SUPPORTED_MINOR_MAX) console.warn(`[wiki data] contract ${v} is newer than ${SUPPORTED_MAJOR}.${SUPPORTED_MINOR_MAX}; unknown fields/enums render generically.`);
}

let _cache: null | {
  manifest: Manifest; index: IndexEntry[];
  people: Map<string, PersonPage>; units: Map<string, UnitPage>; disputes: Map<string, DisputePage>;
} = null;

export function db() {
  if (_cache) return _cache;
  const manifest = readJSON<Manifest>('manifest.json');
  checkVersion(manifest.contract_version, 'manifest.json');
  const index = fs.existsSync(path.join(DATA_DIR, 'index.json')) ? readJSON<{ entries: IndexEntry[] }>('index.json').entries : [];
  const people = new Map<string, PersonPage>();
  for (const f of listDir('person')) { const p = readJSON<PersonPage>(`person/${f}`); people.set(p.id, p); }
  const units = new Map<string, UnitPage>();
  for (const f of listDir('unit')) {
    const u = readJSON<UnitPage>(`unit/${f}`);
    // Data guard: skip units with a blank name (e.g. a placeholder row imported as a unit). Reported to the back end.
    if (!u.name?.trim()) { console.warn(`[wiki data] skipping unit with empty name: ${u.id}`); continue; }
    units.set(u.id, u);
  }
  const disputes = new Map<string, DisputePage>();
  for (const f of listDir('dispute')) { const d = readJSON<DisputePage>(`dispute/${f}`); disputes.set(d.id, d); }
  _cache = { manifest, index, people, units, disputes };
  return _cache;
}

/** True when building from the 25-file contract sample (pages link to entries that are not in it). */
export const isSample = () => process.env.WIKI_DATA === 'sample' || DATA_DIR.includes(`${path.sep}contract${path.sep}sample`);

/** Photos: person.photo.file is a file name in /workspace/idaho-gop-org/photos, resized into public/photos/ by scripts/prepare-photos.mjs. */
const PHOTO_OUT = path.resolve(ROOT, 'public/photos');
export function photoPath(p: PersonPage): string | null {
  const f = p.photo?.file;
  if (!f) return null;
  const out = f.replace(/\.[a-z0-9]+$/i, '.jpg');
  return fs.existsSync(path.join(PHOTO_OUT, out)) ? `photos/${out}` : null;
}

/** Counts computed from the files actually loaded (works for the sample too). */
export function counts() {
  const d = db();
  const by = (t: string) => [...d.units.values()].filter((u) => u.unit_type === t).length;
  return { persons: d.people.size, counties: by('county'), regions: by('region'), districts: by('legislative_district'),
    precincts: by('precinct'), disputes: d.disputes.size };
}

// ---------------------------------------------------------------- routing
export const slugOf = (id: string) => id.split('/').slice(1).join('/');
export function unitSection(t: UnitType | string | undefined): string {
  switch (t) {
    case 'county': return 'counties';
    case 'region': return 'regions';
    case 'legislative_district': return 'districts';
    case 'elected_body': case 'government': return 'offices';
    case 'precinct': return 'precincts';
    default: return 'organizations';
  }
}
/** Base-relative path (no leading slash) for any entity id. Wrap with url() before output. */
export function pathFor(id: string, type?: string): string {
  const [kind] = id.split('/');
  if (kind === 'person') return `people/${slugOf(id)}/`;
  if (kind === 'dispute') return `disputes/${slugOf(id)}/`;
  if (kind === 'unit') {
    const t = (type && type !== 'unit' ? type : undefined) ?? db().units.get(id)?.unit_type;
    return `${unitSection(t)}/${slugOf(id)}/`;
  }
  return '';
}
export const exists = (id: string | null | undefined) => {
  if (!id) return false;
  const d = db();
  return d.people.has(id) || d.units.has(id) || d.disputes.has(id);
};

// ---------------------------------------------------------------- queries
export const people = () => [...db().people.values()].sort((a, b) => a.name.localeCompare(b.name));
export const units = (type?: UnitType | UnitType[]) => {
  const ts = type ? (Array.isArray(type) ? type : [type]) : null;
  return [...db().units.values()]
    .filter((u) => !ts || ts.includes(u.unit_type))
    .sort((a, b) => (a.number ?? 0) - (b.number ?? 0) || a.name.localeCompare(b.name));
};
export const disputes = () => [...db().disputes.values()].sort((a, b) => (b.date_start ?? '').localeCompare(a.date_start ?? ''));
export const unit = (id: string) => db().units.get(id);
export const person = (id: string) => db().people.get(id);

/** Every term on every unit page (unit pages are the canonical roster). */
export function allTerms(): Term[] {
  const seen = new Map<string, Term>();
  for (const u of db().units.values()) for (const t of [...u.terms, ...(u.precinct_terms ?? []), ...(u.elected_terms ?? [])]) if (!seen.has(t.id)) seen.set(t.id, t);
  return [...seen.values()];
}
/** Merged sources across all pages (for site-wide lists). */
export function sourceById(id: string): Source | undefined {
  const d = db();
  for (const coll of [d.people, d.units, d.disputes] as Map<string, { sources: Record<string, Source> }>[]) {
    for (const p of coll.values()) if (p.sources[id]) return p.sources[id];
  }
  return undefined;
}

export const regionOfUnit = (u: UnitPage | undefined): Ref | null => {
  if (!u) return null;
  if (u.unit_type === 'region') return { id: u.id, name: u.name, type: 'region' };
  if (u.region) return u.region;
  return null;
};

/** Facets for a term row (for filterable tables). Never invents: unknown facets stay ''. */
export function termFacets(t: Term) {
  const u = unit(t.unit_id);
  const countyU = t.unit_type === 'county' ? u : t.unit_type === 'precinct' && u?.parent ? unit(u.parent.id) : undefined;
  const region = regionOfUnit(countyU ?? u);
  const county = countyU?.name ?? (t.unit_type === 'precinct' ? (u?.parent?.name ?? '') : '');
  const ldId = t.district_id ?? (t.unit_type === 'legislative_district' ? t.unit_id : null);
  const district = ldId ? (unit(ldId)?.name ?? ldId.replace('unit/ld-', 'LD ')) : '';
  const elected = t.unit_type === 'elected_body' || t.unit_type === 'government';
  const office = elected ? t.role_title : '';
  const level = elected ? 'Elected office'
    : t.unit_type === 'precinct' ? 'Precinct'
    : ({ state_party: 'State party', region: 'Region', county: 'County', legislative_district: 'Legislative district',
         auxiliary: 'Auxiliary', auxiliary_chapter: 'Auxiliary chapter', elected_body: 'Elected office', government: 'Elected office' } as Record<string, string>)[t.unit_type] ?? t.unit_type;
  return { region: region?.name ?? '', county, district, office, level, elected };
}

// ---------------------------------------------------------------- backlinks
let _back: Map<string, Set<string>> | null = null;
/** Pages that link to `id`, computed from every reference in the data. */
export function backlinks(id: string): Ref[] {
  if (!_back) {
    _back = new Map();
    const add = (from: string, to: string | null | undefined) => {
      if (!to || to === from) return;
      if (!_back!.has(to)) _back!.set(to, new Set());
      _back!.get(to)!.add(from);
    };
    const d = db();
    for (const p of d.people.values()) {
      p.terms.forEach((t) => add(p.id, t.unit_id));
      p.disputes.forEach((x) => add(p.id, x.id));
    }
    for (const u of d.units.values()) {
      [...u.terms, ...(u.precinct_terms ?? []), ...(u.elected_terms ?? [])].forEach((t) => add(u.id, t.person_id));
      [u.parent, u.region, ...u.children, ...(u.counties ?? []), ...(u.related ?? [])].forEach((r) => add(u.id, r?.id));
      u.disputes.forEach((x) => add(u.id, x.id));
    }
    for (const x of d.disputes.values()) x.subjects.forEach((s) => add(x.id, s.id));
  }
  return [...(_back.get(id) ?? [])]
    .filter(exists)
    .map((fid) => {
      const d = db();
      const p = d.people.get(fid); if (p) return { id: fid, name: p.name, type: 'person' };
      const u = d.units.get(fid); if (u) return { id: fid, name: u.name, type: u.unit_type };
      const x = d.disputes.get(fid)!; return { id: fid, name: x.title, type: 'dispute' };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------- redirects (contract 0.2: redirects.json + person.former_slugs)
/** Old person slugs that should forward to a live profile. Skips any slug that is itself a live page or points nowhere. */
export function personRedirects(): { slug: string; to: string; reason: string }[] {
  const d = db();
  const out = new Map<string, { slug: string; to: string; reason: string }>();
  const file = d.manifest.files?.redirects ?? 'redirects.json';
  if (fs.existsSync(path.join(DATA_DIR, file))) {
    const r = readJSON<{ contract_version?: string; redirects: Redirect[] }>(file);
    if (r.contract_version) checkVersion(r.contract_version, file);
    for (const x of r.redirects ?? []) {
      if (!x.from.startsWith('person/') || !x.to.startsWith('person/')) continue;
      out.set(slugOf(x.from), { slug: slugOf(x.from), to: x.to, reason: x.reason });
    }
  }
  for (const p of d.people.values()) for (const s of p.former_slugs ?? []) {
    if (!out.has(s)) out.set(s, { slug: s, to: p.id, reason: 'Former address of this profile.' });
  }
  return [...out.values()].filter((r) => !d.people.has(`person/${r.slug}`) && d.people.has(r.to));
}
