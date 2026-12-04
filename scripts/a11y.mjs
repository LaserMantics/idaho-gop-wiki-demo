// axe-core WCAG 2.1 A/AA scan of key pages on the running preview.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
const BASE = process.env.PREVIEW_URL || 'http://127.0.0.1:4329/idaho-gop-wiki-demo/';
const paths = ['', 'people/dorothy-moon/', 'people/brian-lenney/', 'people/ben-g-fuhriman/', 'elected/', 'people/ben-fuhriman/', 'people/mike-moyle/', 'counties/county-ada/', 'regions/region-5/', 'districts/ld-21/',
  'organizations/idaho-republican-party/', 'disputes/tirino-executive-director-dismissal-2025/', 'people/', 'search/?q=ada', 'index/', 'precincts/precinct-ada-1001/'];
const browser = await chromium.launch();
let total = 0;
for (const w of [1440, 390]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
  const page = await ctx.newPage();
  for (const p of paths) {
    await page.goto(BASE + p, { waitUntil: 'networkidle' });
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    total += r.violations.length;
    console.log(`${w}px ${p || '/'}: ${r.violations.length} violations${r.violations.map((v) => `\n   - ${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.target.join(' ')}`).join('')}`);
  }
  await ctx.close();
}
await browser.close();
process.exit(total ? 1 : 0);
