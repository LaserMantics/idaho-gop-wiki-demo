// Wrap-up evidence: search top-3, no-JS roster, presets/CSV, plus search-typo / find-officials / county-legislators shots.
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.PREVIEW_URL || 'http://127.0.0.1:4329/idaho-gop-wiki-demo/';
const vps = { desktop: { viewport: { width: 1440, height: 960 } }, mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } };
const browser = await chromium.launch();
const shot = async (page, file) => { let q = 72; for (;;) { await page.screenshot({ path: file, type: 'jpeg', quality: q }); if (fs.statSync(file).size < 300 * 1024 || q <= 35) break; q -= 8; } console.log(file, Math.round(fs.statSync(file).size / 1024) + 'KB'); };
const top3 = async (page, q) => {
  await page.goto(BASE + 'search/?q=' + encodeURIComponent(q), { waitUntil: 'networkidle' });
  await page.waitForSelector('#page-results li', { timeout: 8000 }).catch(() => {});
  return page.$$eval('#page-results li', (ls) => ls.slice(0, 3).map((l) => l.querySelector('a')?.textContent?.trim().replace(/\s+/g, ' ')));
};
for (const [v, opt] of Object.entries(vps)) {
  const ctx = await browser.newContext(opt); const page = await ctx.newPage();
  if (v === 'desktop') for (const q of ['Leney', 'Dorathy', 'Mooon', 'Moon']) console.log('SEARCH', q, JSON.stringify(await top3(page, q)));
  await top3(page, 'Dorathy'); await page.evaluate(() => document.fonts.ready); await shot(page, `shots/search-typo-${v}.jpg`);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  const sel = page.locator('[data-find-county]'); await sel.scrollIntoViewIfNeeded(); await sel.focus();
  await sel.selectOption({ label: 'Ada County' }); await page.waitForSelector('[data-find-precinct]:not([disabled])');
  await page.locator('[data-find-precinct]').selectOption({ index: 1 }); await page.waitForTimeout(300);
  console.log('FIND', (await page.locator('[data-find-out]').innerText()).slice(0, 160).replace(/\s+/g, ' '));
  await page.locator('.find').evaluate((e) => e.scrollIntoView({ block: 'start' })); await shot(page, `shots/find-officials-${v}.jpg`);
  await page.goto(BASE + 'counties/county-ada/', { waitUntil: 'networkidle' });
  await page.evaluate(() => window.scrollTo(0, document.querySelector('#districts').getBoundingClientRect().top + window.scrollY - 110)); await page.waitForTimeout(600);
  await shot(page, `shots/county-legislators-${v}.jpg`);
  if (v === 'desktop') {
    for (const pr of await page.goto(BASE + 'people/', { waitUntil: 'networkidle' }).then(() => page.$$eval('[data-preset], .presets a, .presets button', (b) => b.map((x) => x.textContent.trim()))) ) console.log('PRESET', pr);
    console.log('CSV buttons', await page.locator('[data-csv]').count());
  }
  await ctx.close();
}
const nojs = await browser.newContext({ javaScriptEnabled: false }); const p = await nojs.newPage();
await p.goto(BASE + 'people/page/2/'); console.log('NOJS people/page/2 rows', await p.locator('tbody tr').count(), 'pager links', await p.locator('.pager a').count());
await browser.close();
