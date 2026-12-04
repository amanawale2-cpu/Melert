# Melert blog CMS: setup and editor guide

The site is built with **Astro** (static, fast pages) and edited with **Decap CMS** at `https://melert.net/admin`.
Posts are Markdown files in GitHub. Every save is a commit, so revision history, backups and export come built in.

---

## 1. One-time setup (admin, about 20 minutes)

### a. Deploy on Vercel
1. Vercel → **Add New → Project** → import `amanawale2-cpu/Melert`. The framework preset is detected as **Astro**.
2. Settings → General → **Node.js version: 24.x**.
3. Add the domain `melert.net` (Settings → Domains). Vercel issues and renews the SSL certificate automatically.

### b. Let editors sign in with GitHub
1. GitHub → Settings → Developer settings → **OAuth Apps → New OAuth App**
   - Homepage URL: `https://melert.net`
   - Authorization callback URL: `https://melert.net/api/callback`
2. Copy the **Client ID**, then generate a **Client secret**.
3. Vercel → Settings → **Environment Variables** (Production and Preview):
   - `GITHUB_OAUTH_CLIENT_ID`
   - `GITHUB_OAUTH_CLIENT_SECRET`
4. Redeploy, then open `https://melert.net/admin` and click **Login with GitHub**.

> Sign in on `melert.net/admin`. The OAuth app only allows the production callback URL, so login on `*.vercel.app` preview URLs will fail. That's expected: preview URLs are for viewing posts.

### c. Scheduled publishing
1. Vercel → Settings → Git → **Deploy Hooks** → create a hook for branch `main`, then copy its URL.
2. GitHub repo → Settings → Secrets and variables → Actions → **New repository secret**: `VERCEL_DEPLOY_HOOK` = that URL.

### d. Roles and approvals (writers, editors, admins)
Decap uses GitHub permissions. Map your team like this:

| Role | GitHub repo role | Can do |
|---|---|---|
| **Writer** | Write | Create and edit drafts, move posts to "In review" |
| **Editor** | Maintain + listed in `.github/CODEOWNERS` for `/src/content/` | Approve posts and publish |
| **Admin** | Admin + CODEOWNER for `/src/data/`, `/public/admin/` | Settings, redirects, CMS config, users |

Then turn on **branch protection** for `main` (Settings → Branches → Add rule):
- ✅ Require a pull request before merging, with **1 approval** and **review from Code Owners**
- ✅ Require status checks to pass: **CI (SEO check + build) / check**
- ✅ Do not allow bypassing the above settings

Result: a writer can't publish without an editor's approval, and nothing with a blocking SEO error or broken field can go live.
Edit `.github/CODEOWNERS` to list your editors' GitHub usernames.

### e. Account security
- Require **two-factor authentication** for everyone (GitHub org → Settings → Authentication security).
- Dependabot (`.github/dependabot.yml`) opens weekly update PRs for packages and actions. Merge them after CI passes.
- The CMS script is pinned to an exact version with a Subresource Integrity hash (`src/pages/admin.astro`).

---

## 2. Writing a post (writers)

1. Go to **melert.net/admin → Blog posts → New Post**.
2. Fill in the fields. The **preview pane on the right shows a live SEO score**:
   - **Issues**: what to fix (red) or improve (amber), each with a suggested fix
   - **Search & social preview**: how the post looks in Google and when shared
   - **Link ideas**: published Melert pages your text mentions but doesn't link to yet. Click **Copy link** and paste it into the body.
3. Use the **+** button in the body editor to add blocks: image, image with caption, YouTube video, callout box, code block.
4. Click **Save** whenever you like. Drafts are private.
5. When it's ready, set the status to **In review**. An editor checks it and clicks **Publish**.

**Scheduling:** set **Publish date** in the future, then have the post published from the workflow as usual. It goes live automatically within about an hour of that time.
**Drafts:** the **Draft** toggle keeps a post off the live site even after it's merged.

### SEO checklist the panel enforces (from claude-seo `blog-seo-check`)
- One H1 (the title). Body headings start at H2 and never skip levels.
- Meta description of roughly 120–160 characters. The title tag keeps its meaning within about 60 characters.
- Focus keyword in the title, description, slug, opening paragraph and one subheading, without stuffing.
- 3–10 internal links with descriptive anchor text, no duplicates, no `.html` URLs.
- Cover image (at least 1600×900) with alt text. Every body image has alt text.
- Health topics (Blood sugar, Heart health): at least 2 authoritative sources plus an expert reviewer.
- Key takeaways (answer-first) and an optional FAQ. Both are good for AI search answers.
- Short, readable, lowercase hyphenated slug with no year.

### What's generated automatically for every post
- `<title>`, meta description, self-referencing canonical, robots
- Open Graph and Twitter Card tags, with a 1200×630 social image cropped from the cover
- JSON-LD: `BlogPosting`, `WebPage` (with `reviewedBy`), `Person`/`Organization`, `BreadcrumbList`, `FAQPage`
- Table of contents, heading anchors, reading time, breadcrumbs, related posts, author box
- Responsive WebP images with `srcset`, lazy loading below the fold, and priority loading for the cover
- Entries in `sitemap.xml` (with lastmod), `rss.xml`, `feed.json`, `llms.txt` and site search

---

## 3. Managing the site (editors and admins)

| Task | Where |
|---|---|
| Categories | CMS → Categories (tick **Health topic** for stricter checks) |
| Authors and reviewers | CMS → Authors & reviewers (credentials and profile links feed E-E-A-T and schema) |
| Redirects | CMS → Settings → Redirects. **Add one whenever you change a slug or delete a post.** |
| Analytics | CMS → Settings → Site → Analytics (GA4 ID, Plausible domain or Vercel Analytics) |
| Newsletter | CMS → Settings → Site → Newsletter (paste the form action URL from Buttondown, Kit, Mailchimp, etc.) |
| Comments | CMS → Settings → Site → Comments → Giscus. Enable GitHub Discussions on the repo, then get the IDs at https://giscus.app. Moderate comments in GitHub. |

### Revision history and restoring
Every save is a commit. To see or restore an earlier version of a post:
1. Open the file on GitHub, e.g. `src/content/blog/<slug>.md` → **History**.
2. Open the version you want → **⋯ → View file** → copy its contents → paste into the CMS raw (Markdown) mode → save.

A developer can also run `git log -p src/content/blog/<slug>.md` and `git checkout <commit> -- <file>`.

### Backups and export
- **Every commit** is already a full backup in GitHub. For a second copy, mirror the repo elsewhere.
- **Weekly snapshot:** the `Weekly content backup` workflow saves a `.tar.gz` of all posts, images and settings, plus JSON and WordPress exports, kept for 90 days (Actions → the workflow → Artifacts). You can also run it on demand.
- **Export anytime:** `npm run export` writes `exports/melert-content-<date>.json` and `exports/wordpress-<date>.xml`, which you can import with WordPress's Tools → Import → WordPress.
- `https://melert.net/feed.json` is always a live full-content export of published posts.

---

## 4. Developer reference

```bash
nvm use               # Node 24
npm install
npm run dev           # site at http://localhost:4321, drafts visible
npx decap-server      # in a second terminal: CMS at http://localhost:4321/admin with no login (edits local files)
npm run seo:check     # same SEO rules as the CMS panel; exits 1 on blocking issues in non-draft posts
npm run build         # production build (drafts and future posts excluded)
npm run export        # JSON + WordPress export
```

| Path | Purpose |
|---|---|
| `src/content/blog/*.md` | Posts |
| `src/content/authors/*.json`, `src/content/categories/*.json` | Authors, categories |
| `src/assets/blog/` | Media library. Images are optimized at build time. |
| `src/data/settings.json`, `src/data/redirects.json` | CMS-editable settings and redirects |
| `src/content.config.ts` | Post schema. The build fails on missing or invalid fields. |
| `src/pages/blog/[slug].astro` | Article template and structured data |
| `src/components/SEO.astro` | Head tags |
| `public/admin/config.yml` | CMS fields and collections |
| `public/admin/seo-rules.js` | SEO rules, shared by the CMS panel and CI |
| `public/admin/seo-panel.js` | SEO panel, previews and editor blocks |
| `src/pages/api/auth.ts`, `callback.ts` | GitHub login for the CMS (Vercel function) |
| `vercel.json` | Security headers (HSTS, CSP, etc.) and caching |
| `.github/workflows/` | CI, hourly scheduled publishing, weekly backup |

### Known limits
- **Cropping:** Decap has no in-browser cropper. Covers are cropped automatically (16:9 on the page, 1200×630 for social), and every image is resized and compressed at build time. If you need manual crop or focal points, switch the media library to Cloudinary or Uploadcare (both supported by Decap).
- **Scheduling** runs hourly, and GitHub can delay scheduled runs by a few minutes. GitHub pauses scheduled workflows in repos with no activity for 60 days, so re-enable it under Actions if that happens.
- **Revision history** lives in GitHub, not inside the CMS screen.
