# Idaho GOP wiki — front end (concept I "Spine")

A static Astro site that renders **only** the back end's data contract (`../contract/`, currently **0.2.x**).
Dark `#1F211C` spine navigation and a cream reading page. Display type is Instrument Serif and UI/body type is Geist (both self-hosted).
Uses minimal JS: the search dialog, the mobile drawer, and table sort/filter are progressive enhancements. Locator maps are build-time SVG.

Live demo: [https://lasermantics.github.io/idaho-gop-wiki-demo/](https://lasermantics.github.io/idaho-gop-wiki-demo/). Independent, not an official Idaho GOP or State of Idaho site.

## Run locally

```bash
cd /workspace/idaho-gop-site/wiki/frontend
npm install
npm run build            # full back-end build -> site-output/
npm run preview          # http://127.0.0.1:4329/idaho-gop-wiki-demo/
```

- Quick dev on the 27-file sample: `npm run dev:sample` (or `npm run build:sample`).
- Full-data dev server: `npm run dev` (http://localhost:4321/idaho-gop-wiki-demo/).
- `npm run photos` resizes portraits from `/workspace/idaho-gop-org/photos/` into `public/photos/` and runs `npm run maps`. Both run automatically before dev and build. A missing photo falls back to a typographic monogram.
- `npm run maps` rebuilds the locator-map assets from `geo-src/` (see below).

### Checks

| Command | What it does |
|---|---|
| `npm run check:schema` | Validates the data dir against `../contract/schemas` (ajv) |
| `npm run check:paths` | Fails on any root-absolute `href`/`src` outside the base path |
| `npm run check:html` | Runs html-validate over every built page |
| `npm run check:a11y` | Runs an axe-core WCAG 2.1 AA scan at 1440 and 390 px. Needs `npm run preview` running |
| `npm run check` | Runs schema, then build, then paths, then html |
| `npm run shots` | Saves desktop and mobile JPG screenshots into `shots/` (needs preview) |

## Configuration (environment variables)

| Var | Default | Meaning |
|---|---|---|
| `WIKI_DATA_DIR` | — | Absolute or relative path to a contract data dir (overrides everything) |
| `WIKI_DATA` | — | `sample` uses `../contract/sample`; otherwise `../backend/data/site` |
| `SITE_URL` | `https://lasermantics.github.io` | Astro `site` (canonical URLs) |
| `BASE_PATH` | `/idaho-gop-wiki-demo/` | Astro `base`. Every link, asset, font, search-index entry and redirect is base-aware |

## Data contract

- `src/lib/data.ts` is the only adapter. It reads `manifest.json` first and checks `contract_version`.
  - A major version other than 0 fails the build loudly.
  - A minor newer than 0.2 logs a warning and renders unknown fields and enums generically.
- See [DATA-CONTRACT.md](DATA-CONTRACT.md) for how each contract field is used.
- IDs are path slugs: `person/dorothy-moon` becomes `people/dorothy-moon/`, and `unit/county-ada` becomes `counties/county-ada/`.
- Merged-away person slugs from `redirects.json` and `person.former_slugs` get static redirect pages at `people/<old-slug>/`. Each has a meta refresh, a canonical link, a JS `location.replace` and a visible link.

## Locator maps

- Person, county, district, region and precinct pages show an Idaho locator map in the masthead. On narrow screens it moves into a figure near the top of the page.
- The map highlights only units the data links to the page:
  - county or precinct terms highlight the county (sage fill);
  - `term.district_id` or an LD term highlights the legislative district (amber `#8C5A2B` outline);
  - a region term adds a light region tint.
- A person with no county or district gets no map.
- County and district are each drawn from their own geometry. The data has no county-to-district overlap, and the caption says so.
- Small highlights get a zoomed inset.
- Sources: `geo-src/` holds a copy of the map demo's assets:
  - Census 2023 county and LD boundaries (pre-simplified);
  - the CGIAR-CSI SRTM hillshade.
- `scripts/build-maps.mjs` builds the derived files:
  - `src/generated/geo.json`: projected, simplified paths (about 25 KB);
  - `public/maps/idaho-terrain.webp`: terrain cropped and masked to Idaho (about 63 KB);
  - `public/maps/idaho-lines.svg`: county lines.
- The projection is Web Mercator, matching the demo's Leaflet image overlay.
- Attribution on every map: "Terrain: CGIAR-CSI SRTM. Boundaries: U.S. Census TIGER, 2023."

## GitHub Pages

The built site is published from the `gh-pages` branch (contents of `site-output/`, including a `.nojekyll` file so GitHub will serve `_assets/`).

- Live: https://lasermantics.github.io/idaho-gop-wiki-demo/
- Build with the defaults (`SITE_URL=https://lasermantics.github.io`, `BASE_PATH=/idaho-gop-wiki-demo/`), or override those env vars.
- Output is fully static, with `trailingSlash: 'always'` and directory-format pages.
- The photo step reads `/workspace/idaho-gop-org/photos/` at build time and copies resized JPEGs into the output. This public repo does not include the raw photo originals or the contract data directory; those stay on the build machine.
- `404.html` is at the root of the output for unknown paths under the project site.

## Layout

```
src/lib/        data.ts (adapter), geo.ts (map selection), types.ts, url.ts, format.ts, html.ts, notes.ts, people.ts
src/components/ Masthead, ChapterBar, LocatorMap, Fact, Ref, Footnotes, DisputeCard, ListTable, RosterTable,
                UnitArticle, PersonArticle, Redirect, Breadcrumbs, Backlinks, SeeAlso
src/pages/      portal, people, counties, regions, districts, organizations, offices, precincts, elected,
                disputes, search, index (A–Z), 404, search-index.json
scripts/        prepare-photos, build-maps, check-paths, validate-data, a11y, screenshots
```
