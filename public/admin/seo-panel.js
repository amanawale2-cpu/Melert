/**
 * Melert CMS extensions:
 *   - Live SEO panel + Google/social previews in the editor preview pane
 *   - Rich editor blocks: figure with caption, YouTube embed, callout
 *   - Site styles in the preview so posts look exactly like the live site
 *
 * Uses the same rules as CI (scripts/seo-lint.mjs) via ./seo-rules.js.
 */
import { analyzePost } from './seo-rules.js';

const h = window.h;
const createClass = window.createClass;

/* ------------------------------------------------------------ helpers */

const toJS = (v) => (v && typeof v.toJS === 'function' ? v.toJS() : v);
const slugify = (s) =>
  (s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

let pagesCache = null;
let pagesPromise = null;
function loadPages(onLoad) {
  if (pagesCache) return pagesCache;
  if (!pagesPromise) {
    pagesPromise = fetch('/search.json')
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => [])
      .then((list) => {
        pagesCache = list.map((p) => ({ title: p.title, url: p.url, keywords: [...(p.keywords || []), p.title] }));
        onLoad();
      });
  }
  return [];
}

let categoriesCache = null;
let categoriesPromise = null;
/** Health-topic flags per category, from the published site (/categories.json). */
function loadCategories(onLoad) {
  if (categoriesCache) return categoriesCache;
  if (!categoriesPromise) {
    categoriesPromise = fetch('/categories.json')
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then((map) => {
        categoriesCache = map;
        onLoad();
      });
  }
  return {};
}

const HEALTH_CATEGORY_HINTS = ['blood-sugar', 'heart-health', 'diabetes', 'cholesterol', 'blood-pressure'];

/* ------------------------------------------------------------ preview */

function statusIcon(status) {
  return status === 'pass' ? '✓' : status === 'warn' ? '!' : '✕';
}

const PostPreview = createClass({
  getInitialState() {
    return { tab: 'issues', copied: '' };
  },
  rerender() {
    this.forceUpdate();
  },
  copy(text) {
    navigator.clipboard?.writeText(text);
    this.setState({ copied: text });
    setTimeout(() => this.setState({ copied: '' }), 1500);
  },
  render() {
    const entry = this.props.entry;
    const data = toJS(entry.get('data')) || {};
    const fileSlug = entry.get('slug');
    const isNew = entry.get('newRecord');
    const slug = (data.slug || '').trim() || fileSlug || slugify(data.title);
    const cat = data.category;
    const cats = loadCategories(() => this.rerender());
    const healthTopic = cat in cats ? !!cats[cat].healthTopic : HEALTH_CATEGORY_HINTS.includes(cat);
    const pages = pagesCache || loadPages(() => this.rerender());

    const result = analyzePost({ ...data, slug }, { pages, healthTopic, siteName: 'Melert' });

    // URL change after publishing → remind about redirects.
    if (!isNew && fileSlug && data.slug && data.slug !== fileSlug) {
      result.checks.unshift({
        group: 'URL',
        id: 'slug-changed',
        status: 'warn',
        message: `URL changed from /blog/${fileSlug} to /blog/${data.slug}.`,
        fix: `Add a redirect in Settings → Redirects: /blog/${fileSlug} → /blog/${data.slug}`,
      });
    }

    const issues = result.checks.filter((c) => c.status !== 'pass');
    const passes = result.checks.filter((c) => c.status === 'pass');
    const scoreClass = result.score >= 85 ? 'good' : result.score >= 65 ? 'ok' : 'bad';
    const titleTag = (data.metaTitle || '').trim() || `${data.title || 'Untitled'} | Melert`;
    const desc = (data.description || '').trim();
    const cover = data.cover ? this.props.getAsset(data.ogImage || data.cover) : null;
    const coverUrl = cover ? cover.toString() : '';
    const tab = this.state.tab;

    const checkRow = (c, i) =>
      h('li', { key: c.id + i, className: `seo-check ${c.status}` },
        h('span', { className: 'seo-icon', 'aria-hidden': 'true' }, statusIcon(c.status)),
        h('div', null,
          h('span', { className: 'seo-group' }, c.group),
          h('p', null, c.message),
          c.fix ? h('p', { className: 'seo-fix' }, c.fix) : null));

    const panel = h('section', { className: 'seo-panel' },
      h('div', { className: 'seo-head' },
        h('div', { className: `seo-score ${scoreClass}` }, h('strong', null, result.score), h('span', null, 'SEO')),
        h('div', { className: 'seo-summary' },
          h('p', null, h('b', null, result.counts.fail), ' to fix · ', h('b', null, result.counts.warn), ' to improve · ', h('b', null, result.counts.pass), ' passed'),
          h('p', { className: 'seo-stats' },
            `${result.stats.words} words · ${result.stats.readingMinutes} min read · ${result.stats.internal} internal links · ${result.stats.external} sources · ${result.stats.images} images` +
              (result.stats.flesch !== null ? ` · readability ${result.stats.flesch}` : '')))),
      h('div', { className: 'seo-tabs', role: 'tablist' },
        ['issues', 'snippet', 'links', 'passed'].map((t) =>
          h('button', { key: t, type: 'button', role: 'tab', 'aria-selected': tab === t, className: tab === t ? 'active' : '', onClick: () => this.setState({ tab: t }) },
            t === 'issues' ? `Issues (${issues.length})` : t === 'snippet' ? 'Search & social preview' : t === 'links' ? `Link ideas (${result.suggestions.length})` : `Passed (${passes.length})`))),
      tab === 'issues'
        ? issues.length
          ? h('ul', { className: 'seo-list' }, issues.sort((a, b) => (a.status === 'fail' ? -1 : 1) - (b.status === 'fail' ? -1 : 1)).map(checkRow))
          : h('p', { className: 'seo-empty' }, 'No issues. Nice work.')
        : null,
      tab === 'passed' ? h('ul', { className: 'seo-list' }, passes.map(checkRow)) : null,
      tab === 'snippet'
        ? h('div', { className: 'seo-previews' },
            h('div', { className: 'serp' },
              h('span', { className: 'serp-site' }, 'Melert'),
              h('span', { className: 'serp-url' }, `https://melert.net › blog › ${slug}`),
              h('span', { className: 'serp-title' }, titleTag.length > 62 ? `${titleTag.slice(0, 60)}…` : titleTag),
              h('span', { className: 'serp-desc' }, desc ? (desc.length > 158 ? `${desc.slice(0, 155)}…` : desc) : 'Add a meta description…')),
            h('div', { className: 'social-card' },
              coverUrl ? h('div', { className: 'social-img', style: { backgroundImage: `url("${coverUrl}")` } }) : h('div', { className: 'social-img empty' }, 'No cover image'),
              h('div', { className: 'social-body' },
                h('span', null, 'MELERT.NET'),
                h('strong', null, titleTag),
                h('p', null, desc))))
        : null,
      tab === 'links'
        ? h('div', { className: 'seo-links' },
            result.suggestions.length
              ? h('ul', null,
                  result.suggestions.map((s) => {
                    const md = `[${s.title}](${s.url})`;
                    return h('li', { key: s.url },
                      h('div', null, h('strong', null, s.title), h('span', null, `${s.url} · mentions “${s.matched}”`)),
                      h('button', { type: 'button', onClick: () => this.copy(md) }, this.state.copied === md ? 'Copied' : 'Copy link'));
                  }))
              : h('p', { className: 'seo-empty' }, pagesCache ? 'No unlinked matches yet. Suggestions appear when your text mentions topics covered by other Melert pages.' : 'Loading published pages…'),
            h('p', { className: 'seo-note' }, 'Paste a copied link into the body, then select the words it should cover. Aim for 3-10 internal links.'))
        : null);

    const summary = (data.summary || []).filter(Boolean);
    return h('div', { className: 'cms-preview' },
      panel,
      h('article', { className: 'post' },
        h('header', { className: 'post-header' },
          h('h1', null, data.title || 'Untitled post'),
          desc ? h('p', { className: 'post-dek' }, desc) : null),
        coverUrl ? h('figure', { className: 'post-cover' }, h('img', { src: coverUrl, alt: data.coverAlt || '' })) : null,
        summary.length
          ? h('section', { className: 'key-takeaways' }, h('h2', null, 'Key takeaways'), h('ul', null, summary.map((s, i) => h('li', { key: i }, s))))
          : null,
        h('div', { className: 'prose' }, this.props.widgetFor('body')),
        (data.faqs || []).length
          ? h('section', { className: 'post-faq' }, h('h2', null, 'Frequently asked questions'),
              data.faqs.map((f, i) => h('details', { key: i, open: true }, h('summary', null, f.question), h('p', null, f.answer))))
          : null));
  },
});

/* ---------------------------------------------------- editor components */

function youtubeId(value) {
  const v = (value || '').trim();
  const m = /(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/.exec(v);
  return m ? m[1] : /^[\w-]{11}$/.test(v) ? v : '';
}
const escAttr = (s) => (s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const unescAttr = (s) => (s || '').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

const youtube = {
  id: 'youtube',
  label: 'YouTube video',
  fields: [
    { name: 'url', label: 'YouTube URL or video ID', widget: 'string' },
    { name: 'title', label: 'Video title (for accessibility)', widget: 'string' },
  ],
  pattern: /^<div class="video-embed"><iframe src="https:\/\/www\.youtube-nocookie\.com\/embed\/([\w-]{11})" title="([^"]*)" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen><\/iframe><\/div>$/m,
  fromBlock: (m) => ({ url: m[1], title: unescAttr(m[2]) }),
  toBlock: (d) =>
    `<div class="video-embed"><iframe src="https://www.youtube-nocookie.com/embed/${youtubeId(d.url)}" title="${escAttr(d.title || 'YouTube video')}" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`,
  toPreview: (d) =>
    `<div class="video-embed"><iframe src="https://www.youtube-nocookie.com/embed/${youtubeId(d.url)}" title="${escAttr(d.title)}" allowfullscreen></iframe></div>`,
};

const callout = {
  id: 'callout',
  label: 'Callout box',
  fields: [
    { name: 'type', label: 'Style', widget: 'select', options: ['note', 'tip', 'warning'], default: 'note' },
    { name: 'title', label: 'Title', widget: 'string', required: false },
    { name: 'text', label: 'Text', widget: 'text' },
  ],
  pattern: /^<aside class="callout (note|tip|warning)">(?:<strong>(.*?)<\/strong> )?(.*?)<\/aside>$/m,
  fromBlock: (m) => ({ type: m[1], title: unescAttr(m[2] || ''), text: unescAttr(m[3]) }),
  toBlock: (d) =>
    `<aside class="callout ${d.type || 'note'}">${d.title ? `<strong>${escAttr(d.title)}</strong> ` : ''}${escAttr((d.text || '').replace(/\n+/g, ' '))}</aside>`,
  toPreview: (d) => `<aside class="callout ${d.type || 'note'}">${d.title ? `<strong>${escAttr(d.title)}</strong> ` : ''}${escAttr(d.text)}</aside>`,
};

const figure = {
  id: 'figure',
  label: 'Image with caption',
  fields: [
    { name: 'image', label: 'Image', widget: 'image' },
    { name: 'alt', label: 'Alt text (describe the image)', widget: 'string' },
    { name: 'caption', label: 'Caption', widget: 'string', required: false },
  ],
  pattern: /^<figure>\n\n!\[([^\]]*)\]\(([^)\s]+)\)\n\n<figcaption>([\s\S]*?)<\/figcaption>\n\n<\/figure>$/m,
  fromBlock: (m) => ({ alt: m[1], image: m[2], caption: unescAttr(m[3]) }),
  toBlock: (d) => `<figure>\n\n![${(d.alt || '').replace(/[[\]]/g, '')}](${d.image || ''})\n\n<figcaption>${escAttr(d.caption || '')}</figcaption>\n\n</figure>`,
  toPreview: (d, getAsset) => {
    const src = d.image && getAsset ? getAsset(d.image).toString() : d.image;
    return `<figure><img src="${escAttr(src)}" alt="${escAttr(d.alt)}"/><figcaption>${escAttr(d.caption || '')}</figcaption></figure>`;
  },
};

/* ------------------------------------------------------------ register */

export function registerMelertCms(CMS) {
  ['/assets/styles.css', '/assets/blog.css', '/assets/blog-post.css', '/assets/site.css', '/admin/seo-panel.css'].forEach((href) =>
    CMS.registerPreviewStyle(href),
  );
  CMS.registerPreviewTemplate('blog', PostPreview);
  CMS.registerEditorComponent(figure);
  CMS.registerEditorComponent(youtube);
  CMS.registerEditorComponent(callout);
}
