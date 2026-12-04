// Client search: MiniSearch (lazy-loaded with the prebuilt index) with prefix + typo-tolerant matching.
// Ranking per manifest.prominence_rubric: match score first, then prominence (person.prominence.score;
// fixed ranks for units), then alphabetical.
import type MiniSearchT from 'minisearch';
export interface Doc { t: string; s: string; k: string; u: string; a: string; p: number }
export interface Hit extends Doc { score: number }
interface Engine { ms: MiniSearchT<Doc & { id: number }>; docs: Doc[] }
let cache: Promise<Engine> | null = null;
export function loadIndex(base: string): Promise<Engine> {
  cache ??= Promise.all([import('minisearch'), fetch(`${base}search-index.json`).then((r) => r.json())]).then(([mod, d]) => {
    const MiniSearch = mod.default;
    const docs = (d.docs as Doc[]).map((x, i) => ({ ...x, id: i }));
    const ms = new MiniSearch<Doc & { id: number }>({
      fields: ['t', 'a', 's'], storeFields: [], idField: 'id',
      processTerm: (term) => term.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(),
      searchOptions: { boost: { t: 4, a: 1.5, s: 0.35 }, prefix: true, combineWith: 'AND',
        // typo tolerance: 1 edit for 4-7 letter words, 2 for longer; none for short tokens (avoid noise)
        fuzzy: (term) => (term.length >= 8 ? 2 : term.length >= 4 ? 1 : false) },
    });
    ms.addAll(docs);
    return { ms, docs };
  });
  return cache;
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function lev1(a: string, b: string) {          // edit distance <= 1
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++e > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return e + (a.length - i) + (b.length - j) <= 1;
}
/** Share of query tokens that hit a title word (prefix, or one typo for 4+ letters). Title hits outrank subtitle hits. */
function titleShare(title: string, tokens: string[]) {
  const words = fold(title).split(/[^a-z0-9]+/).filter(Boolean);
  const hit = tokens.filter((t) => words.some((w) => w.startsWith(t) || (t.length >= 4 && (lev1(t, w) || lev1(t, w.slice(0, t.length))))));
  return tokens.length ? hit.length / tokens.length : 0;
}
export function search(e: Engine, q: string, limit = 30): Hit[] {
  const query = q.trim();
  if (!query) return [];
  let res = e.ms.search(query);
  if (!res.length) res = e.ms.search(query, { combineWith: 'OR' });
  if (!res.length) return [];
  const tokens = fold(query).split(/\s+/).filter(Boolean);
  const scored = res.map((r) => { const d = e.docs[r.id as number]; return { ...d, score: r.score * (1 + titleShare(d.t, tokens)) }; });
  const top = Math.max(...scored.map((x) => x.score));
  return scored
    // bucket match scores (within ~15% counts as a tie) so prominence decides among equal matches
    .sort((a, b) => Math.round((b.score / top) * 7) - Math.round((a.score / top) * 7) || b.p - a.p || a.t.localeCompare(b.t))
    .slice(0, limit);
}
