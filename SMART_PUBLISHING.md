# Smart Publishing workspace

## Preview a blog in its website section

The requested target is **https://testlifecycle.com/blog**. After uploading, use **Blog section preview** to see the draft in a local reproduction of that page's All Blogs listing: three columns on desktop, one on mobile, nine cards per page, category filters, TITAN byline, date, cover, title and excerpt. The candidate appears first and replaces any published neighbor with the same slug. Other cards use the connected Strapi published feed. If the feed is unavailable, clearly labeled fictional samples demonstrate the layout; the local public `/blog` route instead shows an unavailable message and never presents samples as live articles.

The preview opens directly at the candidate card; scroll upward for the page heading and filters. Click its title, excerpt, or cover to select its editor in DocuFlow. **Open blog preview** opens the full signed article, with cover, author/reading time when provided, body sections and a table of contents. **Back to blog listing preview** returns to the list. **Website preview** opens the article directly. Unsaved editor changes appear in both embedded previews through the authenticated message bridge; a standalone signed link reads saved fields. Neither preview publishes content. The local public `/blog` and signed listing preview share `BlogListing.svelte` and `resourceCard`; public blog articles and signed article previews share `BlogArticle.svelte`.

The public blog layout was inspected on December 1, 2026. The supplied local source has `/try3`, not the production `/blog` or `/post` routes, so this is a reference-based local layout, not a verified exact rendering from the production templates. The preview states this limitation. The live site's navigation, footer, ordering, custom widgets, nested media population and cache behavior still require its actual source and deployment integration. No production frontend files or published CMS records were changed. To connect another website or section, configure its `sectionPreviewUrl` (also supported per content type), implement its signed preview route using the real site components, and supply that frontend source. A public URL alone cannot render unpublished fields or enable live-site editing.

## Run the complete local workspace

From `Docuflow`, run `npm run dev:publishing`. This starts DocuFlow at `http://localhost:5173/smart-publishing` and the branch-owned Titan site at `http://localhost:5200/blog` (the original copied `/try3` template is also available). It uses the existing server-side CMS connection and creates a preview signing secret in process memory. It does not edit `.env`. Existing environment overrides take priority. The Titan site reads published CMS content on each request, so no cache-refresh endpoint is needed for this local integration. The blog feed supports up to 1,000 entries and reports unavailable rather than silently truncating larger archives.

The selected Titan `try3` template, navigation, footer and referenced assets were copied from `E:/12th Wonder/12th Wonder1/titan-website` into `integrations/titan-website`. The original working tree and its main branch are untouched. CMS article routes and signed preview routes are added in this feature-owned copy. This is a local integration, not a deployment of the original/public website. Resource cards use published Blog entries when available, with the supplied template's sample cards as fallback.

For deployment, both apps need the same random `DOCUFLOW_WEBSITE_PREVIEW_SECRET` (at least 32 characters), `DOCUFLOW_PUBLIC_URL` for the deployed editor, and server-side `STRAPI_URL`/`STRAPI_API_TOKEN`. Set the website URL using `DOCUFLOW_TITAN_SITE_URL` or per-site configuration below. Never expose these private credentials through public environment variables. Preview links expire after ten minutes and are scoped to a page and website origin. Reopening the saved page creates a fresh link. The preview reads saved DocuFlow fields, while public content routes read published Strapi entries.

Use `npm run build` and `npm run build:titan` to build both Node apps. The companion package uses the parent workspace dependencies. Run each built server on its intended port. For HTTP-only local production previews, use a trusted `PROTOCOL_HEADER` and configure your reverse proxy appropriately; this adapter version defaults to HTTPS for inferred origins. In production use HTTPS and ensure proxy headers are trusted and overwritten by your proxy.

Open `/smart-publishing` on `feature/smart-publishing`. No configuration or secrets in `.env` are changed by this feature.

Marketing sees Upload document, My pages, and Edit page. Super admins also have Advanced, which retains the previous extraction/mapping interface. The old document import workflow is unchanged.

Upload a DOCX with optional cover image. Preview first saves an editable page under `DATA_DIR/publishing-pages`. Automatic publishing uses the server's original recognition/coverage/ambiguity checks and fresh CMS checks; blocked documents remain available in the editor. Publishing manually confirms a human review of the mapping. Save changes stores content locally; Save CMS draft writes a draft; Publish page writes and publishes to the connected Strapi. Pages persist across server restarts. This directory must be on a persistent volume and backed up with application data. It is independent of the short-lived upload job cleanup.

Pages include up to 30 previous content versions. Restoring a version changes local content only; publish explicitly afterward. Revision checks and a filesystem lock prevent concurrent edits from silently overwriting each other. A stale lock after a process crash requires operator investigation before removal. Run multiple application instances only with the same persistent filesystem. An initial import never silently replaces an existing slug/title or a single type. Page IDs are saved before publication so a failed publish can retry the existing draft. Editing existing content directly in Strapi triggers a conflict when its timestamp differs; use Strapi to reconcile it before continuing in DocuFlow. My pages lists documents created here, not every pre-existing CMS record.

## Connect the actual website

The built-in editable content preview is generic. The public website frontend is not in this repository. Exact website preview, public click-to-edit, and cache refresh require integrating that frontend.

Edit `config/smart-publishing-sites.json` for each website, with optional per-content-type overrides:

```json
{
	"12thWonder": {
		"pageUrl": "https://www.example.com/blog/{slug}",
		"previewUrl": "https://www.example.com/editor-preview/{documentId}?page={pageId}",
		"revalidateUrl": "https://www.example.com/api/revalidate",
		"revalidateSecretEnv": "DOCUFLOW_WEBSITE_REFRESH_SECRET",
		"contentTypes": {
			"api::article.article": {
				"pageUrl": "https://www.example.com/articles/{slug}",
				"previewUrl": "https://www.example.com/editor-preview/articles/{documentId}?page={pageId}"
			}
		}
	}
}
```

Do not paste these example domains into production. Restart DocuFlow after changing configuration. Keep refresh secrets in environment variables; never in this JSON. An empty configuration leaves website actions unavailable and reports that refresh is not configured. A refresh response means the request was accepted, not that a CDN rebuild has completed.

The website must implement an authenticated draft-preview route rendering the SAME templates as the public site. Do not expose draft content publicly or embed Strapi tokens in the browser. Allow framing that route by the DocuFlow origin using its CSP `frame-ancestors`; avoid a conflicting `X-Frame-Options` header. DocuFlow allows only configured preview origins. Document and local image APIs remain session-protected.

For click-to-edit, serve a copy of `static/docuflow-preview.js` from the website and load it on that preview route only:

```html
<h1 data-docuflow-field="title">Current page title</h1>
<p data-docuflow-field="contentNew.0.title">Section heading</p>
<script src="/docuflow-preview.js" data-editor-origin="https://docuflow.example.com" defer></script>
```

The bridge verifies message origin and parent window. Clicking a marked field selects its editor in DocuFlow. Plain text updates in place; complex block/image rendering can subscribe to the website's `docuflow:preview-content` custom event and render with the site's normal components. The website can offer an authenticated **Edit this page** link to `/smart-publishing?page=<DocuFlow page ID>`. The bridge never grants write access and never makes public visitors editors.

The refresh endpoint receives an authenticated POST with `{event, website, uid, documentId, slug}`. Verify `Authorization: Bearer <secret>`, revalidate the relevant route/cache (or enqueue a build), then respond 2xx. DocuFlow uses HTTPS, DNS/private-network protection, timeouts and blocked redirects. Failed refresh can be retried separately from publishing. Native Strapi publish webhooks may instead trigger your existing deployment pipeline.

## Validation

Run `npm test -- tests/smart-publishing-workspace.test.js tests/smart-publishing-preview.test.js tests/smart-publishing-adapter.test.js tests/smart-publishing-resource-card.test.js tests/smart-publishing-blog-feed.test.js` for the 31 focused tests. Run `npm run build` and `npm run build:titan` for compilation, then `node scripts/check-smart-workspace.mjs` for the isolated browser flow (upload, save/restore, unsaved preview changes, signed images, filters, pagination, article navigation, click-to-edit and responsive layout). Tests mock Strapi and never publish to the configured production/preproduction CMS. The repository-wide type check still reports 54 existing errors and 9 warnings in older files. A live end-to-end website check still requires the production frontend integration above.
