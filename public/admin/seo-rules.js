/**
 * Melert SEO rules engine.
 *
 * One dependency-free module used in two places:
 *   1. The CMS editor (public/admin/seo-panel.js) for live feedback while writing.
 *   2. CI (scripts/seo-lint.mjs) to check every post on each pull request.
 *
 * Rules follow the claude-seo blog-seo-check checklist: title, meta description,
 * heading hierarchy, internal/external links, canonical, Open Graph image, URL
 * structure, image alt text, structured data inputs, and claim provenance.
 *
 * Status levels:
 *   fail – blocks a clean SEO check; fix before publishing
 *   warn – recommended improvement
 *   pass – meets the guideline
 */

export const SITE_HOST = 'melert.net';

/** Tier 1-3 source domains suitable for health and nutrition claims. */
export const AUTHORITATIVE_DOMAINS = [
  'cdc.gov', 'nih.gov', 'ncbi.nlm.nih.gov', 'pubmed.ncbi.nlm.nih.gov', 'medlineplus.gov', 'niddk.nih.gov',
  'nhlbi.nih.gov', 'fda.gov', 'usda.gov', 'dietaryguidelines.gov', 'myplate.gov', 'heart.org', 'diabetes.org',
  'who.int', 'nhs.uk', 'nice.org.uk', 'mayoclinic.org', 'clevelandclinic.org', 'hopkinsmedicine.org',
  'health.harvard.edu', 'hsph.harvard.edu', 'cochrane.org', 'cochranelibrary.com', 'bmj.com', 'thelancet.com',
  'nejm.org', 'jamanetwork.com', 'nature.com', 'eatright.org', 'efsa.europa.eu',
];

const GENERIC_ANCHORS = new Set([
  'click here', 'here', 'read more', 'more', 'this', 'link', 'this link', 'learn more', 'this article', 'this post', 'website',
]);

const STOP_WORDS = new Set('a an and are as at be by for from how in into is it of on or that the this to with your you what why when'.split(' '));

/* ------------------------------------------------------------------ */
/* Markdown parsing (lightweight, regex based, good enough for checks) */
/* ------------------------------------------------------------------ */

function stripCode(md) {
  return md.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
}

export function extractHeadings(md) {
  const out = [];
  for (const line of stripCode(md).split('\n')) {
    const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) out.push({ level: m[1].length, text: m[2].replace(/[*_`]/g, '').trim() });
  }
  const htmlRe = /<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi;
  let h;
  while ((h = htmlRe.exec(md))) out.push({ level: Number(h[1]), text: h[2].replace(/<[^>]+>/g, '').trim() });
  return out;
}

export function extractLinks(md) {
  const src = stripCode(md);
  const links = [];
  const mdRe = /(!?)\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
  let m;
  while ((m = mdRe.exec(src))) {
    if (m[1] === '!') continue;
    links.push({ text: m[2].replace(/[*_`]/g, '').trim(), url: m[3], index: m.index });
  }
  const htmlRe = /<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  while ((m = htmlRe.exec(src))) links.push({ text: m[2].replace(/<[^>]+>/g, '').trim(), url: m[1], index: m.index });
  return links;
}

export function extractImages(md) {
  const src = stripCode(md);
  const images = [];
  const mdRe = /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
  let m;
  while ((m = mdRe.exec(src))) images.push({ alt: m[1].trim(), src: m[2] });
  const htmlRe = /<img\s[^>]*>/gi;
  while ((m = htmlRe.exec(src))) {
    const tag = m[0];
    const alt = /alt=["']([^"']*)["']/i.exec(tag);
    const s = /src=["']([^"']*)["']/i.exec(tag);
    images.push({ alt: alt ? alt[1].trim() : '', src: s ? s[1] : '' });
  }
  return images;
}

export function plainText(md) {
  return stripCode(md)
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+>]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/[*_~|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function wordCount(text) {
  return text ? text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0;
}

function syllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const groups = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

/** Flesch Reading Ease (0-100, higher is easier). English only. */
export function readability(text) {
  const sentences = text.split(/[.!?]+(?:\s|$)/).filter((s) => wordCount(s) > 0);
  const words = text.split(/\s+/).filter((w) => /[a-z]/i.test(w));
  if (!sentences.length || !words.length) return { score: null, avgSentence: 0 };
  const syl = words.reduce((n, w) => n + syllables(w), 0);
  const avgSentence = words.length / sentences.length;
  const score = 206.835 - 1.015 * avgSentence - 84.6 * (syl / words.length);
  return { score: Math.round(Math.max(0, Math.min(100, score))), avgSentence: Math.round(avgSentence * 10) / 10 };
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function isInternal(url) {
  if (!url) return false;
  if (url.startsWith('#')) return false;
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  if (/^(mailto|tel):/i.test(url)) return false;
  const host = hostOf(url);
  return host === SITE_HOST;
}

function normalizePath(url) {
  let path = url;
  if (/^https?:/i.test(url)) {
    try {
      path = new URL(url).pathname;
    } catch {
      /* keep raw */
    }
  }
  path = path.split('#')[0].split('?')[0].replace(/\.html$/, '').replace(/\/+$/, '');
  return path || '/';
}

export function isAuthoritative(url) {
  const host = hostOf(url);
  if (!host) return false;
  if (/\.(gov|edu)$/.test(host) || /\.gov\.[a-z]{2}$/.test(host) || /\.ac\.[a-z]{2}$/.test(host)) return true;
  return AUTHORITATIVE_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
}

const lower = (s) => (s || '').toLowerCase();

function containsKeyword(haystack, keyword) {
  if (!keyword) return false;
  const h = lower(haystack);
  const k = lower(keyword).trim();
  if (h.includes(k)) return true;
  // Allow word-order variations: every meaningful word must appear.
  const parts = k.split(/\s+/).filter((w) => !STOP_WORDS.has(w));
  return parts.length > 1 && parts.every((p) => h.includes(p));
}

/* ------------------------------------------------------------------ */
/* Analysis                                                             */
/* ------------------------------------------------------------------ */

/**
 * @param {object} post  Front matter fields plus `body` (markdown).
 * @param {object} [ctx]
 * @param {Array<{slug:string,title:string,url:string,keywords?:string[]}>} [ctx.pages]  Published pages for internal-link suggestions.
 * @param {boolean} [ctx.healthTopic]  True when the post's category is a health topic (YMYL).
 * @param {string} [ctx.siteName]
 */
export function analyzePost(post, ctx = {}) {
  const checks = [];
  const add = (group, id, status, message, fix = '') => checks.push({ group, id, status, message, fix });

  const body = post.body || '';
  const keyword = (post.focusKeyword || '').trim();
  const siteName = ctx.siteName || 'Melert';
  const titleTag = (post.metaTitle || '').trim() || `${(post.title || '').trim()} | ${siteName}`;
  const description = (post.description || '').trim();
  const slug = (post.slug || '').trim();
  const text = plainText(body);
  const words = wordCount(text);
  const headings = extractHeadings(body);
  const links = extractLinks(body);
  const images = extractImages(body);
  const firstWords = text.split(/\s+/).slice(0, 100).join(' ');
  const selfPath = slug ? `/blog/${slug}` : null;

  /* ---------- Title ---------- */
  if (!post.title) add('Title', 'title-missing', 'fail', 'The post has no title.', 'Add a title. It becomes the page H1.');
  const tLen = titleTag.length;
  if (tLen > 70) add('Title', 'title-length', 'warn', `Title tag is ${tLen} characters and will likely be truncated in search results.`, 'Keep the key meaning in the first ~60 characters, or set a shorter SEO title.');
  else if (tLen < 25) add('Title', 'title-length', 'warn', `Title tag is only ${tLen} characters.`, 'Make it more specific about what the reader will learn.');
  else add('Title', 'title-length', 'pass', `Title tag length is ${tLen} characters.`);
  if (keyword) {
    if (containsKeyword(titleTag, keyword)) add('Title', 'title-keyword', 'pass', 'Focus keyword appears in the title tag.');
    else add('Title', 'title-keyword', 'warn', 'Focus keyword is not in the title tag.', 'Use the focus keyword naturally in the title or SEO title.');
  }

  /* ---------- Meta description ---------- */
  const dLen = description.length;
  if (!dLen) add('Meta description', 'desc-missing', 'fail', 'Meta description is empty.', 'Write a 1-2 sentence summary of what the reader gets from the post.');
  else if (dLen > 160) add('Meta description', 'desc-length', 'warn', `Meta description is ${dLen} characters and may be truncated.`, 'Front-load the main point; aim for roughly 120-160 characters.');
  else if (dLen < 70) add('Meta description', 'desc-length', 'warn', `Meta description is only ${dLen} characters.`, 'Add what the reader will learn or be able to do.');
  else add('Meta description', 'desc-length', 'pass', `Meta description length is ${dLen} characters.`);
  if (keyword && dLen) {
    if (containsKeyword(description, keyword)) add('Meta description', 'desc-keyword', 'pass', 'Focus keyword appears in the meta description.');
    else add('Meta description', 'desc-keyword', 'warn', 'Focus keyword is not in the meta description.', 'Mention the topic naturally in the description.');
  }

  /* ---------- Focus keyword ---------- */
  if (!keyword) {
    add('Focus keyword', 'kw-missing', 'warn', 'No focus keyword set.', 'Set the main search phrase this post should rank for.');
  } else {
    if (containsKeyword(firstWords, keyword) || (post.summary || []).some((s) => containsKeyword(s, keyword)))
      add('Focus keyword', 'kw-intro', 'pass', 'Focus keyword appears in the opening (first 100 words or key takeaways).');
    else add('Focus keyword', 'kw-intro', 'warn', 'Focus keyword does not appear in the first 100 words.', 'Answer the main question early and use the topic phrase in the opening paragraph.');
    if (headings.some((h) => h.level >= 2 && containsKeyword(h.text, keyword))) add('Focus keyword', 'kw-heading', 'pass', 'Focus keyword (or its words) appears in a subheading.');
    else add('Focus keyword', 'kw-heading', 'warn', 'Focus keyword is not in any H2/H3.', 'Use the topic in at least one subheading where it reads naturally.');
    if (slug && containsKeyword(slug.replace(/-/g, ' '), keyword)) add('Focus keyword', 'kw-slug', 'pass', 'URL slug contains the focus keyword.');
    else add('Focus keyword', 'kw-slug', 'warn', 'URL slug does not contain the focus keyword.', 'Use a short slug built from the keyword (before first publish).');
    const kwCount = (lower(text).match(new RegExp(lower(keyword).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
    const density = words ? (kwCount * keyword.split(/\s+/).length * 100) / words : 0;
    if (density > 3) add('Focus keyword', 'kw-density', 'warn', `Keyword density is ${density.toFixed(1)}%, which can read as stuffing.`, 'Use synonyms and natural phrasing instead of repeating the exact phrase.');
  }

  /* ---------- Headings ---------- */
  const h1s = headings.filter((h) => h.level === 1);
  if (h1s.length) add('Headings', 'h1-body', 'fail', `The body contains ${h1s.length} H1 heading(s). The post title is already the H1.`, 'Change body H1s (#) to H2s (##).');
  else add('Headings', 'h1-single', 'pass', 'Single H1 (the post title).');
  let prev = 1;
  const skips = [];
  for (const h of headings) {
    if (h.level > prev + 1) skips.push(`"${h.text}" (H${prev} → H${h.level})`);
    prev = h.level;
  }
  if (skips.length) add('Headings', 'h-skip', 'fail', `Skipped heading levels: ${skips.slice(0, 3).join(', ')}.`, 'Never jump levels: H2 → H3 → H4.');
  else if (headings.length) add('Headings', 'h-skip', 'pass', 'Heading levels are in order with no skips.');
  const h2s = headings.filter((h) => h.level === 2).length;
  if (words > 500 && h2s < 2) add('Headings', 'h2-count', 'warn', `Only ${h2s} H2 section(s) for ${words} words.`, 'Break long content into clear H2 sections (roughly every 200-350 words).');
  else if (h2s) add('Headings', 'h2-count', 'pass', `${h2s} H2 sections.`);
  const longHeadings = headings.filter((h) => h.text.length > 80);
  if (longHeadings.length) add('Headings', 'h-length', 'warn', `${longHeadings.length} heading(s) are longer than 80 characters.`, 'Keep headings short and descriptive.');

  /* ---------- Content ---------- */
  if (words < 300) add('Content', 'words', 'fail', `Only ${words} words. This is likely too thin to be useful or to rank.`, 'Cover the reader question fully; most helpful guides run 800+ words.');
  else if (words < 700) add('Content', 'words', 'warn', `${words} words. Check that the topic is fully covered.`, 'Add examples, steps, or answers to related questions.');
  else add('Content', 'words', 'pass', `${words} words.`);
  if ((post.summary || []).filter(Boolean).length) add('Content', 'summary', 'pass', 'Key takeaways are set (answer-first summary for readers and AI search).');
  else add('Content', 'summary', 'warn', 'No key takeaways.', 'Add 2-4 one-sentence takeaways. They appear at the top and are easy for AI answers to quote.');
  const { score: flesch, avgSentence } = readability(text);
  if (flesch !== null) {
    if (flesch >= 60) add('Content', 'readability', 'pass', `Readability score ${flesch} (easy to read).`);
    else if (flesch >= 45) add('Content', 'readability', 'warn', `Readability score ${flesch} (fairly difficult).`, 'Use shorter sentences and plainer words.');
    else add('Content', 'readability', 'warn', `Readability score ${flesch} (difficult).`, 'Split long sentences and replace jargon with everyday words.');
    if (avgSentence > 24) add('Content', 'sentence-length', 'warn', `Average sentence length is ${avgSentence} words.`, 'Aim for an average under 20 words.');
  }
  const longParas = body.split(/\n\s*\n/).filter((p) => !/^\s*(#|```|[-*]\s|\d+\.)/.test(p) && wordCount(plainText(p)) > 150).length;
  if (longParas) add('Content', 'paragraphs', 'warn', `${longParas} paragraph(s) are over 150 words.`, 'Break long paragraphs up; aim for 2-4 sentences each.');

  /* ---------- Internal links ---------- */
  const internal = links.filter((l) => isInternal(l.url));
  const internalUnique = [...new Set(internal.map((l) => normalizePath(l.url)))];
  const n = internalUnique.length;
  if (n === 0) add('Internal links', 'internal-count', 'fail', 'No internal links.', 'Link to at least 3 related Melert pages or posts.');
  else if (n < 3) add('Internal links', 'internal-count', 'warn', `${n} internal link(s).`, 'Aim for 3-10 internal links to related pages.');
  else if (n > 10 && words < 2000) add('Internal links', 'internal-count', 'warn', `${n} internal links. That many can dilute their value.`, 'Keep the most relevant 3-10.');
  else add('Internal links', 'internal-count', 'pass', `${n} unique internal links.`);
  if (selfPath && internal.some((l) => normalizePath(l.url) === selfPath)) add('Internal links', 'self-link', 'warn', 'The post links to itself.', 'Remove the self-link.');
  const dupes = internal.length - internalUnique.length;
  if (dupes > 0) add('Internal links', 'dupes', 'warn', `${dupes} duplicate internal link(s) to the same URL.`, 'Link each destination once, using the most descriptive anchor.');
  const oldHtml = internal.filter((l) => /\.html(?:$|[#?])/.test(l.url));
  if (oldHtml.length) add('Internal links', 'clean-urls', 'warn', `${oldHtml.length} internal link(s) use old .html URLs.`, 'Use clean URLs, e.g. /diabetes instead of /diabetes.html.');

  /* ---------- Anchor text ---------- */
  const generic = links.filter((l) => GENERIC_ANCHORS.has(lower(l.text).replace(/[.!→>»]+$/, '').trim()));
  if (generic.length) add('Links', 'anchor-text', 'warn', `${generic.length} link(s) use generic anchor text (e.g. "${generic[0].text}").`, 'Describe the destination in the link text.');
  else if (links.length) add('Links', 'anchor-text', 'pass', 'Link anchor text is descriptive.');
  const empty = links.filter((l) => !l.text);
  if (empty.length) add('Links', 'anchor-empty', 'fail', `${empty.length} link(s) have no anchor text.`, 'Give every link visible, descriptive text.');

  /* ---------- External links & sources ---------- */
  const external = links.filter((l) => /^https?:/i.test(l.url) && !isInternal(l.url));
  const sources = (post.sources || []).filter((s) => s && s.url);
  const allExternal = [...external.map((l) => l.url), ...sources.map((s) => s.url)];
  const authoritative = [...new Set(allExternal.filter(isAuthoritative).map((u) => normalizePath(u) + hostOf(u)))].length;
  const insecure = allExternal.filter((u) => u.startsWith('http://'));
  if (insecure.length) add('Sources', 'https', 'warn', `${insecure.length} external link(s) use http://.`, 'Use https:// versions.');
  if (ctx.healthTopic) {
    if (authoritative >= 2) add('Sources', 'sources-ymyl', 'pass', `${authoritative} authoritative source(s) cited (health topic).`);
    else if (authoritative === 1) add('Sources', 'sources-ymyl', 'warn', 'Only 1 authoritative source for a health topic.', 'Cite 2+ tier-1 sources (e.g. CDC, NIH, NHS, ADA, AHA, peer-reviewed journals).');
    else add('Sources', 'sources-ymyl', 'fail', 'Health topic with no authoritative sources.', 'Health content needs evidence: cite tier-1 sources in the Sources field or inline.');
    if (!post.reviewer) add('Sources', 'reviewer', 'warn', 'No medical/expert reviewer set for a health topic.', 'Add a qualified reviewer. It strengthens E-E-A-T and appears on the page and in schema.');
    else add('Sources', 'reviewer', 'pass', 'Expert reviewer is set.');
  } else if (allExternal.length === 0) {
    add('Sources', 'sources', 'warn', 'No external sources.', 'Link to at least 1-3 authoritative sources that support factual claims.');
  } else {
    add('Sources', 'sources', 'pass', `${allExternal.length} external source(s).`);
  }

  /* ---------- Images ---------- */
  if (!post.cover) add('Images', 'cover', 'fail', 'No cover image.', 'Add a cover image (at least 1200×630). It is used for social cards and search.');
  else add('Images', 'cover', 'pass', 'Cover image set.');
  const coverAlt = (post.coverAlt || '').trim();
  if (post.cover && !coverAlt) add('Images', 'cover-alt', 'fail', 'Cover image has no alt text.', 'Describe what the image shows in one short sentence.');
  else if (coverAlt) add('Images', 'cover-alt', 'pass', 'Cover image has alt text.');
  const missingAlt = images.filter((i) => !i.alt);
  if (missingAlt.length) add('Images', 'alt', 'fail', `${missingAlt.length} body image(s) have no alt text.`, 'Add alt text to every informative image.');
  else if (images.length) add('Images', 'alt', 'pass', `All ${images.length} body image(s) have alt text.`);
  const fileAlt = [...images, { alt: coverAlt }].filter((i) => /\.(jpe?g|png|webp|gif|avif)$|^(img|image|dsc|photo)[-_ ]?\d*$/i.test(i.alt || ''));
  if (fileAlt.length) add('Images', 'alt-quality', 'warn', 'Some alt text looks like a file name.', 'Describe the image content instead of the file name.');
  const longAlt = [...images, { alt: coverAlt }].filter((i) => (i.alt || '').length > 140);
  if (longAlt.length) add('Images', 'alt-length', 'warn', `${longAlt.length} alt text(s) are over 140 characters.`, 'Keep alt text concise; put long explanations in a caption.');
  if (words > 900 && images.length === 0) add('Images', 'body-images', 'warn', 'Long post with no images in the body.', 'Add a supporting image, chart, or diagram to break up the text.');

  /* ---------- URL ---------- */
  if (!slug) add('URL', 'slug', 'fail', 'No URL slug.', 'Set a short, readable slug.');
  else {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) add('URL', 'slug-format', 'fail', 'Slug must use lowercase letters, numbers and hyphens only.', 'Example: low-sodium-lunch-ideas');
    else add('URL', 'slug-format', 'pass', `URL: /blog/${slug}`);
    if (slug.length > 75) add('URL', 'slug-length', 'warn', `Slug is ${slug.length} characters.`, 'Shorter slugs are easier to read and share.');
    if (/(^|-)(19|20)\d{2}(-|$)/.test(slug)) add('URL', 'slug-date', 'warn', 'Slug contains a year.', 'Evergreen posts should avoid dates in the URL so they can be updated without a redirect.');
  }

  /* ---------- Canonical / indexing ---------- */
  if (post.canonical) {
    if (!/^https:\/\//.test(post.canonical)) add('Indexing', 'canonical', 'fail', 'Custom canonical must be an absolute https:// URL.');
    else if (hostOf(post.canonical) !== SITE_HOST) add('Indexing', 'canonical', 'warn', 'Canonical points to another domain. Search engines will credit that site instead.', 'Only do this for syndicated content.');
    else add('Indexing', 'canonical', 'pass', 'Custom canonical URL set.');
  } else add('Indexing', 'canonical', 'pass', 'Canonical will self-reference automatically.');
  if (post.noindex) add('Indexing', 'noindex', 'warn', 'This post is set to noindex and will not appear in search results.');

  /* ---------- Structured data inputs ---------- */
  if (!post.author) add('Schema', 'author', 'fail', 'No author.', 'Choose an author; it powers the byline and Person schema.');
  else add('Schema', 'author', 'pass', 'Author set (BlogPosting + Person schema).');
  if (!post.category) add('Schema', 'category', 'fail', 'No category.', 'Choose a category; it powers breadcrumbs.');
  if ((post.faqs || []).length) add('Schema', 'faq', 'pass', `${post.faqs.length} FAQ item(s) (FAQPage markup for AI answers).`);
  if (!(post.tags || []).length) add('Schema', 'tags', 'warn', 'No tags.', 'Add 2-5 tags to connect related posts.');

  /* ---------- Internal link suggestions ---------- */
  const suggestions = [];
  if (ctx.pages && ctx.pages.length) {
    const linked = new Set(internalUnique);
    const hay = lower(text);
    for (const page of ctx.pages) {
      const path = normalizePath(page.url);
      if (path === selfPath || linked.has(path)) continue;
      const terms = (page.keywords || []).filter(Boolean).map(lower);
      const hit = terms.find((t) => t.length > 3 && hay.includes(t));
      if (hit) suggestions.push({ title: page.title, url: path, matched: hit });
      if (suggestions.length >= 6) break;
    }
  }

  const weights = { fail: 0, warn: 0.5, pass: 1 };
  const scored = checks.filter((c) => c.status in weights);
  const counts = { fail: 0, warn: 0, pass: 0 };
  for (const c of checks) counts[c.status] += 1;
  let score = scored.length ? Math.round((scored.reduce((s, c) => s + weights[c.status], 0) / scored.length) * 100) : 0;
  // Any blocking issue keeps the score out of the green range.
  if (counts.fail) score = Math.min(score, 69 - Math.min(30, (counts.fail - 1) * 5));

  return { score, counts, checks, suggestions, stats: { words, readingMinutes: Math.max(1, Math.round(words / 230)), headings: headings.length, internal: n, external: allExternal.length, images: images.length, flesch } };
}
