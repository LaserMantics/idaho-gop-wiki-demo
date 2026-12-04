// Screenshots of the running preview (npm run preview). JPGs < 300 KB into shots/.
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.PREVIEW_URL || 'http://127.0.0.1:4329/idaho-gop-wiki-demo/';
const pages = [
  ['home', ''], ['person', 'people/dorothy-moon/'], ['person-map', 'people/brian-lenney/'], ['county', 'counties/county-ada/'],
  ['person-merged', 'people/ben-g-fuhriman/'], ['elected', 'elected/?status=Current'], ['district', 'districts/ld-16/'], ['region', 'regions/region-3/'], ['changes', 'changes/'],
  ['people-list', 'people/?region=Region+V'], ['dispute', 'disputes/tirino-executive-director-dismissal-2025/'],
];
const vps = { desktop: { width: 1440, height: 960, deviceScaleFactor: 1 }, mobile: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } };
const browser = await chromium.launch();
fs.mkdirSync('shots', { recursive: true });
for (const [vname, vp] of Object.entries(vps)) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor, isMobile: vp.isMobile, hasTouch: vp.hasTouch });
  const page = await ctx.newPage();
  for (const [name, path] of pages) {
    await page.goto(BASE + path, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    let q = 72, file = `shots/${name}-${vname}.jpg`;
    for (;;) {
      await page.screenshot({ path: file, type: 'jpeg', quality: q, fullPage: false });
      if (fs.statSync(file).size < 300 * 1024 || q <= 35) break;
      q -= 8;
    }
    console.log(file, Math.round(fs.statSync(file).size / 1024) + 'KB', 'q' + q);
  }
  if (vname === 'mobile') {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.click('[data-menu]');
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'shots/drawer-mobile.jpg', type: 'jpeg', quality: 70 });
    console.log('shots/drawer-mobile.jpg', Math.round(fs.statSync('shots/drawer-mobile.jpg').size / 1024) + 'KB');
  } else {
    await page.goto(BASE + 'people/dorothy-moon/', { waitUntil: 'networkidle' });
    await page.keyboard.press('Control+k');
    await page.keyboard.type('ada');
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'shots/search-desktop.jpg', type: 'jpeg', quality: 70 });
    console.log('shots/search-desktop.jpg', Math.round(fs.statSync('shots/search-desktop.jpg').size / 1024) + 'KB');
  }
  await ctx.close();
}
await browser.close();
