import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';

/** Category flags for the CMS SEO panel (health topics get stricter source checks). */
export const GET: APIRoute = async () => {
  const categories = await getCollection('categories');
  const map = Object.fromEntries(categories.map((c) => [c.id, { name: c.data.name, healthTopic: c.data.healthTopic }]));
  return new Response(JSON.stringify(map), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
