// Build-time photo step (contract 0.3): person.photo.path is relative to the data folder
// (manifest.photo_base, e.g. photos/dorothy-moon.jpg; 480 px JPEGs made by the back end).
// Copy the referenced files into public/ at the same relative path (rebuildable). Missing files -> monogram fallback.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA = path.resolve(ROOT, process.env.WIKI_DATA_DIR || (process.env.WIKI_DATA === 'sample' ? '../contract/sample' : '../backend/data/site'));
const OUT = path.resolve(ROOT, 'public');
fs.rmSync(path.join(OUT, 'photos'), { recursive: true, force: true });
const dir = path.join(DATA, 'person');
let copied = 0; const missing = [];
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
  const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const rel = p.photo?.path;
  if (!rel) continue;
  if (rel.includes('..') || path.isAbsolute(rel)) { missing.push(`${rel} (unsafe path)`); continue; }
  const src = path.join(DATA, rel);
  if (!fs.existsSync(src)) { missing.push(rel); continue; }
  fs.mkdirSync(path.dirname(path.join(OUT, rel)), { recursive: true });
  fs.copyFileSync(src, path.join(OUT, rel));
  copied++;
}
console.log(`[photos] ${copied} copied from ${path.relative(ROOT, DATA)}, ${missing.length} missing -> monogram fallback${missing.length ? ': ' + missing.slice(0, 8).join(', ') : ''}`);
