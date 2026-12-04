import type { APIRoute } from 'astro';
import { getIndexablePosts, postUrl } from '../lib/posts';
import { SITE, absoluteUrl } from '../lib/site';

/** llms.txt: a plain-language map of the site for AI assistants, updated with every new post. */
export const GET: APIRoute = async () => {
  const posts = await getIndexablePosts();
  const lines = [
    `# ${SITE.siteName}`,
    '',
    `> ${SITE.siteName} is an iPhone app for general wellness and educational meal guidance. Users can state health goals, allergies, and relevant health conditions, plan meals, scan food, and receive nutrition-related context plus practical next-step ideas.`,
    '',
    '## Important safety information',
    '',
    `${SITE.siteName} does not diagnose, treat, cure, or prevent disease. It does not replace medical care, prescribed treatment, medication guidance, or advice from a qualified clinician.`,
    '',
    '## Key pages',
    '',
    `- [Product overview](${absoluteUrl('/')})`,
    `- [Diabetes-aware meal guidance](${absoluteUrl('/diabetes')})`,
    `- [Cholesterol-friendly meal guidance](${absoluteUrl('/cholesterol')})`,
    `- [Blood-pressure-aware meal guidance](${absoluteUrl('/high-blood-pressure')})`,
    `- [Privacy policy](${absoluteUrl('/privacy')})`,
    `- [Download on the App Store](${SITE.appStoreUrl})`,
    '',
    '## Blog',
    '',
    ...(posts.length ? posts.map((p) => `- [${p.data.title}](${absoluteUrl(postUrl(p))}): ${p.data.description}`) : ['- No articles published yet.']),
    '',
    '## Pricing',
    '',
    '- Free download on iPhone',
    `- ${SITE.siteName} Pro monthly subscription: $4.99 USD, subject to App Store availability and terms`,
    '',
  ];
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
