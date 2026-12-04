const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** '2026-11-30' -> '30 Nov 2026'; '2026-06' -> 'Jun 2026'; '2026' -> '2026'; null -> 'unknown'. */
export function fmtDate(d: string | null | undefined, fallback = 'unknown'): string {
  if (!d) return fallback;
  const [y, m, day] = d.split('-');
  if (day) return `${Number(day)} ${MONTHS[Number(m) - 1]} ${y}`;
  if (m) return `${MONTHS[Number(m) - 1]} ${y}`;
  return y;
}
export const num = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-US'));
export const statusLabel: Record<string, string> = {
  current: 'Current', incoming: 'Incoming', outgoing: 'Outgoing', former: 'Former', vacant: 'Vacant', unknown: 'Unknown',
};
export const unitTypeLabel: Record<string, string> = {
  state_party: 'State party', executive_committee: 'Committee', region: 'Region', county: 'County central committee',
  legislative_district: 'Legislative district', precinct: 'Precinct', auxiliary: 'Auxiliary',
  auxiliary_chapter: 'Auxiliary chapter', elected_body: 'Elected office', government: 'Government',
};
export const flagLabel: Record<string, string> = {
  start_date_unknown: 'Start date unknown', single_source: 'Single source', likely_not_confirmed: 'Likely, not confirmed',
  name_variant: 'Name spelled differently in sources', possible_same_name_collision: 'Possible same-name collision',
  listed_after_losing_pc_race: 'Listed after losing PC race', spelling_conflict: 'Spelling conflict',
  stale_source: 'Source may be stale', roster_conflict: 'Sources list different holders',
  outgoing_term_may_have_ended: 'Outgoing; term may have ended',
};
export function initials(name: string) {
  return name.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
export const issueLabel = (s: string) => s.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
/** Tiny, safe markdown subset (paragraphs, bullets, **bold**, _em_, [text](url)). Escapes HTML first. */
export function md(src: string | null | undefined): string {
  if (!src) return '';
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (s: string) =>
    esc(s)
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" rel="noopener">$1</a>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|\W)_([^_]+)_(?=\W|$)/g, '$1<em>$2</em>');
  const blocks = src.replace(/\r/g, '').split(/\n{2,}/);
  return blocks.map((b) => {
    const lines = b.split('\n').filter((l) => !/^\s*\|/.test(l) && !/^#{1,6}\s/.test(l));
    if (!lines.length) return '';
    if (lines.every((l) => /^\s*[-*]\s+/.test(l))) return '<ul>' + lines.map((l) => `<li>${inline(l.replace(/^\s*[-*]\s+/, ''))}</li>`).join('') + '</ul>';
    return `<p>${inline(lines.join(' '))}</p>`;
  }).join('');
}
