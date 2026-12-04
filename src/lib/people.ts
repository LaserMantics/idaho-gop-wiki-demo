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
/** The election row the rating was computed from (matched by year, type, office), for its source. */
export function vulnRow(p: PersonPage): ElectionRec | null {
  const e = p.vulnerability?.election_used;
  if (!e) return null;
  return p.elections.find((r) => r.year === e.year && r.type === e.type && r.office === e.office) ?? null;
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
