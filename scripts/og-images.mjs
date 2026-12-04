// Build-time Open Graph cards (1200x630 JPG, one per page type) in the Spine style.
// Renders an HTML card with the site's own fonts and terrain in headless Chromium (Playwright).
// Run: npm run og (needs `npx playwright install chromium-headless-shell` once). Output: public/og/<type>.jpg
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
const root = process.cwd();
const font = (f) => 'data:font/woff2;base64,' + fs.readFileSync(path.join(root, 'src/assets/fonts', f)).toString('base64');
const fonts = fs.readdirSync(path.join(root, 'src/assets/fonts'));
const serif = fonts.find((f) => /instrument.*serif.*(regular)?\.woff2$/i.test(f) && !/italic/i.test(f)) ?? fonts.find((f) => /serif/i.test(f));
const serifIt = fonts.find((f) => /instrument.*italic.*\.woff2$/i.test(f)) ?? serif;
const sans = fonts.find((f) => /geist/i.test(f) && /\.woff2$/.test(f));
const terrain = 'data:image/webp;base64,' + fs.readFileSync(path.join(root, 'public/maps/idaho-terrain-600.webp')).toString('base64');
const cards = {
  home: ['Volume one', 'The party, documented.', 'People, committees, districts and the sources behind them.'],
  person: ['Person', 'Profiles with sources', 'Roles, terms, election results and links, each with a source and an as-of date.'],
  county: ['County central committee', 'County pages', 'Officers, precinct seats, legislative districts and legislators on record.'],
  district: ['Legislative district', 'District pages', 'District committee, the counties it covers, and legislators on record.'],
  region: ['Party region', 'Region pages', 'Region officers and member counties.'],
  organization: ['Party & auxiliaries', 'Organizations', 'State party, auxiliaries, clubs and elected bodies.'],
  dispute: ['Disputes', 'Accounts side by side', 'Each account attributed to its source. Not reconciled.'],
  list: ['Directory', 'The Record', 'An independent, sourced directory of the Idaho Republican Party.'],
};
const html = (k, t, d) => `<!doctype html><html><head><style>
@font-face{font-family:IS;src:url(${font(serif)})}@font-face{font-family:ISI;src:url(${font(serifIt)})}@font-face{font-family:G;src:url(${font(sans)})}
*{margin:0;box-sizing:border-box}body{width:1200px;height:630px;display:grid;grid-template-columns:300px 1fr 330px;background:#F7F4EE;color:#1F211C;font-family:G,sans-serif}
.sp{background:#1F211C;color:#F7F4EE;padding:56px 40px;display:flex;flex-direction:column;justify-content:space-between}
.sp b{font:400 54px/1 ISI,serif}.sp i{font-style:normal;font:500 15px/1.4 G;letter-spacing:.18em;text-transform:uppercase;color:#C9D2D8}
.pg{padding:70px 40px 56px 56px;display:flex;flex-direction:column;justify-content:center;gap:22px}
.k{font:600 17px/1 G;letter-spacing:.22em;text-transform:uppercase;color:#8C5A2B}.t{font:400 76px/.98 IS,serif;letter-spacing:-.01em}
.d{font:400 28px/1.35 ISI,serif;color:#3D3E36;max-width:560px}.f{font:500 15px/1.4 G;color:#3D3E36;margin-top:12px;border-top:1px solid rgba(31,33,28,.2);padding-top:14px}
.m{display:flex;align-items:center;justify-content:center;padding:30px 40px 30px 0}.m img{height:560px;width:auto;filter:drop-shadow(0 1px 0 rgba(31,33,28,.25))}
</style></head><body><div class="sp"><b>The Record</b><i>A sourced directory<br>Idaho</i></div>
<div class="pg"><p class="k">${k}</p><p class="t">${t}</p><p class="d">${d}</p><p class="f">lasermantics.github.io/idaho-gop-wiki-demo · Independent; not an official party or state site</p></div>
<div class="m"><img src="${terrain}" alt=""></div></body></html>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
fs.mkdirSync('public/og', { recursive: true });
for (const [type, [k, t, d]] of Object.entries(cards)) {
  await page.setContent(html(k, t, d), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot({ type: 'png' });
  await sharp(png).jpeg({ quality: 78, mozjpeg: true }).toFile(`public/og/${type}.jpg`);
  console.log(`[og] public/og/${type}.jpg ${Math.round(fs.statSync(`public/og/${type}.jpg`).size / 1024)} KB`);
}
await browser.close();
