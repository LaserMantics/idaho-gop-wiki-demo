// Recent changes (contract 0.3: changes.json = page 1, changes/page-N.json older; manifest.changes).
import fs from 'node:fs';
import path from 'node:path';
import { db, DATA_DIR } from './data';
import type { ChangeEntry } from './types';
export function changePages(): { page: number; pages: number; total: number; changes: ChangeEntry[] }[] {
  const mc = (db().manifest as unknown as { changes?: { file: string; pages: number; total: number } }).changes;
  if (!mc) return [];
  const out = [];
  for (let n = 1; n <= mc.pages; n++) {
    const f = path.join(DATA_DIR, n === 1 ? mc.file : `changes/page-${n}.json`);
    if (!fs.existsSync(f)) break;
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    out.push({ page: n, pages: mc.pages, total: mc.total, changes: j.changes as ChangeEntry[] });
  }
  return out;
}
