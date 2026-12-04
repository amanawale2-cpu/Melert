#!/usr/bin/env node
/**
 * Data portability: exports every post, author and category to
 *   exports/melert-content-<date>.json   (one JSON file, easy to import elsewhere)
 *   exports/wordpress-<date>.xml         (WordPress WXR, importable via Tools → Import)
 * Markdown source files and images in src/ are already plain, portable files.
 */
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import matter from 'gray-matter';

const root = new URL('..', import.meta.url).pathname;
const read = (dir, ext) => readdirSync(join(root, dir)).filter((f) => f.endsWith(ext));
const settings = JSON.parse(readFileSync(join(root, 'src/data/settings.json'), 'utf8'));

const posts = read('src/content/blog', '.md').map((f) => {
  const { data, content } = matter(readFileSync(join(root, 'src/content/blog', f), 'utf8'));
  const slug = data.slug || basename(f, '.md');
  return { ...data, slug, url: `${settings.siteUrl}/blog/${slug}`, body: content.trim(), file: `src/content/blog/${f}` };
});
const authors = read('src/content/authors', '.json').map((f) => ({ id: basename(f, '.json'), ...JSON.parse(readFileSync(join(root, 'src/content/authors', f), 'utf8')) }));
const categories = read('src/content/categories', '.json').map((f) => ({ id: basename(f, '.json'), ...JSON.parse(readFileSync(join(root, 'src/content/categories', f), 'utf8')) }));

const stamp = new Date().toISOString().slice(0, 10);
mkdirSync(join(root, 'exports'), { recursive: true });
writeFileSync(join(root, `exports/melert-content-${stamp}.json`), JSON.stringify({ exportedAt: new Date().toISOString(), site: settings.siteUrl, posts, authors, categories }, null, 2));

const esc = (s = '') => String(s).replace(/]]>/g, ']]]]><![CDATA[>');
const cdata = (s) => `<![CDATA[${esc(s)}]]>`;
const wxr = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:wp="http://wordpress.org/export/1.2/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:excerpt="http://wordpress.org/export/1.2/excerpt/">
<channel>
<title>${cdata(settings.siteName)}</title><link>${settings.siteUrl}</link><wp:wxr_version>1.2</wp:wxr_version>
${categories.map((c) => `<wp:category><wp:category_nicename>${c.id}</wp:category_nicename><wp:cat_name>${cdata(c.name)}</wp:cat_name></wp:category>`).join('\n')}
${posts
  .map(
    (p) => `<item>
  <title>${cdata(p.title)}</title><link>${p.url}</link>
  <dc:creator>${cdata(authors.find((a) => a.id === p.author)?.name || p.author)}</dc:creator>
  <content:encoded>${cdata(p.body)}</content:encoded><excerpt:encoded>${cdata(p.description)}</excerpt:encoded>
  <wp:post_name>${p.slug}</wp:post_name><wp:post_date>${new Date(p.publishDate).toISOString().replace('T', ' ').slice(0, 19)}</wp:post_date>
  <wp:status>${p.draft ? 'draft' : 'publish'}</wp:status><wp:post_type>post</wp:post_type>
  <category domain="category" nicename="${p.category}">${cdata(categories.find((c) => c.id === p.category)?.name || p.category)}</category>
  ${(p.tags || []).map((t) => `<category domain="post_tag" nicename="${t.toLowerCase().replace(/[^a-z0-9]+/g, '-')}">${cdata(t)}</category>`).join('')}
</item>`,
  )
  .join('\n')}
</channel></rss>`;
writeFileSync(join(root, `exports/wordpress-${stamp}.xml`), wxr);
console.log(`Exported ${posts.length} posts, ${authors.length} authors, ${categories.length} categories to exports/`);
