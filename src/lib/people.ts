import type { PersonPage, Term } from './types';
import { unit, termFacets } from './data';
const STATUS_RANK: Record<string, number> = { current: 0, incoming: 1, outgoing: 2, former: 3, unknown: 4, vacant: 5 };
export function primaryTerm(p: PersonPage): Term | undefined {
  return [...p.terms].sort((a, b) =>
    (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9) ||
    (termFacets(a).elected ? 0 : 1) - (termFacets(b).elected ? 0 : 1) || (a.sort ?? 50) - (b.sort ?? 50) ||
    (a.seat?.startsWith('Precinct') ? 1 : 0) - (b.seat?.startsWith('Precinct') ? 1 : 0))[0];
}
export const isElected = (p: PersonPage) => p.terms.some((t) => termFacets(t).elected);
export function roleLine(t: Term | undefined) {
  if (!t) return null;
  return `${t.role_title}${t.seat ? `, ${t.seat}` : ''}, ${t.unit_name}`;
}
export function regionOf(p: PersonPage) {
  for (const t of p.terms) { const f = termFacets(t); if (f.region) return f.region; }
  return '';
}
export { unit };

// ---------------------------------------------------------------- computed rating (contract 0.2 person.vulnerability)
import type { Vulnerability, VulnRace, ElectionRec } from './types';
/** The election rows the rating was computed from (contract 0.3: vulnerability.election_ids, stable ids). */
export function vulnRows(p: PersonPage): ElectionRec[] {
  const ids = new Set(p.vulnerability?.election_ids ?? []);
  return p.elections.filter((r) => r.id && ids.has(r.id));
}
const raceName = (r: VulnRace) => [r.year, r.type, r.office ? `for ${r.office}` : ''].filter(Boolean).join(' ');
const pts = (n: number) => `${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 })} pts`;
/** One neutral sentence: what race, what margin. */
export function vulnSentence(v: Vulnerability): string {
  const r = v.election_used;
  if (!r) return 'Computed from the recorded election results.';
  if (v.label === 'Uncontested' || r.unopposed) return `Unopposed in the ${raceName(r)}.`;
  const pct = r.candidate_pct != null ? ` with ${r.candidate_pct.toLocaleString('en-US', { maximumFractionDigits: 2 })}%` : '';
  const m = v.margin_pct ?? r.margin_pct;
  if (r.result === 'lost') return `Lost the ${raceName(r)}${pct}${m != null ? `; margin ${pts(m)} behind the winner` : ''}.`;
  return `${r.result === 'won' ? 'Won' : 'Ran in'} the ${raceName(r)}${pct}${m != null ? `; margin over the runner-up ${pts(m)}` : ''}.`;
}
export const vulnBands = 'Bands by margin over the runner-up: Competitive under 5 points, Lean 5 to under 10, Likely 10 to under 20, Safe 20 or more; Uncontested when unopposed; Lost when the latest race for the office was lost.';

// ---------------------------------------------------------------- affiliation note (contract 0.3.1)
/** person.affiliation_note {text, source_ids, as_of} | null. Rendered only when non-null (and sourced). */
export function affiliationNote(p: PersonPage) {
  const a = p.affiliation_note;
  return a && a.text?.trim() && (a.source_ids ?? []).length ? a : null;
}
