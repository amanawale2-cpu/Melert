#!/usr/bin/env node
/**
 * SEO check for every blog post, using the same rules as the CMS SEO panel.
 *
 *   npm run seo:check              check all posts
 *   npm run seo:check -- --strict  also fail on drafts
 *   npm run seo:check -- file.md   check specific files
 *
 * Exits with code 1 when a published (non-draft) post has a "fail" result,
 * so CI blocks merges that would publish a post with critical SEO problems.
 * Writes a Markdown report to $GITHUB_STEP_SUMMARY when run in GitHub Actions.
 */
import { readFileSync, readdirSync, appendFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import matter from 'gray-matter';
import { analyzePost } from '../public/admin/seo-rules.js';

const root = new URL('..', import.meta.url).pathname;
const blogDir = join(root, 'src/content/blog');
const args = process.argv.slice(2);
const strict = args.includes('--strict');
const files = args.filter((a) => a.endsWith('.md'));
const targets = files.length ? files.map((f) => (f.startsWith('/') ? f : join(root, f))) : readdirSync(blogDir).filter((f) => f.endsWith('.md')).map((f) => join(blogDir, f));

const categories = Object.fromEntries(
  readdirSync(join(root, 'src/content/categories'))
    .filter((f) => f.endsWith('.json'))
    .map((f) => [basename(f, '.json'), JSON.parse(readFileSync(join(root, 'src/content/categories', f), 'utf8'))]),
);

// Pages available for internal-link suggestions.
const pages = [
  { title: 'Diabetes meal guidance', url: '/diabetes', keywords: ['diabetes', 'blood sugar'] },
  { title: 'Cholesterol meal guidance', url: '/cholesterol', keywords: ['cholesterol'] },
  { title: 'High blood pressure meal guidance', url: '/high-blood-pressure', keywords: ['blood pressure', 'sodium'] },
];
const posts = targets.filter(existsSync).map((file) => {
  const { data, content } = matter(readFileSync(file, 'utf8'));
  return { file, data, content, slug: data.slug || basename(file, '.md') };
});
for (const p of posts) pages.push({ title: p.data.title, url: `/blog/${p.slug}`, keywords: [p.data.focusKeyword, ...(p.data.tags || [])].filter(Boolean) });

let failed = 0;
const summary = ['## SEO check', '', '| Post | Score | Fix | Improve | Status |', '|---|---|---|---|---|'];
const details = [];
const icon = { fail: '✕', warn: '!', pass: '✓' };

for (const p of posts) {
  const healthTopic = !!categories[p.data.category]?.healthTopic;
  const r = analyzePost({ ...p.data, slug: p.slug, body: p.content }, { pages, healthTopic });
  const isDraft = p.data.draft === true;
  const blocking = r.counts.fail > 0 && (!isDraft || strict);
  if (blocking) failed += 1;
  const status = blocking ? '❌ blocking' : r.counts.fail ? '⚠️ draft' : '✅';
  summary.push(`| ${p.data.title || p.slug}${isDraft ? ' _(draft)_' : ''} | ${r.score} | ${r.counts.fail} | ${r.counts.warn} | ${status} |`);

  console.log(`\n${blocking ? '✕' : '✓'} ${p.data.title || p.slug}  [score ${r.score}]${isDraft ? ' (draft)' : ''}`);
  const issues = r.checks.filter((c) => c.status !== 'pass').sort((a, b) => (a.status === 'fail' ? -1 : 1));
  for (const c of issues) console.log(`   ${icon[c.status]} [${c.group}] ${c.message}${c.fix ? `\n       → ${c.fix}` : ''}`);
  if (issues.length) {
    details.push(`\n### ${p.data.title || p.slug}\n`);
    for (const c of issues) details.push(`- ${c.status === 'fail' ? '❌' : '⚠️'} **${c.group}:** ${c.message}${c.fix ? ` _${c.fix}_` : ''}`);
  }
}

if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, [...summary, ...details, ''].join('\n'));
console.log(`\n${posts.length} post(s) checked, ${failed} with blocking issues.`);
process.exit(failed ? 1 : 0);
