import type { APIRoute } from 'astro';
import { getIndexablePosts, lastModified, postUrl } from '../lib/posts';
import { SITE, absoluteUrl } from '../lib/site';

/** JSON Feed 1.1: a portable, full-content export of every published post. */
export const GET: APIRoute = async () => {
  const posts = await getIndexablePosts();
  const feed = {
    version: 'https://jsonfeed.org/version/1.1',
    title: `${SITE.siteName} Journal`,
    home_page_url: absoluteUrl('/blog'),
    feed_url: absoluteUrl('/feed.json'),
    language: 'en-US',
    items: posts.map((p) => ({
      id: absoluteUrl(postUrl(p)),
      url: absoluteUrl(postUrl(p)),
      title: p.data.title,
      summary: p.data.description,
      content_text: p.body ?? '',
      date_published: p.data.publishDate.toISOString(),
      date_modified: lastModified(p).toISOString(),
      tags: p.data.tags,
    })),
  };
  return new Response(JSON.stringify(feed, null, 2), { headers: { 'Content-Type': 'application/feed+json; charset=utf-8' } });
};
