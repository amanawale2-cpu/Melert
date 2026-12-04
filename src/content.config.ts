import { defineCollection, reference } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/** The CMS writes "" for blank optional fields; treat those as "not set". */
const blank = (v: unknown) => (v === '' || v === null ? undefined : v);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blank, schema.optional());

/**
 * Blog posts. Written in the CMS at /admin, stored as Markdown in
 * src/content/blog. The `slug` field becomes the URL: /blog/<slug>.
 */
const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: ({ image }) =>
    z.object({
      title: z.string().min(1),
      // Optional: when blank, the file name is used. Astro uses this as the entry id.
      slug: optional(z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens only')),
      description: z.string().min(1),
      metaTitle: optional(z.string()),
      focusKeyword: optional(z.string()),
      publishDate: z.coerce.date(),
      updatedDate: optional(z.coerce.date()),
      draft: z.boolean().default(false),
      featured: z.boolean().default(false),
      author: reference('authors'),
      reviewer: optional(reference('authors')),
      reviewedDate: optional(z.coerce.date()),
      category: reference('categories'),
      tags: z.array(z.string()).default([]),
      cover: image(),
      coverAlt: z.string().min(1),
      ogImage: optional(image()),
      summary: z.array(z.string()).default([]),
      faqs: z.array(z.object({ question: z.string(), answer: z.string() })).default([]),
      sources: z
        .array(z.object({ title: z.string(), url: z.string().url(), publisher: optional(z.string()) }))
        .default([]),
      canonical: optional(z.string().url()),
      noindex: z.boolean().default(false),
    }),
});

const authors = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/authors' }),
  schema: ({ image }) =>
    z.object({
      name: z.string(),
      role: optional(z.string()),
      credentials: optional(z.string()),
      bio: z.string(),
      avatar: optional(image()),
      sameAs: z.array(z.string().url()).default([]),
      isOrganization: z.boolean().default(false),
    }),
});

const categories = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/categories' }),
  schema: z.object({
    name: z.string(),
    description: z.string(),
    healthTopic: z.boolean().default(false),
  }),
});

export const collections = { blog, authors, categories };
