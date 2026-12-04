// Small HTML-string helpers for table cells (all text is escaped).
import type { SourcesMap } from './types';
import { fmtDate } from './format';
import { url } from './url';
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const refs = (nums: number[]) => nums.map((n) => `<sup class="ref"><a href="#fn-${n}" aria-label="Source ${n}">${n}</a></sup>`).join('');
/** "publisher[n] · as of 30 Nov 2026" — the required source + as-of for a fact. */
export function srcCell(ids: string[], sources: SourcesMap, asOf: string | null | undefined, nums: number[] = []) {
  const s = ids.map((i) => sources[i]).find(Boolean);
  const link = s ? srcLabel(s) : '<span class="vacant">source missing</span>';
  return `<span class="fact-src">${link}${refs(nums)}<br>as of ${esc(fmtDate(asOf))}</span>`;
}
export const link = (href: string, text: string) => `<a href="${esc(url(href))}">${esc(text)}</a>`;
/** Link to a source, or plain text for citation-only sources (url null). */
export function srcLabel(s: { url: string | null; publisher: string; title: string | null }) {
  return s.url ? `<a href="${esc(s.url)}" rel="noopener">${esc(s.publisher)}</a>` : `<span title="Citation only; no URL recorded">${esc(s.title ?? s.publisher)}</span>`;
}
