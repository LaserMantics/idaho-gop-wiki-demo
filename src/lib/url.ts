/** Base-aware URL helper. Every internal href/src goes through url(). */
const BASE = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : import.meta.env.BASE_URL + '/';
export const base = BASE;
export function url(p = ''): string {
  if (/^(https?:|mailto:|#)/.test(p)) return p;
  return BASE + p.replace(/^\/+/, '');
}
