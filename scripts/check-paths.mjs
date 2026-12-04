// Fails if any built HTML/CSS/JS has a root-absolute path that ignores the base (e.g. href="/people/").
import fs from 'node:fs';
import path from 'node:path';
const OUT = 'site-output';
const base = (process.env.BASE_PATH ?? '/idaho-gop-wiki-demo/').replace(/\/?$/, '/');
const bad = [];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
  const p = path.join(d, e.name);
  if (e.isDirectory()) return walk(p);
  if (!/\.(html|css|js|json)$/.test(e.name)) return;
  const s = fs.readFileSync(p, 'utf8');
  const re = /(?:href|src|action|content)="(\/[^"]*)"|url\((\/[^)]*)\)/g;
  let m;
  while ((m = re.exec(s))) {
    const v = m[1] ?? m[2];
    if (v.startsWith('//')) continue;
    if (!v.startsWith(base)) bad.push(`${p}: ${v}`);
  }
});
walk(OUT);
if (base !== '/' && bad.length) { console.error(`${bad.length} root-absolute paths outside ${base}:\n` + bad.slice(0, 30).join('\n')); process.exit(1); }
console.log(`[paths] OK: no root-absolute paths outside ${base}`);
