#!/usr/bin/env node
/**
 * Used by the scheduled-publish workflow. Prints the posts whose publish time
 * fell inside the last WINDOW_MINUTES (default 70) and exits 0 if there are any,
 * 1 if there are none, so the workflow only triggers a rebuild when needed.
 * Dependency-free so the hourly job runs without `npm ci`.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = new URL('../src/content/blog/', import.meta.url).pathname;
const windowMs = Number(process.env.WINDOW_MINUTES || 70) * 60_000;
const now = Date.now();

/** Reads the two top-level fields we need from YAML front matter. */
function frontmatter(src) {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(src)?.[1] ?? '';
  const field = (name) => new RegExp(`^${name}:\\s*['"]?([^'"\\r\\n]*)['"]?\\s*$`, 'm').exec(block)?.[1]?.trim();
  return { publishDate: field('publishDate'), draft: field('draft') === 'true' };
}

const due = readdirSync(dir)
  .filter((f) => f.endsWith('.md'))
  .map((f) => ({ f, data: frontmatter(readFileSync(join(dir, f), 'utf8')) }))
  .filter(({ data }) => data.draft !== true && data.publishDate)
  .filter(({ data }) => {
    const t = new Date(data.publishDate).getTime();
    return t <= now && t > now - windowMs;
  });

for (const { f, data } of due) console.log(`due: ${f} (${new Date(data.publishDate).toISOString()})`);
if (!due.length) console.log('No scheduled posts became due in this window.');
process.exit(due.length ? 0 : 1);
