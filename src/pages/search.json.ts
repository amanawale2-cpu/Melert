import type { APIRoute } from 'astro';
import { getEntry } from 'astro:content';
import { getIndexablePosts, postUrl } from '../lib/posts';

/**
 * Search index for /blog/search, also used by the CMS SEO panel to suggest
 * internal links. Small and static: rebuilt on every deploy.
 */
const STATIC_PAGES = [
  { title: 'Diabetes meal guidance', url: '/diabetes', description: 'Food guidance for diabetes with Melert.', keywords: ['diabetes', 'blood sugar', 'sugar spike', 'glucose'] },
  { title: 'Cholesterol meal guidance', url: '/cholesterol', description: 'Food guidance for cholesterol goals.', keywords: ['cholesterol', 'heart health', 'saturated fat'] },
  { title: 'High blood pressure meal guidance', url: '/high-blood-pressure', description: 'Food guidance for blood pressure goals.', keywords: ['blood pressure', 'hypertension', 'sodium', 'salt'] },
  { title: 'How Melert works', url: '/#how', description: 'Scan a meal, read the signals, choose a next step.', keywords: ['meal scan', 'scan a meal', 'food signals'] },
];

export const GET: APIRoute = async () => {
  const posts = await getIndexablePosts();
  const items = await Promise.all(
    posts.map(async (p) => {
      const category = await getEntry(p.data.category);
      return {
        type: 'post',
        title: p.data.title,
        url: postUrl(p),
        description: p.data.description,
        category: category?.data.name ?? '',
        tags: p.data.tags,
        date: p.data.publishDate.toISOString(),
        keywords: [p.data.focusKeyword, ...p.data.tags].filter(Boolean),
        text: (p.body ?? '').replace(/[#*_>`\[\]()!-]/g, ' ').replace(/\s+/g, ' ').slice(0, 1500),
      };
    }),
  );
  const pages = STATIC_PAGES.map((p) => ({ type: 'page', ...p, category: '', tags: [], date: '', text: p.description }));
  return new Response(JSON.stringify([...items, ...pages]), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
