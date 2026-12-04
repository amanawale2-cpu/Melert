// @ts-check
import { readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';

/**
 * Redirects are edited in the CMS (Settings → Redirects) and stored in
 * src/data/redirects.json. Every commit triggers a Vercel build, and the
 * Vercel adapter turns these into real 301/302 responses at the edge.
 */
const redirectData = JSON.parse(readFileSync(new URL('./src/data/redirects.json', import.meta.url), 'utf8'));

/** @type {Record<string, { status: 301 | 302 | 307 | 308; destination: string }>} */
const redirects = {};
for (const rule of redirectData.redirects ?? []) {
  if (!rule?.from || !rule?.to) continue;
  const from = rule.from.startsWith('/') ? rule.from : `/${rule.from}`;
  redirects[from] = { status: rule.permanent === false ? 302 : 301, destination: rule.to };
}

export default defineConfig({
  site: 'https://melert.net',
  trailingSlash: 'never',
  adapter: vercel(),
  redirects,
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
  image: {
    // Responsive srcset + modern formats for every optimized image.
    layout: 'constrained',
  },
  markdown: {
    shikiConfig: { theme: 'github-light', wrap: true },
  },
});
