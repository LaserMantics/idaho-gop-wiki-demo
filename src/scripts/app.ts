import { naturalCompare, naturalKey } from '../lib/natural';
// Minimal progressive enhancement: drawer, search dialog, chapter highlighting, sortable/filterable tables.
import { loadIndex, search, type Hit } from './search';

const BASE = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : import.meta.env.BASE_URL + '/';

/* ---------- mobile drawer ---------- */
const spine = document.getElementById('spine');
const menuBtn = document.querySelector<HTMLButtonElement>('[data-menu]');
const closeBtn = document.querySelector<HTMLButtonElement>('[data-menu-close]');
const scrim = document.querySelector<HTMLElement>('[data-scrim]');
const mq = window.matchMedia('(max-width: 899px)');
function setDrawer(open: boolean) {
  if (!spine || !menuBtn) return;
  spine.classList.toggle('is-open', open);
  menuBtn.setAttribute('aria-expanded', String(open));
  if (scrim) scrim.hidden = !open;
  if (mq.matches) {
    if (open) { spine.setAttribute('role', 'dialog'); spine.setAttribute('aria-modal', 'true'); closeBtn?.focus(); }
    else { spine.removeAttribute('role'); spine.removeAttribute('aria-modal'); }
  }
  if (!open && document.activeElement && spine.contains(document.activeElement)) menuBtn.focus();
}
menuBtn?.addEventListener('click', () => setDrawer(!spine?.classList.contains('is-open')));
closeBtn?.addEventListener('click', () => setDrawer(false));
scrim?.addEventListener('click', () => setDrawer(false));
spine?.addEventListener('keydown', (e) => {
  if (!mq.matches || !spine.classList.contains('is-open')) return;
  if (e.key === 'Escape') { setDrawer(false); return; }
  if (e.key !== 'Tab') return;
  const f = [...spine.querySelectorAll<HTMLElement>('a[href], button')].filter((x) => x.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
mq.addEventListener('change', () => setDrawer(false));

/* ---------- search dialog ---------- */
const dlg = document.getElementById('search-dialog') as HTMLDialogElement | null;
const input = document.getElementById('search-q') as HTMLInputElement | null;
const list = document.getElementById('search-results');
const status = document.querySelector('[data-search-status]');
function esc(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }
export function renderHits(el: HTMLElement, hits: Hit[], q: string) {
  if (!q.trim()) { el.innerHTML = '<li class="empty">Type a name, county, district, or role.</li>'; return; }
  if (!hits.length) { el.innerHTML = `<li class="empty">No matches for “${esc(q)}”.</li>`; return; }
  el.innerHTML = hits.map((h, i) =>
    `<li><a href="${BASE}${h.u}"><span><span class="t">${esc(h.t)}</span>${h.s ? `<span class="s">${esc(h.s)}</span>` : ''}</span><small>${esc(h.k)}</small></a></li>`).join('');
}
async function runSearch() {
  if (!input || !list) return;
  const idx = await loadIndex(BASE);
  const hits = search(idx, input.value, 30);
  renderHits(list, hits, input.value);
  if (status) status.textContent = input.value.trim() ? `${hits.length} result${hits.length === 1 ? '' : 's'}` : '';
}
function openSearch(e?: Event) {
  if (!dlg || typeof dlg.showModal !== 'function') return; // fall back to the /search/ page link
  e?.preventDefault();
  setDrawer(false);
  dlg.showModal();
  if (input) { input.select(); runSearch(); }
}
document.querySelectorAll('[data-open-search]').forEach((b) => b.addEventListener('click', openSearch));
document.querySelector('[data-close-search]')?.addEventListener('click', () => dlg?.close());
dlg?.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
input?.addEventListener('input', runSearch);
input?.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { const first = list?.querySelector<HTMLAnchorElement>('a'); if (first) { e.preventDefault(); first.focus(); } }
});
list?.addEventListener('keydown', (e) => {
  const opts = [...list.querySelectorAll<HTMLAnchorElement>('a')];
  const i = opts.indexOf(document.activeElement as HTMLAnchorElement);
  if (i < 0) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); opts[Math.min(opts.length - 1, i + 1)].focus(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); (i === 0 ? input : opts[i - 1])?.focus(); }
});
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
  else if (e.key === '/' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)) { e.preventDefault(); openSearch(); }
});

/* ---------- search page ---------- */
const pageForm = document.querySelector<HTMLFormElement>('[data-search-page]');
if (pageForm) {
  const pin = pageForm.querySelector('input') as HTMLInputElement;
  const out = document.getElementById('page-results')!;
  const pstat = document.querySelector('[data-page-status]');
  const run = async () => {
    const idx = await loadIndex(BASE);
    const hits = search(idx, pin.value, 200);
    renderHits(out, hits, pin.value);
    if (pstat) pstat.textContent = pin.value.trim() ? `${hits.length} result${hits.length === 1 ? '' : 's'} for “${pin.value}”` : '';
  };
  const q = new URLSearchParams(location.search).get('q') ?? '';
  pin.value = q;
  if (q) run();
  pageForm.addEventListener('submit', (e) => { e.preventDefault(); history.replaceState(null, '', `?q=${encodeURIComponent(pin.value)}`); run(); });
  pin.addEventListener('input', run);
}

/* ---------- chapter bar: highlight current section ---------- */
const chapterLinks = [...document.querySelectorAll<HTMLAnchorElement>('.chapters a[href^="#"]')];
const secs = chapterLinks.map((a) => document.getElementById(a.hash.slice(1))).filter(Boolean) as HTMLElement[];
if (secs.length && 'IntersectionObserver' in window) {
  const vis = new Map<string, boolean>();
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => vis.set(en.target.id, en.isIntersecting));
    const cur = secs.find((s) => vis.get(s.id));
    if (!cur) return;
    chapterLinks.forEach((a) => (a.hash === '#' + cur.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  }, { rootMargin: '-15% 0px -70% 0px' });
  secs.forEach((s) => io.observe(s));
}


/* ---------- grouped lists (collapsible groups + jump + deep links) ---------- */
document.querySelectorAll<HTMLElement>('[data-grouped]').forEach((wrap) => {
  const gnorm = (s: string) => s.toLowerCase().replace(/^g-/, '').replace(/^county-/, '').replace(/\s+county$/, '').replace(/[^a-z0-9]+/g, '');
  const filters = wrap.querySelector<HTMLElement>('.filters')!;
  filters.hidden = false;
  const q = filters.querySelector<HTMLInputElement>('input[type="search"]')!;
  const selects = [...filters.querySelectorAll<HTMLSelectElement>('select')];
  const gfKey = wrap.dataset.groupFacet!;
  const groups = [...wrap.querySelectorAll<HTMLDetailsElement>('details.grp')];
  const rowsOf = (g: HTMLElement) => [...g.querySelectorAll<HTMLTableRowElement>('tbody tr')];
  const allRows = groups.flatMap(rowsOf);
  const countEl = wrap.querySelector<HTMLElement>('[data-count]')!;
  const empty = wrap.querySelector<HTMLElement>('.grp-empty')!;
  const noun = wrap.dataset.noun!, gnoun = wrap.dataset.groupNoun!;
  const jump = wrap.querySelector<HTMLSelectElement>('[data-jump]')!;
  // options for each facet
  selects.forEach((sel) => {
    const key = sel.dataset.facet!;
    const vals = key === gfKey ? groups.map((g) => rowsOf(g)[0]?.dataset[key] ?? '').filter(Boolean) : [...new Set(allRows.map((r) => r.dataset[key] ?? '').filter(Boolean))].sort(naturalCompare);
    vals.forEach((v) => sel.add(new Option(v, v)));
  });
  const setSel = (sel: HTMLSelectElement, raw: string | null) => {
    if (!raw) return;
    const n = gnorm(raw);
    const o = [...sel.options].find((x) => x.value && gnorm(x.value) === n);
    if (o) sel.value = o.value;
  };
  const params = new URLSearchParams(location.search);
  selects.forEach((sel) => setSel(sel, params.get(sel.dataset.facet!)));
  if (params.get('q')) q.value = params.get('q')!;
  const hashKey = location.hash.length > 1 ? gnorm(decodeURIComponent(location.hash.slice(1))) : '';
  const autoOpened = new Set<HTMLDetailsElement>();
  const apply = (opts: { fromHash?: string } = {}) => {
    const text = q.value.trim().toLowerCase();
    const sels = selects.filter((s) => s.value);
    const active = !!text || sels.length > 0;
    let shown = 0, gshown = 0;
    groups.forEach((g) => {
      let n = 0;
      rowsOf(g).forEach((r) => {
        const ok = (!text || (r.dataset.text ?? r.textContent ?? '').toLowerCase().includes(text)) && sels.every((s) => r.dataset[s.dataset.facet!] === s.value);
        r.hidden = !ok; if (ok) n++;
      });
      g.hidden = active && n === 0;
      const stat = g.querySelector<HTMLElement>('.grp__stat')!;
      stat.textContent = active ? `${n} of ${g.dataset.total} match` : stat.dataset.stat!;
      if (n) { shown += n; gshown++; }
      // auto-expand while searching, or when a single group is chosen; undo our own expansion when the filter clears
      const want = (!!text && n > 0) || (!!sels.find((s) => s.dataset.facet === gfKey) && n > 0);
      if (want && !g.open) { g.open = true; autoOpened.add(g); }
      else if (!want && autoOpened.has(g)) { g.open = false; autoOpened.delete(g); }
    });
    countEl.textContent = active ? `${shown.toLocaleString('en-US')} ${shown === 1 ? 'match' : 'matches'} in ${gshown} ${gshown === 1 ? gnoun.replace(/ies$/, "y").replace(/s$/, "") : gnoun}` : `${allRows.length.toLocaleString('en-US')} ${noun} in ${groups.length} ${gnoun}`;
    empty.hidden = shown > 0;
    if (!opts.fromHash) {
      const p = new URLSearchParams(location.search);
      selects.forEach((s) => (s.value ? p.set(s.dataset.facet!, gnorm(s.dataset.facet === gfKey ? s.value : s.value) || s.value) : p.delete(s.dataset.facet!)));
      text ? p.set('q', text) : p.delete('q');
      const qs = p.toString();
      history.replaceState(null, '', qs ? `?${qs}${location.hash}` : location.pathname + location.hash);
    }
  };
  const openGroup = (id: string) => {
    const g = groups.find((x) => x.id === id) ?? groups.find((x) => x.dataset.key === gnorm(id));
    if (!g) return;
    if (g.hidden) { selects.forEach((s) => { if (s.dataset.facet === gfKey) s.value = ''; }); apply(); }
    g.open = true;
    g.scrollIntoView({ block: 'start' });
    g.querySelector('summary')?.focus({ preventScroll: true });
    jump.value = g.id;
  };
  q.addEventListener('input', () => apply());
  selects.forEach((s) => s.addEventListener('change', () => apply()));
  jump.addEventListener('change', () => { if (jump.value) { history.replaceState(null, '', `#${jump.value}`); openGroup(jump.value); } });
  wrap.querySelectorAll<HTMLAnchorElement>('.jump__az a').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); history.replaceState(null, '', a.hash); openGroup(a.hash.slice(1)); }));
  wrap.querySelector('[data-expand]')?.addEventListener('click', () => groups.forEach((g) => { if (!g.hidden) g.open = true; }));
  wrap.querySelector('[data-collapse]')?.addEventListener('click', () => groups.forEach((g) => (g.open = false)));
  filters.querySelector('[data-reset]')?.addEventListener('click', () => { q.value = ''; selects.forEach((s) => (s.value = '')); apply(); });
  filters.querySelector('[data-csv-btn]')?.addEventListener('click', () => {
    const cell = (c: HTMLElement) => `"${(c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim().replace(/"/g, '""')}"`;
    const heads = [...groups[0].querySelectorAll('thead th')] as HTMLElement[];
    const gl = selects.find((s) => s.dataset.facet === gfKey)?.closest('label')?.firstChild?.textContent ?? 'Group';
    const body: string[] = [];
    groups.forEach((g) => rowsOf(g).filter((r) => !r.hidden).forEach((r) => body.push([`"${(r.dataset[gfKey] ?? '').replace(/"/g, '""')}"`, ...[...r.cells].map(cell)].join(','))));
    const blob = new Blob(['\ufeff' + [[`"${gl}"`, ...heads.map(cell)].join(','), ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    const qs = new URLSearchParams(location.search).toString().replace(/[^a-z0-9=&+-]+/gi, '').replace(/[=&]/g, '-');
    a.download = `${wrap.dataset.csv}${qs ? '-' + qs : ''}.csv`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  apply({ fromHash: '' });
  if (hashKey) openGroup(groups.find((g) => g.dataset.key === hashKey)?.id ?? '');
  window.addEventListener('hashchange', () => { if (location.hash.length > 1) openGroup(decodeURIComponent(location.hash.slice(1))); });
});

/* ---------- sortable + filterable tables ---------- */
document.querySelectorAll<HTMLElement>('[data-table]').forEach((wrap) => {
  const table = wrap.querySelector('table')!;
  const tbody = table.tBodies[0];
  let rows = [...tbody.rows];
  const filters = wrap.querySelector<HTMLElement>('.filters');
  const countEl = wrap.querySelector('[data-count]');
  if (filters) filters.hidden = false;
  const q = filters?.querySelector<HTMLInputElement>('input[type="search"]');
  const selects = [...(filters?.querySelectorAll<HTMLSelectElement>('select') ?? [])];
  // fill select options from row data (re-run after the rest of a chunked table loads)
  const fillSelects = () => selects.forEach((s) => {
    const key = s.dataset.facet!, keep = s.value;
    while (s.options.length > 1) s.remove(1);
    const vals = [...new Set(rows.map((r) => r.dataset[key] ?? '').filter(Boolean))];
    vals.sort(naturalCompare);
    vals.forEach((v) => s.add(new Option(v, v)));
    s.value = keep;
  });
  fillSelects();
  // chunked tables (People roster): the first page is in the HTML; the full set loads on first use of a control
  let restP: Promise<void> | null = null;
  const pager = wrap.querySelector<HTMLElement>('[data-pager]');
  const ensureAll = () => (restP ??= (async () => {
    const src = wrap.dataset.rest;
    if (!src) return;
    if (countEl) countEl.textContent = 'Loading all rows…';
    const doc = new DOMParser().parseFromString(await (await fetch(src)).text(), 'text/html');
    const all = [...doc.querySelectorAll<HTMLTableRowElement>('tbody tr')].map((r) => document.importNode(r, true));
    if (all.length) { tbody.replaceChildren(...all); rows = all; }
    if (pager) pager.hidden = true;
    fillSelects();
    const p = new URLSearchParams(location.search);
    selects.forEach((s) => { const v = p.get(s.dataset.facet!); if (v) s.value = v; });
  })());
  // restore from URL
  const params = new URLSearchParams(location.search);
  selects.forEach((s) => { const v = params.get(s.dataset.facet!); if (v) s.value = v; });
  if (q && params.get('q')) q.value = params.get('q')!;
  const apply = () => {
    const text = (q?.value ?? '').trim().toLowerCase();
    let shown = 0;
    rows.forEach((r) => {
      const ok = (!text || (r.dataset.text ?? r.textContent ?? '').toLowerCase().includes(text)) &&
        selects.every((s) => !s.value || r.dataset[s.dataset.facet!] === s.value);
      r.hidden = !ok; if (ok) shown++;
    });
    if (countEl) countEl.textContent = `${shown.toLocaleString('en-US')} of ${rows.length.toLocaleString('en-US')} shown`;
    const p = new URLSearchParams(location.search);
    selects.forEach((s) => (s.value ? p.set(s.dataset.facet!, s.value) : p.delete(s.dataset.facet!)));
    text ? p.set('q', text) : p.delete('q');
    const qs = p.toString();
    history.replaceState(null, '', qs ? `?${qs}${location.hash}` : location.pathname + location.hash);
  };
  const applyAll = () => (wrap.dataset.rest ? ensureAll().then(apply) : apply());
  q?.addEventListener('input', applyAll);
  selects.forEach((s) => s.addEventListener('change', applyAll));
  if (wrap.dataset.rest) {
    [q, ...selects].forEach((el) => el?.addEventListener('focus', () => { ensureAll(); }, { once: true }));
    wrap.querySelector('[data-load-all]')?.addEventListener('click', (e) => { e.preventDefault(); ensureAll().then(apply); });
    if ([...new URLSearchParams(location.search).keys()].length) ensureAll().then(apply);
  }
  // CSV of the currently visible (filtered) rows
  filters?.querySelector<HTMLButtonElement>('[data-csv]')?.addEventListener('click', async (e) => {
    await (wrap.dataset.rest ? ensureAll() : Promise.resolve());
    const name = (e.currentTarget as HTMLElement).dataset.csv || 'table';
    const cell = (c: HTMLTableCellElement) => `"${(c.innerText || c.textContent || '').replace(/\s+/g, ' ').trim().replace(/"/g, '""')}"`;
    const head = [...table.tHead!.rows[0].cells].map(cell).join(',');
    const body = [...tbody.rows].filter((r) => !r.hidden).map((r) => [...r.cells].map(cell).join(','));
    const blob = new Blob(['\ufeff' + [head, ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const qs = new URLSearchParams(location.search).toString().replace(/[^a-z0-9=&+-]+/gi, '').replace(/[=&]/g, '-');
    a.download = `${name}${qs ? '-' + qs : ''}.csv`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  filters?.querySelector('[data-reset]')?.addEventListener('click', async () => { if (wrap.dataset.rest) await ensureAll(); if (q) q.value = ''; selects.forEach((s) => (s.value = '')); apply(); });
  apply();

  // sorting
  [...table.tHead!.rows[0].cells].forEach((th, col) => {
    if (th.dataset.nosort !== undefined) return;
    const label = th.textContent ?? '';
    th.textContent = '';
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'sort'; btn.textContent = label;
    th.appendChild(btn);
    th.setAttribute('aria-sort', 'none');
    btn.addEventListener('click', async () => {
      if (wrap.dataset.rest) await ensureAll();
      const dir = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
      [...table.tHead!.rows[0].cells].forEach((c) => c.hasAttribute('aria-sort') && c.setAttribute('aria-sort', 'none'));
      th.setAttribute('aria-sort', dir);
      const key = (r: HTMLTableRowElement) => r.cells[col]?.dataset.sort ?? r.cells[col]?.textContent?.trim() ?? '';
      const sorted = [...tbody.rows].sort((a, b) => {
        const x = key(a), y = key(b);
        const nx = Number(x), ny = Number(y);
        const c = x === '' ? 1 : y === '' ? -1 : !isNaN(nx) && !isNaN(ny) ? nx - ny : naturalKey(x).localeCompare(naturalKey(y), 'en', { numeric: true });
        return dir === 'ascending' ? c : -c;
      });
      tbody.append(...sorted);
    });
  });
});
import './find';
