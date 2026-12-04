import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import { slugify } from './site';

export type Post = CollectionEntry<'blog'>;

/**
 * Drafts and scheduled (future-dated) posts are hidden from production builds.
 * They ARE shown in local dev and Vercel preview deployments so editors can
 * preview them before publishing.
 */
const showUnpublished = import.meta.env.DEV || process.env.VERCEL_ENV === 'preview' || process.env.SHOW_DRAFTS === 'true';

export function isPublished(post: Post, now = new Date()): boolean {
  return !post.data.draft && post.data.publishDate.getTime() <= now.getTime();
}

export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('blog', (post) => showUnpublished || isPublished(post));
  return posts.sort((a, b) => b.data.publishDate.getTime() - a.data.publishDate.getTime());
}

/** Posts that may appear in sitemaps, feeds and llms.txt: published and indexable. */
export async function getIndexablePosts(): Promise<Post[]> {
  const posts = await getCollection('blog', (post) => isPublished(post) && !post.data.noindex);
  return posts.sort((a, b) => b.data.publishDate.getTime() - a.data.publishDate.getTime());
}

export function postUrl(post: Post | string): string {
  return `/blog/${typeof post === 'string' ? post : post.id}`;
}

export function lastModified(post: Post): Date {
  return post.data.updatedDate ?? post.data.publishDate;
}

export function readingMinutes(body = ''): number {
  const words = body.replace(/```[\s\S]*?```/g, '').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 230));
}

export function tagSlug(tag: string): string {
  return slugify(tag);
}

/** Every tag with its posts. */
export function groupByTag(posts: Post[]): Map<string, { name: string; posts: Post[] }> {
  const map = new Map<string, { name: string; posts: Post[] }>();
  for (const post of posts) {
    for (const tag of post.data.tags) {
      const key = tagSlug(tag);
      if (!key) continue;
      if (!map.has(key)) map.set(key, { name: tag, posts: [] });
      map.get(key)!.posts.push(post);
    }
  }
  return map;
}

/** Related posts: same category scores 3, each shared tag scores 2, newer wins ties. */
export function relatedPosts(current: Post, posts: Post[], limit = 3): Post[] {
  const tags = new Set(current.data.tags.map(tagSlug));
  return posts
    .filter((p) => p.id !== current.id)
    .map((p) => {
      let score = p.data.category.id === current.data.category.id ? 3 : 0;
      for (const t of p.data.tags) if (tags.has(tagSlug(t))) score += 2;
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.p.data.publishDate.getTime() - a.p.data.publishDate.getTime())
    .slice(0, limit)
    .map((x) => x.p);
}

export async function resolvePost(post: Post) {
  const [author, reviewer, category] = await Promise.all([
    getEntry(post.data.author),
    post.data.reviewer ? getEntry(post.data.reviewer) : Promise.resolve(undefined),
    getEntry(post.data.category),
  ]);
  return { author, reviewer, category };
}
