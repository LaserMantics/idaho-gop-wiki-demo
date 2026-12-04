// Build-time photo step. The contract's person.photo.file is a file name in the
// org photos folder (not in the data). Resize the ones that are referenced into
// public/photos/ (rebuildable). Missing files are skipped: pages fall back to a monogram.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const DATA = path.resolve(ROOT, process.env.WIKI_DATA_DIR || (process.env.WIKI_DATA === 'sample' ? '../contract/sample' : '../backend/data/site'));
const SRC = path.resolve(process.env.WIKI_PHOTOS_DIR || '/workspace/idaho-gop-org/photos');
const OUT = path.resolve(ROOT, 'public/photos');
fs.mkdirSync(OUT, { recursive: true });
const dir = path.join(DATA, 'person');
let made = 0, kept = 0, missing = [];
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
  const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const file = p.photo?.file;
  if (!file) continue;
  const src = path.join(SRC, file);
  const out = path.join(OUT, file.replace(/\.[a-z0-9]+$/i, '.jpg'));
  if (!fs.existsSync(src)) { missing.push(file); continue; }
  if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(src).mtimeMs) { kept++; continue; }
  try {
    await sharp(src).rotate().resize({ width: 440, height: 616, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 76, progressive: true, mozjpeg: true }).toFile(out);
    made++;
  } catch (e) { missing.push(`${file} (${e.message})`); }
}
console.log(`[photos] ${made} resized, ${kept} up to date, ${missing.length} missing -> monogram fallback${missing.length ? ': ' + missing.slice(0, 8).join(', ') + (missing.length > 8 ? ', …' : '') : ''}`);
