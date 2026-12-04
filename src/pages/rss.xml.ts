import rss from '@astrojs/rss';
import type { APIRoute } from 'astro';
import { getIndexablePosts, postUrl } from '../lib/posts';
import { SITE } from '../lib/site';

export const GET: APIRoute = async (context) => {
  const posts = await getIndexablePosts();
  return rss({
    title: `${SITE.siteName} Journal`,
    description: 'Practical articles about meal decisions, food patterns, and personalized wellness guidance.',
    site: context.site!,
    items: posts.map((p) => ({
      title: p.data.title,
      description: p.data.description,
      link: postUrl(p),
      pubDate: p.data.publishDate,
      categories: [p.data.category.id, ...p.data.tags],
    })),
    customData: '<language>en-us</language>',
  });
};
