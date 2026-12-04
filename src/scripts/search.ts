// Tiny client search over the prebuilt index (search-index.json). No dependencies.
export interface Doc { t: string; s: string; k: string; u: string; a: string }
export interface Hit extends Doc { score: number }
let cache: Promise<Doc[]> | null = null;
export function loadIndex(base: string) {
  cache ??= fetch(`${base}search-index.json`).then((r) => r.json()).then((d) => d.docs as Doc[]);
  return cache;
}
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function search(docs: Doc[], q: string, limit = 30): Hit[] {
  const terms = fold(q).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const out: Hit[] = [];
  for (const d of docs) {
    const title = fold(d.t), hay = fold(`${d.t} ${d.a} ${d.s} ${d.k}`);
    let score = 0, ok = true;
    for (const t of terms) {
      if (!hay.includes(t)) { ok = false; break; }
      if (title.startsWith(t)) score += 6;
      else if (title.split(/[\s-]+/).some((w) => w.startsWith(t))) score += 4;
      else if (title.includes(t)) score += 2;
      else score += 1;
    }
    if (ok) out.push({ ...d, score: score + (d.k === 'Person' ? 0 : 0.5) });
  }
  return out.sort((a, b) => b.score - a.score || a.t.localeCompare(b.t)).slice(0, limit);
}
