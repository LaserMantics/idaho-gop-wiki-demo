// "Find my officials": lazy-loads find-officials.json on first interaction. Uses only links in the data.
type P = { r: string; n: string; u: string | null; s: string };
type County = { id: string; n: string; u: string; o: P[]; rg: { n: string; u: string; chair: P | null } | null;
  p: { n: string; u: string; t: P[] }[]; ld: { n: string; u: string | null; a: number | null; pp: number | null; note: string | null; l: P[] }[] };
const root = document.querySelector<HTMLElement>('[data-find]');
if (root) {
  const base = root.dataset.base!;
  const cSel = root.querySelector<HTMLSelectElement>('[data-find-county]')!;
  const pSel = root.querySelector<HTMLSelectElement>('[data-find-precinct]')!;
  const out = root.querySelector<HTMLElement>('[data-find-out]')!;
  let data: Promise<County[]> | null = null;
  const load = () => (data ??= fetch(root.dataset.find!).then((r) => r.json()).then((j) => j.counties as County[]));
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
  const who = (p: P) => `${p.u ? `<a href="${base}${esc(p.u)}">${esc(p.n)}</a>` : esc(p.n)} <span class="small">${esc(p.r)}${p.s && p.s !== 'current' ? ` · ${esc(p.s)}` : ''}</span>`;
  const pct = (n: number | null) => (n == null ? '' : `${Math.round(n * 10) / 10}%`);
  const range = (names: string[]) => {
    const nums = names.map((n) => Number(n.replace(/\D+/g, ''))).filter((n) => n > 0).sort((a, b) => a - b);
    if (!nums.length) return names.join(', ');
    const runs: string[] = []; let s = nums[0], prev = nums[0];
    for (const n of [...nums.slice(1), Infinity]) { if (n !== prev + 1) { runs.push(s === prev ? `${s}` : `${s}–${prev}`); s = n; } prev = n; }
    return `LD${nums.length > 1 ? 's' : ''} ${runs.join(', ')}`;
  };
  function render(c: County, precinct?: County['p'][number]) {
    const officers = c.o.filter((p) => p.s !== 'former');
    const ldList = c.ld.map((d) => `<li>${d.u ? `<a href="${base}${esc(d.u)}">${esc(d.n)}</a>` : esc(d.n)} <span class="small">${pct(d.a)} of county area${d.pp != null ? `, ${pct(d.pp)} of population` : ''}</span>
      ${d.l.length ? `<ul>${d.l.map((l) => `<li>${who(l)}</li>`).join('')}</ul>` : `<p class="small muted">${esc(d.note ?? 'No legislator on record.')}</p>`}</li>`).join('');
    out.innerHTML = `<div class="find__card">
      <h3><a href="${base}${esc(c.u)}">${esc(c.n)}</a></h3>
      <h4>County officers</h4><ul>${officers.length ? officers.slice(0, 8).map((p) => `<li>${who(p)}</li>`).join('') : '<li class="muted">None on record</li>'}</ul>
      ${c.rg ? `<h4>Region</h4><p><a href="${base}${esc(c.rg.u)}">${esc(c.rg.n)}</a>${c.rg.chair ? ` · ${who(c.rg.chair)}` : ''}</p>` : ''}
      ${precinct ? `<h4>Precinct committee · <a href="${base}${esc(precinct.u)}">${esc(precinct.n)}</a></h4><ul>${precinct.t.length ? precinct.t.map((p) => `<li>${who(p)}</li>`).join('') : '<li class="muted">No seat on record</li>'}</ul>` : ''}
      <h4>Legislative districts</h4>
      ${c.ld.length ? `<p class="small">${esc(c.n)} overlaps ${range(c.ld.map((d) => d.n))}. ${precinct ? 'The data does not link precincts to districts, so this lists every district that overlaps the county; it does not say which one covers this precinct.' : 'Pick a precinct for its committee seat; the data does not link precincts to districts.'}</p><ul class="find__lds">${ldList}</ul>` : '<p class="small muted">No district overlap on record.</p>'}
    </div>`;
  }
  cSel.addEventListener('focus', load, { once: true });
  cSel.addEventListener('change', async () => {
    pSel.innerHTML = '<option value="">All precincts</option>'; pSel.disabled = true; out.innerHTML = '';
    if (!cSel.value) return;
    out.innerHTML = '<p class="small">Loading…</p>';
    const c = (await load()).find((x) => x.id === cSel.value);
    if (!c) return;
    pSel.append(...c.p.map((p, i) => new Option(p.n, String(i))));
    pSel.disabled = c.p.length === 0;
    render(c);
  });
  pSel.addEventListener('change', async () => {
    const c = (await load()).find((x) => x.id === cSel.value);
    if (c) render(c, pSel.value === '' ? undefined : c.p[Number(pSel.value)]);
  });
}

// Address box on the home page: hand off to /lookup/ with the address in the #fragment (never sent to a server).
// Without JS the form just opens /lookup/ (the input has no name, so nothing is put in the query string).
const addr = document.querySelector<HTMLFormElement>('[data-find-addr]');
addr?.addEventListener('submit', (e) => {
  const v = addr.querySelector<HTMLInputElement>('input')!.value.trim();
  if (!v) return;
  e.preventDefault();
  location.href = `${addr.action.split('?')[0]}#q=${encodeURIComponent(v)}`;
});
