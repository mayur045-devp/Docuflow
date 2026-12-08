import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const env = vi.hoisted(() => ({
	STRAPI_URL: 'https://cms.example.com',
	STRAPI_API_TOKEN: 'super-secret-strapi-token',
	STRAPI_VERSION: '5',
	STRAPI_ADMIN_URL: '',
	AI_PROVIDER: 'mock',
	GEMINI_API_KEY: '',
	GEMINI_MODEL: 'gemini-2.5-flash',
	AI_MAX_RETRIES: 2,
	APP_PASSWORD: 'admin-password',
	SUPER_ADMIN_USERNAME: 'superadmin',
	MARKETING_USERNAME: 'marketing',
	MARKETING_PASSWORD: 'marketing-password',
	MARKETING_CONTENT_TYPE_UIDS: 'api::blog.blog',
	SESSION_SECRET: 'test_session_secret_key_at_least_32_characters_long',
	MAX_UPLOAD_MB: 10,
	DATA_DIR: '.data',
	JOB_TTL_DAYS: 10,
	WEBSITE_PREVIEW_URL: '',
	WEBSITE_PREVIEW_SECRET: 'preview-hmac-secret',
	WEBSITE_PREVIEW_MAP:
		'strapi-preprod.testlifecycle.com=https://preprod.testlifecycle.com,strapi-preprod.12thwonder.com=https://preprod-app.12thwonder.com'
}));

vi.mock('../src/lib/server/env.js', () => ({ getEnv: () => env }));

import {
	buildPopulateFields,
	buildDeepPopulateParams,
	getPrimaryDisplayField,
	getSearchableFields,
	normalizeEntryForEditor,
	listContentEntries,
	getContentEntryDetail,
	saveContentEntry,
	listStrapiMedia,
	setWebsitePreviewUrl,
	getWebsitePreviewUrl,
	getAllAllowedPreviewOrigins,
	resolvePreviewPagePath,
	resolveRouteToContent
} from '../src/lib/server/strapi/content-manager.js';
import { strapiBlocksToHtml } from '../src/lib/server/mapping/blocks.js';
import { sanitizeHtml, sanitizePayloadBySchema } from '../src/lib/server/security/sanitize.js';
import { resetActiveConnection, setActiveConnection } from '../src/lib/server/strapi/connection.js';
import { clearSchemaCaches } from '../src/lib/server/strapi/schema.js';

const blogSchema = {
	uid: 'api::blog.blog',
	kind: 'collectionType',
	displayName: 'Blog',
	singularName: 'blog',
	pluralName: 'blogs',
	endpoint: 'blogs',
	draftAndPublish: true,
	attributes: {
		title: { name: 'title', type: 'string', required: true },
		slug: { name: 'slug', type: 'uid', targetField: 'title' },
		body: { name: 'body', type: 'blocks' },
		coverImage: { name: 'coverImage', type: 'media', multiple: false },
		category: { name: 'category', type: 'relation', relation: 'manyToOne', target: 'api::category.category', displayField: 'name' },
		tags: { name: 'tags', type: 'relation', relation: 'manyToMany', target: 'api::tag.tag', displayField: 'name' },
		seo: {
			name: 'seo',
			type: 'component',
			repeatable: false,
			schema: {
				displayName: 'SEO',
				attributes: {
					metaTitle: { name: 'metaTitle', type: 'string' },
					metaImage: { name: 'metaImage', type: 'media', multiple: false }
				}
			}
		},
		sections: {
			name: 'sections',
			type: 'component',
			repeatable: true,
			schema: {
				displayName: 'Section',
				attributes: {
					heading: { name: 'heading', type: 'string' },
					content: { name: 'content', type: 'richtext' }
				}
			}
		}
	}
};

const pollSchemaNoDraft = {
	uid: 'api::poll.poll',
	kind: 'collectionType',
	displayName: 'Poll',
	singularName: 'poll',
	pluralName: 'polls',
	endpoint: 'polls',
	draftAndPublish: false,
	attributes: {
		question: { name: 'question', type: 'string', required: true },
		isActive: { name: 'isActive', type: 'boolean' }
	}
};

const singleTypeSchema = {
	uid: 'api::homepage.homepage',
	kind: 'singleType',
	displayName: 'Homepage',
	singularName: 'homepage',
	pluralName: 'homepages',
	endpoint: 'homepage',
	draftAndPublish: true,
	attributes: {
		heroTitle: { name: 'heroTitle', type: 'string', required: true }
	}
};

describe('Content Manager Module', () => {
	beforeEach(() => {
		resetActiveConnection();
		clearSchemaCaches();
		setWebsitePreviewUrl('');
		vi.spyOn(console, 'log').mockImplementation(() => { });
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('builds deep populate paths dynamically from schema without hardcoding', () => {
		const paths = buildPopulateFields(blogSchema);
		expect(paths).toContain('coverImage');
		expect(paths).toContain('category');
		expect(paths).toContain('tags');
		expect(paths).toContain('seo');
		expect(paths).toContain('seo.metaImage');
		expect(paths).toContain('sections');
	});

	it('detects primary display field dynamically even when title does not exist', () => {
		expect(getPrimaryDisplayField(blogSchema)).toBe('title');
		expect(getPrimaryDisplayField(pollSchemaNoDraft)).toBe('question');
		expect(getPrimaryDisplayField(singleTypeSchema)).toBe('heroTitle');
		expect(getSearchableFields(pollSchemaNoDraft)).toEqual(['question']);
	});

	it('converts Strapi Blocks JSON to HTML and normalizes entries for editor', () => {
		const blocks = [
			{ type: 'heading', level: 2, children: [{ type: 'text', text: 'Intro' }] },
			{
				type: 'paragraph',
				children: [
					{ type: 'text', text: 'Hello ' },
					{ type: 'text', text: 'World', bold: true }
				]
			}
		];
		const html = strapiBlocksToHtml(blocks);
		expect(html).toContain('<h2>Intro</h2>');
		expect(html).toContain('<strong>World</strong>');

		const normalized = normalizeEntryForEditor(
			{
				title: 'My Blog',
				body: blocks,
				coverImage: { id: 12, url: '/uploads/cover.png', name: 'cover.png', mime: 'image/png' },
				category: { id: 4, documentId: 'cat-4', name: 'Engineering' },
				tags: [{ id: 1, documentId: 'tag-1', name: 'AI' }],
				seo: { metaTitle: 'SEO Title', metaImage: { id: 15, url: '/uploads/og.png', name: 'og.png' } }
			},
			blogSchema
		);

		expect(normalized.title).toBe('My Blog');
		expect(normalized.body).toContain('<h2>Intro</h2>');
		expect(normalized.coverImage).toMatchObject({ id: 12, name: 'cover.png' });
		expect(normalized.category).toMatchObject({ id: 4, label: 'Engineering' });
		expect(normalized.tags).toHaveLength(1);
		expect(normalized.seo.metaTitle).toBe('SEO Title');
		expect(normalized.seo.metaImage).toMatchObject({ id: 15 });
	});

	it('sanitizes XSS payloads from rich-text fields recursively', () => {
		const dirty = '<p onclick="alert(1)">Safe</p><script>steal()</script><a href="javascript:evil()">link</a>';
		const clean = sanitizeHtml(dirty);
		expect(clean).not.toContain('<script');
		expect(clean).not.toContain('onclick');
		expect(clean).not.toContain('javascript:');
		expect(clean).toContain('Safe');

		const sanitizedObj = sanitizePayloadBySchema(
			{
				title: 'Clean',
				sections: [{ heading: 'Sec 1', content: '<p>Ok</p><script>x()</script>' }]
			},
			blogSchema
		);
		expect(sanitizedObj.sections[0].content).not.toContain('<script');
	});

	it('lists paginated entries and supports single types with empty state', async () => {
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
			const urlStr = String(url);
			if (urlStr.includes('/api/blogs')) {
				return new Response(
					JSON.stringify({
						data: [
							{
								id: 1,
								documentId: 'doc-1',
								title: 'First Blog',
								createdAt: '2026-01-01T00:00:00Z',
								updatedAt: '2026-01-02T00:00:00Z',
								publishedAt: null
							}
						],
						meta: { pagination: { page: 1, pageSize: 15, pageCount: 2, total: 16 } }
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				);
			}
			if (urlStr.includes('/api/homepage')) {
				return new Response(JSON.stringify({ error: { status: 404 } }), { status: 404 });
			}
			return new Response('{}', { status: 200 });
		});

		const listRes = await listContentEntries(blogSchema, { page: 1, pageSize: 15, search: 'First' });
		expect(listRes.entries).toHaveLength(1);
		expect(listRes.entries[0].displayTitle).toBe('First Blog');
		expect(listRes.entries[0].status).toBe('draft');
		expect(listRes.pagination.pageCount).toBe(2);

		const singleRes = await listContentEntries(singleTypeSchema);
		expect(singleRes.entries).toHaveLength(0);
	});

	it('detects concurrent modifications via updatedAt and allows forced overwrite', async () => {
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, opts) => {
			if (!opts?.method || opts.method === 'GET') {
				return new Response(
					JSON.stringify({
						data: {
							id: 1,
							documentId: 'doc-1',
							title: 'Server Version',
							updatedAt: '2026-12-04T10:00:00Z'
						}
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				);
			}
			return new Response(
				JSON.stringify({
					data: {
						id: 1,
						documentId: 'doc-1',
						title: 'Updated Title',
						updatedAt: '2026-12-04T10:05:00Z',
						publishedAt: null
					}
				}),
				{ status: 200, headers: { 'Content-Type': 'application/json' } }
			);
		});

		await expect(
			saveContentEntry({
				schema: blogSchema,
				entryId: 'doc-1',
				data: { title: 'Updated Title' },
				action: 'draft',
				expectedUpdatedAt: '2026-12-04T09:00:00Z'
			})
		).rejects.toMatchObject({ errorCode: 'CONCURRENT_MODIFICATION', status: 409 });

		const saved = await saveContentEntry({
			schema: blogSchema,
			entryId: 'doc-1',
			data: { title: 'Updated Title' },
			action: 'draft',
			expectedUpdatedAt: '2026-12-04T09:00:00Z',
			force: true
		});
		expect(saved.status).toBe('draft');
		expect(saved.updatedAt).toBe('2026-12-04T10:05:00Z');
	});

	it('enforces backend permissions and Draft & Publish support on API endpoints', async () => {
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
			const urlStr = String(url);
			if (urlStr.includes('content-types')) {
				return new Response(
					JSON.stringify({
						data: [
							{
								uid: 'api::blog.blog',
								schema: { kind: 'collectionType', draftAndPublish: true, info: { singularName: 'blog', pluralName: 'blogs', displayName: 'Blog' }, attributes: { title: { type: 'string', required: true } } }
							},
							{
								uid: 'api::poll.poll',
								schema: { kind: 'collectionType', draftAndPublish: false, info: { singularName: 'poll', pluralName: 'polls', displayName: 'Poll' }, attributes: { question: { type: 'string', required: true } } }
							}
						]
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				);
			}
			if (urlStr.includes('components')) {
				return new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
			}
			return new Response('{}', { status: 200 });
		});

		const { GET: entriesGet } = await import('../src/routes/api/content-manager/entries/+server.js');
		const { POST: publishPost } = await import('../src/routes/api/content-manager/entry/publish/+server.js');

		// Marketing user cannot access api::poll.poll
		await expect(
			entriesGet({
				url: new URL('https://app.example.com/api/content-manager/entries?uid=api::poll.poll'),
				locals: { session: { role: 'marketing' } }
			})
		).rejects.toMatchObject({ status: 403 });

		// Super admin cannot publish a collection that has draftAndPublish: false
		const pubRes = await publishPost({
			request: new Request('https://app.example.com/api/content-manager/entry/publish', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ uid: 'api::poll.poll', id: 'poll-1', data: { question: 'Q?' } })
			}),
			locals: { session: { role: 'super_admin' } },
			getClientAddress: () => '127.0.0.1'
		});
		expect(pubRes.status).toBe(400);
		expect((await pubRes.json()).error.code).toBe('DRAFT_PUBLISH_NOT_SUPPORTED');
	});

	it('generates signed preview URLs without exposing Strapi tokens and reports unconfigured state honestly', async () => {
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
			const urlStr = String(url);
			if (urlStr.includes('content-types')) {
				return new Response(
					JSON.stringify({
						data: [
							{
								uid: 'api::blog.blog',
								schema: { kind: 'collectionType', draftAndPublish: true, info: { singularName: 'blog', pluralName: 'blogs', displayName: 'Blog' }, attributes: { title: { type: 'string' }, slug: { type: 'uid' } } }
							}
						]
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				);
			}
			if (urlStr.includes('components')) {
				return new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
			}
			return new Response('{}', { status: 200 });
		});

		const { POST: previewPost } = await import('../src/routes/api/content-manager/preview/+server.js');

		// 1. Mapped to testlifecycle when Strapi is testlifecycle
		setActiveConnection({
			strapiUrl: 'https://strapi-preprod.testlifecycle.com',
			apiToken: 'token-1'
		});
		expect(getWebsitePreviewUrl()).toBe('https://preprod.testlifecycle.com');
		const resTestLifecycle = await previewPost({
			request: new Request('https://app.example.com/api/content-manager/preview', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ uid: 'api::blog.blog', id: 'doc-1', slug: 'hello', data: { title: 'Hello' } })
			}),
			locals: { session: { role: 'super_admin' } }
		});
		const jsonTl = await resTestLifecycle.json();
		expect(jsonTl.mode).toBe('external_website');
		expect(jsonTl.directUrl).toBe('https://preprod.testlifecycle.com/post/hello');
		expect(jsonTl.iframeUrl).toBe(
			'/api/content-manager/preview/proxy?url=' +
			encodeURIComponent('https://preprod.testlifecycle.com/post/hello')
		);

		// 2. Automatically switches to 12thwonder when Strapi is switched to 12thwonder
		setActiveConnection({
			strapiUrl: 'https://strapi-preprod.12thwonder.com',
			apiToken: 'token-2'
		});
		expect(getWebsitePreviewUrl()).toBe('https://preprod-app.12thwonder.com');
		const res12w = await previewPost({
			request: new Request('https://app.example.com/api/content-manager/preview', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ uid: 'api::blog.blog', id: 'doc-1', slug: 'hello', data: { title: 'Hello' } })
			}),
			locals: { session: { role: 'super_admin' } }
		});
		const json12w = await res12w.json();
		expect(json12w.mode).toBe('external_website');
		expect(json12w.directUrl).toBe('https://preprod-app.12thwonder.com/post/hello');
		expect(json12w.iframeUrl).toBe(
			'/api/content-manager/preview/proxy?url=' +
			encodeURIComponent('https://preprod-app.12thwonder.com/post/hello')
		);
		expect(getAllAllowedPreviewOrigins()).toContain('https://preprod.testlifecycle.com');
		expect(getAllAllowedPreviewOrigins()).toContain('https://preprod-app.12thwonder.com');

		// 3. Explicit /api/preview override attaches HMAC signature without exposing Strapi token
		setWebsitePreviewUrl('https://website.example.com/api/preview');
		const res2 = await previewPost({
			request: new Request('https://app.example.com/api/content-manager/preview', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ uid: 'api::blog.blog', id: 'doc-1', slug: 'hello', status: 'draft', data: { title: 'Hello' } })
			}),
			locals: { session: { role: 'super_admin' } }
		});
		const json2 = await res2.json();
		expect(json2.mode).toBe('external_website');
		expect(json2.iframeUrl).toContain('https://website.example.com/api/preview');
		expect(json2.iframeUrl).toContain('sig=');
		expect(json2.iframeUrl).not.toContain(env.STRAPI_API_TOKEN);
		expect(JSON.stringify(json2)).not.toContain(env.STRAPI_API_TOKEN);
	});

	it('lists Strapi Media Library files cleanly', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
			new Response(
				JSON.stringify([
					{ id: 101, name: 'banner.jpg', url: '/uploads/banner.jpg', mime: 'image/jpeg' }
				]),
				{ status: 200, headers: { 'Content-Type': 'application/json' } }
			)
		);

		const mediaRes = await listStrapiMedia({ page: 1, pageSize: 20, search: 'banner' });
		expect(mediaRes.files).toHaveLength(1);
		expect(mediaRes.files[0]).toMatchObject({ id: 101, name: 'banner.jpg', url: '/uploads/banner.jpg' });
	});

	it('proxies allowed preview HTML with <base> injection and blocks unauthorized origins', async () => {
		const { GET: proxyGet, _rewritePreviewHtml } = await import(
			'../src/routes/api/content-manager/preview/proxy/+server.js'
		);

		const rewritten = _rewritePreviewHtml(
			'<html><head><meta http-equiv="X-Frame-Options" content="DENY"><title>Test</title></head><body>Hi</body></html>',
			'https://preprod.testlifecycle.com/post/my-post?tab=1',
			['https://preprod.testlifecycle.com', 'https://strapi-preprod.testlifecycle.com']
		);
		expect(rewritten).toContain('<base href="https://preprod.testlifecycle.com/">');
		expect(rewritten).toContain('DOCUFLOW_ORIGIN + PROXY_PATH');
		expect(rewritten).toContain('DOCUFLOW_ORIGIN + TARGET_PATH');
		expect(rewritten).toContain('"/post/my-post?tab=1"');
		expect(rewritten).toContain('XMLHttpRequest');
		expect(rewritten).toContain('https://strapi-preprod.testlifecycle.com');
		expect(rewritten).toContain('docuflow-preview-navigate');
		expect(rewritten).toContain('docuflow-select-element');
		expect(rewritten).toContain('docuflow-set-select-mode');
		expect(rewritten).toContain('normalizePreviewRoutePath');
		expect(rewritten).toContain('/suites/lims');
		expect(rewritten).not.toContain('X-Frame-Options');

		await expect(
			proxyGet({
				url: new URL(
					'https://app.example.com/api/content-manager/preview/proxy?url=https://evil-attacker.org/'
				),
				request: new Request('https://app.example.com/api/content-manager/preview/proxy')
			})
		).rejects.toMatchObject({ status: 403 });

		const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
			new Response('<html><head><title>TL</title></head><body><h1>TestLifecycle</h1></body></html>', {
				status: 200,
				headers: { 'Content-Type': 'text/html' }
			})
		);

		const okRes = await proxyGet({
			url: new URL(
				'https://app.example.com/api/content-manager/preview/proxy?url=' +
				encodeURIComponent('https://preprod.testlifecycle.com/')
			),
			request: new Request('https://app.example.com/api/content-manager/preview/proxy', {
				headers: { Authorization: 'Bearer website-public-token' }
			})
		});
		expect(okRes.status).toBe(200);
		const forwardedHeaders = new Headers(fetchSpy.mock.calls[0][1].headers);
		expect(forwardedHeaders.get('authorization')).toBe('Bearer website-public-token');
		const html = await okRes.text();
		expect(html).toContain('<base href="https://preprod.testlifecycle.com/">');
		expect(html).toContain('TestLifecycle');
	});

	it('forwards GraphQL POST requests cleanly with website origin and without HTML rewriting', async () => {
		const { POST: proxyPost } = await import(
			'../src/routes/api/content-manager/preview/proxy/+server.js'
		);

		setActiveConnection({
			strapiUrl: 'https://strapi-preprod.testlifecycle.com',
			apiToken: 'token-1'
		});

		const payload = JSON.stringify({
			query: 'query($slug: String) { titanBlogs(filters: { slug: { eq: $slug } }) { title } }',
			variables: { slug: 'ev-battery-safety' }
		});

		const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
			new Response(
				JSON.stringify({ data: { titanBlogs: [{ title: 'EV Battery Safety' }] } }),
				{ status: 200, headers: { 'Content-Type': 'application/json' } }
			)
		);

		const res = await proxyPost({
			url: new URL(
				'https://app.example.com/api/content-manager/preview/proxy?url=' +
				encodeURIComponent('https://strapi-preprod.testlifecycle.com/graphql')
			),
			request: new Request('https://app.example.com/api/content-manager/preview/proxy', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: payload
			})
		});

		expect(res.status).toBe(200);
		const callInit = fetchSpy.mock.calls[0][1];
		const forwardedHeaders = new Headers(callInit.headers);
		expect(forwardedHeaders.get('origin')).toBe('https://preprod.testlifecycle.com');
		expect(forwardedHeaders.get('referer')).toBe('https://preprod.testlifecycle.com/');
		expect(forwardedHeaders.get('content-type')).toBe('application/json');
		expect(forwardedHeaders.get('accept')).toBe('application/json, */*');
		expect(Buffer.from(callInit.body).toString('utf8')).toBe(payload);

		const json = await res.json();
		expect(json.data.titanBlogs[0].title).toBe('EV Battery Safety');
	});

	it('maps titan-* content types without titan prefix and maps resource-center via [eventType]/[slug]', () => {
		expect(resolvePreviewPagePath({ singularName: 'titan-functional' }, { slug: 'battery-testing' })).toBe(
			'/functional-test-area/battery-testing'
		);
		expect(resolvePreviewPagePath({ singularName: 'titan-industry-voices' }, { slug: 'ev-trends' })).toBe(
			'/industry-voices/ev-trends'
		);
		expect(resolvePreviewPagePath({ singularName: 'titan-solution' }, { slug: 'lab-automation' })).toBe(
			'/solutions/lab-automation'
		);
		expect(resolvePreviewPagePath({ singularName: 'titan-blog' }, { slug: 'my-blog' })).toBe(
			'/post/my-blog'
		);
		expect(resolvePreviewPagePath({ singularName: 'titan-case-study' }, { slug: 'my-case' })).toBe(
			'/casestudy-post/my-case'
		);
		expect(resolvePreviewPagePath({ singularName: 'titan-capabilities' }, { slug: 'thermal' })).toBe(
			'/capabilities/thermal'
		);
		expect(
			resolvePreviewPagePath(
				{ singularName: 'resource-center' },
				{ slug: 'q4-summit', eventType: 'Webinars' }
			)
		).toBe('/webinars/q4-summit');
		expect(
			resolvePreviewPagePath(
				{ singularName: 'titan-news-and-event' },
				{ slug: 'press-release', eventType: 'News and Events' }
			)
		).toBe('/news-and-events/press-release');
	});

	it('reverse-resolves website routes to Strapi entries and collections', async () => {
		const solutionSchema = {
			uid: 'api::titan-solution.titan-solution',
			kind: 'collectionType',
			displayName: 'Solutions',
			singularName: 'titan-solution',
			pluralName: 'titan-solutions',
			endpoint: 'titan-solutions',
			draftAndPublish: true,
			attributes: { title: { type: 'string' }, slug: { type: 'uid' } }
		};

		vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
			const urlStr = String(url);
			if (urlStr.includes('/api/blogs') && urlStr.includes('ev-battery-safety')) {
				return new Response(
					JSON.stringify({ data: [{ id: 7, documentId: 'blog-7', title: 'EV Safety', slug: 'ev-battery-safety' }] }),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				);
			}
			if (urlStr.includes('/api/titan-solutions') && urlStr.includes('lab-automation')) {
				return new Response(
					JSON.stringify({ data: [{ id: 9, documentId: 'sol-9', title: 'Lab Automation', slug: 'lab-automation' }] }),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				);
			}
			return new Response(JSON.stringify({ data: [] }), {
				status: 200,
				headers: { 'Content-Type': 'application/json' }
			});
		});

		const schemasMap = {
			'api::homepage.homepage': singleTypeSchema,
			'api::blog.blog': blogSchema,
			'api::titan-solution.titan-solution': solutionSchema
		};

		const homeMatch = await resolveRouteToContent('/', schemasMap);
		expect(homeMatch.matchType).toBe('entry');
		expect(homeMatch.schema.uid).toBe('api::homepage.homepage');

		const postMatch = await resolveRouteToContent('/post/ev-battery-safety', schemasMap);
		expect(postMatch.matchType).toBe('entry');
		expect(postMatch.schema.uid).toBe('api::blog.blog');
		expect(postMatch.entryId).toBe('blog-7');

		const solMatch = await resolveRouteToContent('/solutions/lab-automation', schemasMap);
		expect(solMatch.matchType).toBe('entry');
		expect(solMatch.schema.uid).toBe('api::titan-solution.titan-solution');
		expect(solMatch.entryId).toBe('sol-9');

		const listMatch = await resolveRouteToContent('/blog', schemasMap);
		expect(listMatch.matchType).toBe('collection');
		expect(listMatch.schema.uid).toBe('api::blog.blog');
	});

	it('supports browse-first preview POST without uid', async () => {
		const { POST: previewPost } = await import('../src/routes/api/content-manager/preview/+server.js');
		setActiveConnection({
			strapiUrl: 'https://strapi-preprod.testlifecycle.com',
			apiToken: 'token-1'
		});
		const res = await previewPost({
			request: new Request('https://app.example.com/api/content-manager/preview', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ customPath: '/' })
			}),
			locals: { session: { role: 'super_admin' } }
		});
		expect(res.status).toBe(200);
		const json = await res.json();
		expect(json.mode).toBe('external_website');
		expect(json.directUrl).toBe('https://preprod.testlifecycle.com/');
	});

	it('allows Cloudinary CDN images in media proxy without leaking Strapi token and blocks untrusted hosts', async () => {
		const { GET: mediaProxyGet } = await import(
			'../src/routes/api/content-manager/media/proxy/+server.js'
		);

		await expect(
			mediaProxyGet({
				url: new URL(
					'https://app.example.com/api/content-manager/media/proxy?path=' +
					encodeURIComponent('https://evil-attacker.org/secret.png')
				)
			})
		).rejects.toMatchObject({ status: 403 });

		const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
			new Response(new Uint8Array([137, 80, 78, 71]), {
				status: 200,
				headers: { 'Content-Type': 'image/png' }
			})
		);

		const res = await mediaProxyGet({
			url: new URL(
				'https://app.example.com/api/content-manager/media/proxy?path=' +
				encodeURIComponent('https://res.cloudinary.com/dbmqsvkwn/image/upload/v1/sample.png')
			)
		});
		expect(res.status).toBe(200);
		const forwardedHeaders = new Headers(fetchSpy.mock.calls[0][1].headers);
		expect(forwardedHeaders.get('authorization')).toBeNull();
	});

	it('maps Single Type routes for titan-benefits, write-for-us, industries, and suites cleanly', async () => {
		const singleSchemas = {
			'api::titan-benefit.titan-benefit': {
				uid: 'api::titan-benefit.titan-benefit',
				kind: 'singleType',
				displayName: 'Titan Benefits',
				singularName: 'titan-benefit',
				pluralName: 'titan-benefits',
				endpoint: 'titan-benefit'
			},
			'api::write-for-us.write-for-us': {
				uid: 'api::write-for-us.write-for-us',
				kind: 'singleType',
				displayName: 'Write For Us',
				singularName: 'write-for-us',
				pluralName: 'write-for-uss',
				endpoint: 'write-for-us'
			},
			'api::industry-oem.industry-oem': {
				uid: 'api::industry-oem.industry-oem',
				kind: 'singleType',
				displayName: 'OEMs',
				singularName: 'industry-oem',
				pluralName: 'industry-oems',
				endpoint: 'industry-oem'
			},
			'api::scm.scm': {
				uid: 'api::scm.scm',
				kind: 'singleType',
				displayName: 'SCM',
				singularName: 'scm',
				pluralName: 'scms',
				endpoint: 'scm'
			},
			'api::tic.tic': {
				uid: 'api::tic.tic',
				kind: 'singleType',
				displayName: 'TIC',
				singularName: 'tic',
				pluralName: 'tics',
				endpoint: 'tic'
			},
			'api::proving-ground.proving-ground': {
				uid: 'api::proving-ground.proving-ground',
				kind: 'singleType',
				displayName: 'Proving Ground',
				singularName: 'proving-ground',
				pluralName: 'proving-grounds',
				endpoint: 'proving-ground'
			},
			'api::suite-lims.suite-lims': {
				uid: 'api::suite-lims.suite-lims',
				kind: 'singleType',
				displayName: 'LIMS Suite',
				singularName: 'suite-lims',
				pluralName: 'suite-limss',
				endpoint: 'suite-lims'
			},
			'api::suite-analytics.suite-analytics': {
				uid: 'api::suite-analytics.suite-analytics',
				kind: 'singleType',
				displayName: 'Analytics Suite',
				singularName: 'suite-analytics',
				pluralName: 'suite-analyticss',
				endpoint: 'suite-analytics'
			},
			'api::suits-lims.suits-lims': {
				uid: 'api::suits-lims.suits-lims',
				kind: 'singleType',
				displayName: 'Suits LIMS',
				singularName: 'suits-lims',
				pluralName: 'suits-limss',
				endpoint: 'suits-lims'
			},
			'api::lims-aerospace.lims-aerospace': {
				uid: 'api::lims-aerospace.lims-aerospace',
				kind: 'singleType',
				displayName: 'LIMS Aerospace',
				singularName: 'lims-aerospace',
				pluralName: 'lims-aerospaces',
				endpoint: 'lims-aerospace'
			},
			'api::lims-automotive.lims-automotive': {
				uid: 'api::lims-automotive.lims-automotive',
				kind: 'singleType',
				displayName: 'LIMS Automotive',
				singularName: 'lims-automotive',
				pluralName: 'lims-automotives',
				endpoint: 'lims-automotive'
			},
			'api::industrypage-scm.industrypage-scm': {
				uid: 'api::industrypage-scm.industrypage-scm',
				kind: 'singleType',
				displayName: 'Industry Page SCM',
				singularName: 'industrypage-scm',
				pluralName: 'industrypage-scms',
				endpoint: 'industrypage-scm'
			},
			'api::landing-page-automotive-testing.landing-page-automotive-testing': {
				uid: 'api::landing-page-automotive-testing.landing-page-automotive-testing',
				kind: 'singleType',
				displayName: 'Automotive Testing TLM',
				singularName: 'landing-page-automotive-testing',
				pluralName: 'landing-page-automotive-testings',
				endpoint: 'landing-page-automotive-testing'
			},
			'api::landing-page-aviation-testing.landing-page-aviation-testing': {
				uid: 'api::landing-page-aviation-testing.landing-page-aviation-testing',
				kind: 'singleType',
				displayName: 'Aviation TLM',
				singularName: 'landing-page-aviation-testing',
				pluralName: 'landing-page-aviation-testings',
				endpoint: 'landing-page-aviation-testing'
			},
			'api::landing-page-marine-testing.landing-page-marine-testing': {
				uid: 'api::landing-page-marine-testing.landing-page-marine-testing',
				kind: 'singleType',
				displayName: 'Marine TLM',
				singularName: 'landing-page-marine-testing',
				pluralName: 'landing-page-marine-testings',
				endpoint: 'landing-page-marine-testing'
			},
			'api::landing-page-railway-industries.landing-page-railway-industries': {
				uid: 'api::landing-page-railway-industries.landing-page-railway-industries',
				kind: 'singleType',
				displayName: 'Railway Industries',
				singularName: 'landing-page-railway-industries',
				pluralName: 'landing-page-railway-industriess',
				endpoint: 'landing-page-railway-industries'
			},
			'api::landing-page-consumer-electronics-testing.landing-page-consumer-electronics-testing': {
				uid: 'api::landing-page-consumer-electronics-testing.landing-page-consumer-electronics-testing',
				kind: 'singleType',
				displayName: 'Consumer Electronics Testing',
				singularName: 'landing-page-consumer-electronics-testing',
				pluralName: 'landing-page-consumer-electronics-testings',
				endpoint: 'landing-page-consumer-electronics-testing'
			},
			'api::landing-page-crash-testing.landing-page-crash-testing': {
				uid: 'api::landing-page-crash-testing.landing-page-crash-testing',
				kind: 'singleType',
				displayName: 'Crash Testing',
				singularName: 'landing-page-crash-testing',
				pluralName: 'landing-page-crash-testings',
				endpoint: 'landing-page-crash-testing'
			},
			'api::landing-page-gym-equipment.landing-page-gym-equipment': {
				uid: 'api::landing-page-gym-equipment.landing-page-gym-equipment',
				kind: 'singleType',
				displayName: 'Gym Equipment',
				singularName: 'landing-page-gym-equipment',
				pluralName: 'landing-page-gym-equipments',
				endpoint: 'landing-page-gym-equipment'
			}
		};

		const checks = [
			['/titan-benefits', 'api::titan-benefit.titan-benefit'],
			['/write-for-us', 'api::write-for-us.write-for-us'],
			['/industries/oems', 'api::industry-oem.industry-oem'],
			['/industries/tic', 'api::tic.tic'],
			['/industries/proving-ground', 'api::proving-ground.proving-ground'],
			['/suites/lims', 'api::suits-lims.suits-lims'],
			['/suites/analytics', 'api::suite-analytics.suite-analytics'],
			['/lims/aerospace', 'api::lims-aerospace.lims-aerospace'],
			['/lims/automotive', 'api::lims-automotive.lims-automotive'],
			['/platform/SCM', 'api::industrypage-scm.industrypage-scm'],
			['/industry/automotive-testing-tlm', 'api::landing-page-automotive-testing.landing-page-automotive-testing'],
			['/industry/aviation-tlm', 'api::landing-page-aviation-testing.landing-page-aviation-testing'],
			['/industry/marine-tlm', 'api::landing-page-marine-testing.landing-page-marine-testing'],
			['/landing-page/Railway-industries', 'api::landing-page-railway-industries.landing-page-railway-industries'],
			['/landing-page/Consumer-Electronics-Testing', 'api::landing-page-consumer-electronics-testing.landing-page-consumer-electronics-testing'],
			['/landing-page/Crash-Testing', 'api::landing-page-crash-testing.landing-page-crash-testing'],
			['/landing-page/Gym-Equipment', 'api::landing-page-gym-equipment.landing-page-gym-equipment']
		];

		for (const [routePath, expectedUid] of checks) {
			const match = await resolveRouteToContent(routePath, singleSchemas);
			expect(match.matchType).toBe('entry');
			expect(match.schema?.uid).toBe(expectedUid);
			expect(match.schema?.kind).toBe('singleType');
		}

		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'titan-benefit' })
		).toBe('/titan-benefits');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'write-us' })
		).toBe('/write-for-us');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'suite-lims' })
		).toBe('/suites/lims');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'suits-lims' })
		).toBe('/suites/lims');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'suits-lims' }, { slug: '/suite/lims/' })
		).toBe('/suites/lims');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'lims' })
		).toBe('/lims');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'lims-aerospace' })
		).toBe('/lims/aerospace');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'lims-automotive' })
		).toBe('/lims/automotive');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'industrypage-scm' })
		).toBe('/platform/SCM');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'landing-page-automotive-testing' })
		).toBe('/industry/automotive-testing-tlm');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'landing-page-aviation-testing' })
		).toBe('/industry/aviation-tlm');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'landing-page-marine-testing' })
		).toBe('/industry/marine-tlm');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'landing-page-railway-industries' })
		).toBe('/landing-page/Railway-industries');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'landing-page-consumer-electronics-testing' })
		).toBe('/landing-page/Consumer-Electronics-Testing');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'landing-page-crash-testing' })
		).toBe('/landing-page/Crash-Testing');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'landing-page-gym-equipment' })
		).toBe('/landing-page/Gym-Equipment');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'industry-oem' })
		).toBe('/industries/oems');
		expect(
			resolvePreviewPagePath({ kind: 'singleType', singularName: 'proving-ground' })
		).toBe('/industries/proving-ground');
	});

	it('matches clicked preview elements (text, rich text, nested components, and media) to Strapi fields', async () => {
		const { findMatchingFields, resolvePinnedEditorTarget } = await import('../src/lib/shared/field-matcher.js');

		const schema = {
			attributes: {
				title: { type: 'string' },
				description: { type: 'text' },
				content: { type: 'richtext' },
				heroImage: { type: 'media' },
				sections: {
					type: 'dynamiczone',
					schemas: {
						'sections.cta': {
							attributes: {
								heading: { type: 'string' },
								buttonLabel: { type: 'string' }
							}
						}
					}
				}
			}
		};
		const formData = {
			title: 'Tired of [highlight]managing intricate[/highlight] test plans',
			description: 'Comprehensive thermal runaway and abuse testing.',
			content: '<p>Learn how <strong>TITAN TLM</strong> automates compliance.</p>',
			heroImage: { url: 'https://res.cloudinary.com/demo/image/upload/v1/battery-hero.png', alternativeText: 'Battery Rig' },
			sections: [
				{ __component: 'sections.cta', heading: 'Request a Demo', buttonLabel: 'Book Now' }
			]
		};

		const titleMatches = findMatchingFields(formData, schema, { text: 'Tired of managing intricate test plans' });
		expect(titleMatches[0]?.topKey).toBe('title');
		expect(titleMatches[0]?.score).toBe(100);

		const richMatches = findMatchingFields(formData, schema, { text: 'TITAN TLM automates compliance' });
		expect(richMatches[0]?.topKey).toBe('content');

		const zoneMatches = findMatchingFields(formData, schema, { text: 'Book Now' });
		expect(zoneMatches[0]?.topKey).toBe('sections');
		expect(zoneMatches[0]?.path).toBe('sections[0].buttonLabel');

		const pinned = resolvePinnedEditorTarget(formData, schema, zoneMatches[0]);
		expect(pinned?.targetData).toBe(formData.sections[0]);
		expect(Object.keys(pinned?.targetSchema?.attributes || {})).toEqual(['buttonLabel']);

		const mediaMatches = findMatchingFields(formData, schema, {
			src: '/api/content-manager/media/proxy?path=' + encodeURIComponent('https://res.cloudinary.com/demo/image/upload/v1/battery-hero.png'),
			alt: 'Battery Rig'
		});
		expect(mediaMatches[0]?.topKey).toBe('heroImage');
	});

	it('deep-populates Dynamic Zones safely, falls back on 400, and detects published status in Strapi 5', async () => {
		const schema = {
			uid: 'api::landing.landing',
			kind: 'singleType',
			singularName: 'landing',
			pluralName: 'landings',
			endpoint: 'landing',
			draftAndPublish: true,
			attributes: {
				title: { type: 'string' },
				sections: {
					type: 'dynamiczone',
					schemas: {
						'blocks.hero': {
							attributes: {
								heading: { type: 'string' },
								banner: { type: 'media' },
								button: {
									type: 'component',
									schema: {
										attributes: {
											name: { type: 'string' },
											link: { type: 'string' }
										}
									}
								}
							}
						},
						'blocks.simple': {
							attributes: {
								body: { type: 'text' }
							}
						}
					}
				}
			}
		};

		const populateParams = buildDeepPopulateParams(schema);
		expect(populateParams['populate[sections][on][blocks.hero][populate][banner]']).toBe('true');
		expect(populateParams['populate[sections][on][blocks.hero][populate][button]']).toBe('true');
		expect(populateParams['populate[sections][on][blocks.simple]']).toBe('true');

		let sawBaseWildcard = false;
		let sawTargetedDz = false;
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
			const urlStr = String(url);
			if (urlStr.includes('status=published')) {
				return new Response(
					JSON.stringify({
						data: {
							id: 1,
							documentId: 'doc-landing',
							title: 'Published Landing',
							publishedAt: '2026-12-07T10:00:00.000Z'
						}
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				);
			}
			if (urlStr.includes('populate%5Bsections%5D=true')) {
				sawBaseWildcard = true;
				return new Response(
					JSON.stringify({
						data: {
							id: 1,
							documentId: 'doc-landing',
							title: 'Draft Landing',
							publishedAt: null,
							sections: [{ __component: 'blocks.hero', heading: 'Hi' }]
						}
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				);
			}
			if (urlStr.includes('populate%5Bsections%5D%5Bon%5D%5Bblocks.hero%5D%5Bpopulate%5D%5Bbanner%5D=true')) {
				sawTargetedDz = true;
				return new Response(
					JSON.stringify({
						data: {
							id: 1,
							documentId: 'doc-landing',
							title: 'Draft Landing',
							publishedAt: null,
							sections: [
								{
									__component: 'blocks.hero',
									heading: 'Hi',
									button: { name: 'Book Demo', link: '/demo' }
								}
							]
						}
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				);
			}
			return new Response(
				JSON.stringify({
					data: {
						id: 1,
						documentId: 'doc-landing',
						title: 'Draft Landing',
						publishedAt: null
					}
				}),
				{ status: 200, headers: { 'Content-Type': 'application/json' } }
			);
		});

		const detail = await getContentEntryDetail(schema, null, { status: 'draft' });
		expect(sawBaseWildcard).toBe(true);
		expect(sawTargetedDz).toBe(true);
		expect(detail?.formData?.sections?.[0]?.button?.name).toBe('Book Demo');
		expect(detail?.status).toBe('published');
		expect(detail?.publishedAt).toBe('2026-12-07T10:00:00.000Z');
	});

	it('populates nested component media/blocks (depth >= 2) and merges flat dot-notation fallback cleanly', async () => {
		const schema = {
			uid: 'api::titan-lims-aerospace.titan-lims-aerospace',
			kind: 'singleType',
			singularName: 'titan-lims-aerospace',
			endpoint: 'titan-lims-aerospace',
			draftAndPublish: false,
			attributes: {
				scheduleSystem: {
					type: 'component',
					repeatable: false,
					schema: {
						attributes: {
							title: { type: 'string' },
							image: { type: 'media', multiple: false },
							contentBlocks: {
								type: 'component',
								repeatable: true,
								schema: {
									attributes: {
										heading: { type: 'string' },
										image: { type: 'media', multiple: false }
									}
								}
							}
						}
					}
				}
			}
		};

		vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
			const urlStr = String(url);
			// Flat dot-notation fetch returns deep nested media inside contentBlocks
			if (urlStr.includes('scheduleSystem.contentBlocks.image')) {
				return new Response(
					JSON.stringify({
						data: {
							id: 10,
							documentId: 'doc-aero',
							scheduleSystem: {
								title: 'Schedule System',
								image: { id: 50, name: 'schedule.png', url: '/uploads/schedule.png' },
								contentBlocks: [
									{
										heading: 'Block 1',
										image: { id: 51, name: 'block1.png', url: '/uploads/block1.png' }
									}
								]
							}
						}
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				);
			}
			// Structured base populate returns base scheduleSystem without deep block image
			return new Response(
				JSON.stringify({
					data: {
						id: 10,
						documentId: 'doc-aero',
						scheduleSystem: {
							title: 'Schedule System',
							image: { id: 50, name: 'schedule.png', url: '/uploads/schedule.png' },
							contentBlocks: [{ heading: 'Block 1' }]
						}
					}
				}),
				{ status: 200, headers: { 'Content-Type': 'application/json' } }
			);
		});

		const detail = await getContentEntryDetail(schema, null, { status: 'draft' });
		expect(detail?.formData?.scheduleSystem?.image?.url).toBe('/uploads/schedule.png');
		expect(detail?.formData?.scheduleSystem?.contentBlocks?.[0]?.heading).toBe('Block 1');
		expect(detail?.formData?.scheduleSystem?.contentBlocks?.[0]?.image?.url).toBe('/uploads/block1.png');
	});
});
