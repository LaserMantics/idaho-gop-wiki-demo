// People roster paging: static pages of PAGE rows (usable without JS) plus a full-rows page the client loads on demand.
import { allTerms } from './data';
export const PAGE = 150;
export const rosterTerms = () => allTerms().filter((t) => t.person_id).sort((a, b) => (a.person_name ?? '').localeCompare(b.person_name ?? ''));
export const pageHref = (n: number) => (n <= 1 ? 'people/' : `people/page/${n}/`);
