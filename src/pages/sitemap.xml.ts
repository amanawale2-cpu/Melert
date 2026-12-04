import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { getIndexablePosts, lastModified, postUrl } from '../lib/posts';
import { absoluteUrl } from '../lib/site';

/**
 * Sitemap with accurate <lastmod>. Only published, indexable URLs are listed:
 * drafts, scheduled posts, tag archives, search and empty archives are left out.
 */
export const GET: APIRoute = async () => {
  const posts = await getIndexablePosts();
  const [categories, authors] = await Promise.all([getCollection('categories'), getCollection('authors')]);
  const newest = posts[0] ? lastModified(posts[0]) : undefined;

  const urls: { loc: string; lastmod?: Date }[] = [
    { loc: absoluteUrl('/') },
    { loc: absoluteUrl('/diabetes') },
    { loc: absoluteUrl('/cholesterol') },
    { loc: absoluteUrl('/high-blood-pressure') },
    { loc: absoluteUrl('/privacy') },
    { loc: absoluteUrl('/blog'), lastmod: newest },
    ...posts.map((p) => ({ loc: absoluteUrl(postUrl(p)), lastmod: lastModified(p) })),
    ...categories
      .map((c) => ({ c, list: posts.filter((p) => p.data.category.id === c.id) }))
      .filter(({ list }) => list.length > 0)
      .map(({ c, list }) => ({ loc: absoluteUrl(`/blog/category/${c.id}`), lastmod: lastModified(list[0]) })),
    ...authors
      .filter((a) => posts.some((p) => p.data.author.id === a.id || p.data.reviewer?.id === a.id))
      .map((a) => ({ loc: absoluteUrl(`/blog/author/${a.id}`) })),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod.toISOString()}</lastmod>` : ''}</url>`).join('\n')}
</urlset>`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
