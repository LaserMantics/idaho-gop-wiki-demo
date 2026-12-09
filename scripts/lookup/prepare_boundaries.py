"""Address lookup boundaries -> public/geo/ (static, lazy-loaded GeoJSON in WGS84).

Run once when sources change (needs pyshp + shapely; raw downloads are NOT committed):
  python scripts/lookup/prepare_boundaries.py --raw <dir with the downloads below>

Inputs (all public):
  tl_2026_16_sldu/       Census TIGER/Line 2026 State Legislative Districts, Upper (Idaho; 2022 plan, LSY 2026)
  tl_2026_us_county/     Census TIGER/Line 2026 Counties (filtered to Idaho, STATEFP 16)
  tl_2026_16_cd120/      Census TIGER/Line 2026 Congressional Districts, 120th Congress (Idaho)
  sos_precincts_all.geojson  Idaho Secretary of State "Idaho Voting Precincts Boundaries" (The Idaho Map), queried as GeoJSON, outSR=4326
Precinct polygons are matched to The Record's precinct units by scripts/lookup/match_precincts.py (conservative; unmatched stays unmatched).
"""
import argparse, json, os, re, sys, datetime
import shapefile
from shapely.geometry import shape, mapping
from shapely.validation import make_valid

ap = argparse.ArgumentParser()
ap.add_argument('--raw', required=True)
ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'geo'))
ap.add_argument('--match', required=True, help='precinct_match.json from match_precincts.py')
a = ap.parse_args()
OUT = os.path.abspath(a.out); os.makedirs(os.path.join(OUT, 'precincts'), exist_ok=True)

def rnd(g, nd=5):
    def r(c):
        if isinstance(c[0], (list, tuple)): return [r(x) for x in c]
        return [round(c[0], nd), round(c[1], nd)]
    m = mapping(g); return {'type': m['type'], 'coordinates': r(m['coordinates'])}

def simp(geom, tol):
    g = make_valid(shape(geom)) if not shape(geom).is_valid else shape(geom)
    s = g.simplify(tol, preserve_topology=True)
    if s.geom_type == 'GeometryCollection':
        from shapely.ops import unary_union
        s = unary_union([p for p in s.geoms if p.geom_type in ('Polygon', 'MultiPolygon')])
    return s

def shp(path, filt=lambda r: True):
    r = shapefile.Reader(path)
    for sr in r.iterShapeRecords():
        rec = sr.record.as_dict()
        if filt(rec): yield rec, sr.shape.__geo_interface__

def write(name, feats):
    p = os.path.join(OUT, name)
    with open(p, 'w') as f: json.dump({'type': 'FeatureCollection', 'features': feats}, f, separators=(',', ':'))
    return os.path.getsize(p)

# Douglas-Peucker tolerances in degrees (1e-4 deg ~ 8 m east-west, 11 m north-south in Idaho)
TOL_BIG, TOL_COUNTY, TOL_CD, TOL_PRECINCT = 0.00015, 0.0002, 0.0003, 0.00005
sizes = {}
lds = []
for rec, g in shp(os.path.join(a.raw, 'tl_2026_16_sldu', 'tl_2026_16_sldu')):
    lds.append({'type': 'Feature', 'properties': {'ld': int(rec['SLDUST']), 'geoid': rec['GEOID']}, 'geometry': rnd(simp(g, TOL_BIG))})
sizes['ld.json'] = write('ld.json', sorted(lds, key=lambda f: f['properties']['ld']))
cos = []
for rec, g in shp(os.path.join(a.raw, 'tl_2026_us_county', 'tl_2026_us_county'), lambda r: r['STATEFP'] == '16'):
    cos.append({'type': 'Feature', 'properties': {'fips': rec['GEOID'], 'name': rec['NAME']}, 'geometry': rnd(simp(g, TOL_COUNTY))})
sizes['county.json'] = write('county.json', sorted(cos, key=lambda f: f['properties']['name']))
cds = []
for rec, g in shp(os.path.join(a.raw, 'tl_2026_16_cd120', 'tl_2026_16_cd120')):
    cds.append({'type': 'Feature', 'properties': {'cd': int(rec['CD120FP'])}, 'geometry': rnd(simp(g, TOL_CD))})
sizes['cd.json'] = write('cd.json', cds)

match = json.load(open(a.match))
# reviewed overrides (Canyon crosswalk via county results; spelling/format-only name matches); see 'evidence' per entry
ov = json.load(open(os.path.join(os.path.dirname(__file__), 'precinct_overrides.json')))
assert not set(match) & set(ov)
match.update(ov)
slug = lambda s: re.sub(r'[^a-z0-9]+', '-', s.lower().replace("'", '')).strip('-')
byc = {}
for f in json.load(open(os.path.join(a.raw, 'sos_precincts_all.geojson')))['features']:
    p = f['properties']
    if p.get('ACTIVE') != 'Y' or not f.get('geometry'): continue
    m = match.get(p['STATE_PR_ID'])
    props = {'k': p['STATE_PR_ID'], 'n': p['PCNCT_NME'].strip(), 'no': p['CNTY_PR_ID'], 'ld': int(p['LEG_DIST']) if p['LEG_DIST'] else None,
             'cd': int(p['CONGR_DIST']) if p['CONGR_DIST'] else None, 'u': m['unit'].split('/', 1)[1] if m else None, 'how': m['how'] if m else None}
    byc.setdefault(p['COUNTY'], []).append({'type': 'Feature', 'properties': props, 'geometry': rnd(simp(f['geometry'], TOL_PRECINCT))})
coverage = {}
for c, feats in sorted(byc.items()):
    fn = f'precincts/{slug(c)}.json'
    sizes[fn] = write(fn, sorted(feats, key=lambda f: f['properties']['no']))
    coverage[slug(c)] = {'county': c, 'file': fn, 'polygons': len(feats), 'matched': sum(1 for x in feats if x['properties']['u'])}
today = datetime.date.today().isoformat()
sources = {
  'generated': today,
  'note': 'Simplified copies for point-in-polygon in the browser. Douglas-Peucker tolerance: legislative districts 0.00015 deg (~12-17 m), counties 0.0002 deg (~16-22 m), congressional districts 0.0003 deg (~25-33 m), precincts 0.00005 deg (~4-6 m). The page warns when an address is within 60 m of a line. Coordinates rounded to 5 decimals (~1 m).',
  'layers': [
    {'layer': 'Legislative districts (2022 plan, used for the 2026 session)', 'file': 'ld.json', 'publisher': 'U.S. Census Bureau', 'title': 'TIGER/Line Shapefiles 2026: State Legislative Districts, Upper Chamber, Idaho (tl_2026_16_sldu)',
     'url': 'https://www2.census.gov/geo/tiger/TIGER2026/SLDU/tl_2026_16_sldu.zip', 'retrieved': today, 'license': 'Public domain (U.S. Government work)'},
    {'layer': 'Counties', 'file': 'county.json', 'publisher': 'U.S. Census Bureau', 'title': 'TIGER/Line Shapefiles 2026: Counties (tl_2026_us_county), filtered to Idaho',
     'url': 'https://www2.census.gov/geo/tiger/TIGER2026/COUNTY/tl_2026_us_county.zip', 'retrieved': today, 'license': 'Public domain (U.S. Government work)'},
    {'layer': 'Congressional districts', 'file': 'cd.json', 'publisher': 'U.S. Census Bureau', 'title': 'TIGER/Line Shapefiles 2026: Congressional Districts, 120th Congress, Idaho (tl_2026_16_cd120)',
     'url': 'https://www2.census.gov/geo/tiger/TIGER2026/CD/tl_2026_16_cd120.zip', 'retrieved': today, 'license': 'Public domain (U.S. Government work)'},
    {'layer': 'Voting precincts (all 44 counties)', 'file': 'precincts/<county>.json', 'publisher': 'Idaho Secretary of State and Idaho ITS (The Idaho Map)', 'title': 'Idaho Voting Precincts Boundaries',
     'url': 'https://the-idaho-map-open-data-idaho.hub.arcgis.com/datasets/0b4fbe4f3104487da8bc5087f9321705_0',
     'service': 'https://services1.arcgis.com/CNPdEkvnGl65jCX8/arcgis/rest/services/Idaho_Voting_Precincts_Precinct_Boundaries_-_Master_Data_-_DO_NOT_SHARE_view/FeatureServer/0',
     'updated': '2026-09-02', 'retrieved': today,
     'license': 'Public, published by the State of Idaho with use constraints: provided as a public service; no warranty of accuracy or completeness; verify with primary sources for official use.'},
    {'layer': 'Canyon County precinct crosswalk (state codes to precinct 1-51)', 'file': 'precincts/canyon.json', 'publisher': 'Canyon County Elections', 'title': 'Primary Election May 19, 2026, Summary Results with Voting Methods',
     'url': 'https://elections.canyoncounty.id.gov/wp-content/uploads/2026/05/Summary-Results-with-Voting-Methods.pdf', 'retrieved': today, 'license': 'Public record (county election results)'},
  ],
  'precinct_coverage': coverage,
}
json.dump(sources, open(os.path.join(OUT, 'sources.json'), 'w'), indent=1)
tot = sum(sizes.values())
for k, v in sorted(sizes.items(), key=lambda x: -x[1])[:8]: print(f'{k:40s} {v/1024:8.1f} KB')
print(f'total {tot/1024/1024:.2f} MB in {len(sizes)} files; counties with precinct polygons: {len(coverage)}; matched {sum(c["matched"] for c in coverage.values())} of {sum(c["polygons"] for c in coverage.values())}')
