// Natural ordering shared by the build and the browser: numbers compare numerically and
// Roman numerals after "Region" (Region I … Region X) compare by value, so IX sorts after V.
const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
export function romanToInt(s: string): number | null {
  if (!/^[IVXLC]+$/.test(s)) return null;
  let n = 0;
  for (let i = 0; i < s.length; i++) { const v = ROMAN[s[i]], nx = ROMAN[s[i + 1]] ?? 0; n += v < nx ? -v : v; }
  return n;
}
/** Replace "Region IX" with a zero-padded number so plain string/numeric compares work. */
export function naturalKey(s: string): string {
  return s.replace(/\bRegion\s+([IVXLC]+)\b/g, (m, r) => { const n = romanToInt(r); return n == null ? m : `Region ${String(n).padStart(3, '0')}`; });
}
export const naturalCompare = (a: string, b: string) => naturalKey(a).localeCompare(naturalKey(b), 'en', { numeric: true, sensitivity: 'base' });
