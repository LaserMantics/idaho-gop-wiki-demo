// axe-core WCAG 2.1 A/AA scan of /lookup/ on the running preview: empty state, a result, and the error states.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
const BASE = process.env.PREVIEW_URL || 'http://127.0.0.1:4329/idaho-gop-wiki-demo/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
let total = 0;
for (const w of [1440, 390]) {
  const page = await (await browser.newContext({ viewport: { width: w, height: 900 } })).newPage();
  for (const [label, addr, wait] of [['empty', null, null], ['result (vacant precinct)', '5722 S Hollyhock Pl, Boise, ID 83716', '[data-lk-results]:not([hidden])'],
      ['Canyon result', '411 3rd St S, Nampa, ID 83651', '[data-lk-results]:not([hidden])'], ['error: not found', 'zzzz qqqq nowhere road, ID', '[data-lk-error]:not([hidden])']]) {
    await page.goto(BASE + 'lookup/', { waitUntil: 'networkidle' });
    if (addr) { await page.fill('[data-lk-q]', addr); await page.click('[data-lk-go]'); await page.waitForSelector(wait, { timeout: 30000 }); await page.waitForTimeout(800); }
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    total += r.violations.length;
    console.log(`${w}px lookup ${label}: ${r.violations.length} violations${r.violations.map((v) => `\n   - ${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]?.target.join(' ')} ${v.nodes[0]?.failureSummary?.split('\n')[1] ?? ''}`).join('')}`);
  }
}
await browser.close();
process.exit(total ? 1 : 0);
