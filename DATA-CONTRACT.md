# How the front end uses contract 0.2.x

Source of truth: `../contract/CONTRACT.md`, `CHANGELOG.md` and `schemas/`. The adapter is `src/lib/data.ts`.

## Loading and versions
- The adapter loads `manifest.json`, `person/*.json`, `unit/*.json`, `dispute/*.json`, `index.json` and `redirects.json` (from `manifest.files.redirects`).
- Version rules:
  - a major version other than 0 throws;
  - a minor version above 2 logs a warning.
- Units with a blank `name` are skipped with a warning (data guard).

## Rules that are followed
- **Facts:** every fact shows a footnote to its `source_ids` plus an `as_of` date.
  - Footnotes are numbered in display order, per page.
  - A `source.url` of null renders the title as plain text.
- **Disputes:** shown side by side and never reconciled. The `neutrality_note` is always shown.
  - `sides[]` appear as equal cards in record order, labelled "no priority", each attributed (actor linked when it is a page) and footnoted.
  - `participants[]` are listed and linked on the dispute page.
  - Then `accounts[]` appear side by side.
- **`person.links[]`:** shown in the masthead infobox as "Links & public contact".
  - Each link shows a line icon for website, email and phone, or the link icon for other kinds.
  - It shows the `platform` label, then the `handle`, or failing that the label.
  - Each link is footnoted to its `source_ids`.
  - Only links with at least one source id are shown. Phone numbers use non-breaking characters. No contact data is added.
- **`person.identity_note`:** a neutral "Merged profile" note at the top of the Summary, with `aliases` and `former_slugs`.
- **`person.vulnerability`:**
  - when null, nothing is shown;
  - when present, a muted grey chip shows the label as a masthead fact ("Computed rating") and in the Summary;
  - the Summary also gives one sentence on the race used and the margin, footnoted to the matching `elections[]` row's source, plus the full `method` in a disclosure;
  - on the Elected officials roster it is a sortable and filterable "Computed rating" column.
  - No alarm colours are used.
- **`unit.faction_notes`:** the county "Faction notes" section.
  - It shows a neutral intro, linked participants, the safe-rendered Markdown, sources (or "no source URL cited" when `source_ids` is empty) and the as-of date.
  - Because the text equals `election_notes_md`, the separate research-notes box is hidden when faction notes exist.
- **Redirects:** `people/<from-slug>/` becomes a static redirect page to the `to` profile.
  - A slug that is itself a live page, or a target that is missing, is skipped.
- **Maps:** these use only the units the contract links to the page (see README). No county-to-LD overlap is implied.

## Gaps noted for the back end
- `vulnerability` has no `source_ids`. The front end matches `election_used` to an `elections[]` row by year, type and office to cite it (765 of 765 match today). A direct `source_ids` field would be sturdier.
- There is no county-to-LD overlap data, and no FIPS/GEOID on units. Maps join on `unit/county-<name>` and `unit/ld-<n>`.
- 501 person terms have no start date. Only some sources carry titles. Photos are referenced by file name, outside the data dir.
- `unit/x` has an empty name; it is a child of the placeholder `unit/none-published` and is still referenced from 39 unit files (`related`). The front end skips it.
