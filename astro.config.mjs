// @ts-check
import { defineConfig } from 'astro/config';

// GitHub Pages: https://lasermantics.github.io/idaho-gop-wiki-demo/
// Override with SITE_URL / BASE_PATH env vars (e.g. BASE_PATH=/ for a custom domain).
const site = process.env.SITE_URL ?? 'https://lasermantics.github.io';
let base = process.env.BASE_PATH ?? '/idaho-gop-wiki-demo/';
if (!base.startsWith('/')) base = '/' + base;
if (!base.endsWith('/')) base = base + '/';

export default defineConfig({
  site,
  base,
  output: 'static',
  trailingSlash: 'always',
  outDir: './site-output', // rebuildable output; not a reserved folder name
  build: { format: 'directory', assets: '_assets' },
  compressHTML: true,
  devToolbar: { enabled: false },
});
