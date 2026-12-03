import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { Document, Packer, Paragraph, HeadingLevel } from 'docx';

const mocks = vi.hoisted(() => ({
	env: {
		DATA_DIR: '',
		STRAPI_URL: 'https://cms.example.com',
		MARKETING_CONTENT_TYPE_UIDS: 'api::article.article',
		MAX_UPLOAD_MB: 100
	},
	schema: null,
	adapter: null
}));
vi.mock('../src/lib/server/env.js', () => ({ getEnv: () => mocks.env }));
vi.mock('../src/lib/server/schema/resolve.js', () => ({
	getContentTypeSchema: vi.fn(async () => mocks.schema)
}));
vi.mock('../src/lib/server/strapi/adapter.js', () => ({
	getStrapiAdapter: async () => mocks.adapter
}));
vi.mock('../src/lib/server/strapi/connection.js', () => ({
	getActiveConnection: () => ({ strapiUrl: mocks.env.STRAPI_URL })
}));
vi.mock('../src/lib/server/strapi/client.js', () => ({
	strapiFetch: vi.fn(async () => ({ data: { id: 1, documentId: 'doc-1', updatedAt: 'remote-1' } }))
}));
vi.mock('../src/lib/server/strapi/media.js', () => ({
	uploadMedia: vi.fn(async () => ({ id: 9, url: '/uploads/cover.png' }))
}));
vi.mock('../src/lib/server/smart-publishing/sites.js', () => ({
	pageLinks: () => ({ previewUrl: '', websiteUrl: '' }),
	refreshWebsite: vi.fn(async () => ({ status: 'requested', message: 'Refresh requested.' }))
}));
vi.mock('../src/lib/server/recognition/schema-loader.js', () => ({
	loadSmartPublishingSchemas: async () => ({
		source: 'live_strapi',
		contentTypes: [
			{
				uid: 'api::article.article',
				displayName: 'Article',
				schema: mocks.schema,
				isTestOnlySchema: false
			}
		]
	})
}));

import {
	createPage,
	readPage,
	changePage,
	listPages
} from '../src/lib/server/smart-publishing/store.js';
import {
	publishPage,
	publicPage,
	validatePage
} from '../src/lib/server/smart-publishing/publisher.js';
import { PUT, GET } from '../src/routes/api/smart-publishing/pages/[id]/+server.js';
import { POST as processDocument } from '../src/routes/api/smart-publishing/process/+server.js';
import { uploadMedia } from '../src/lib/server/strapi/media.js';
import { strapiFetch } from '../src/lib/server/strapi/client.js';
import { refreshWebsite } from '../src/lib/server/smart-publishing/sites.js';

const admin = { user: 'Editor', role: 'super_admin' };
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docuflow-workspace-'));
let counter = 0;
beforeEach(() => {
	vi.clearAllMocks();
	mocks.env.DATA_DIR = path.join(root, String(counter++));
	mocks.env.STRAPI_URL = 'https://cms.example.com';
	mocks.schema = {
		uid: 'api::article.article',
		displayName: 'Article',
		singularName: 'article',
		pluralName: 'articles',
		kind: 'collectionType',
		attributes: {
			title: { type: 'string', required: true },
			slug: { type: 'uid', required: true },
			content: { type: 'blocks' },
			cover: { type: 'media', multiple: false }
		}
	};
	mocks.adapter = {
		version: '5',
		findByField: vi.fn(async () => null),
		create: vi.fn(async () => ({
			id: 1,
			documentId: 'doc-1',
			attributes: { updatedAt: 'remote-1' }
		})),
		update: vi.fn(async () => ({
			id: 1,
			documentId: 'doc-1',
			attributes: { updatedAt: 'remote-1' }
		})),
		publish: vi.fn(async () => ({
			attributes: { publishedAt: '2026-12-01T00:00:00.000Z', updatedAt: 'remote-1' }
		})),
		normalizeEntry: (res) => ({
			id: res.data.id,
			documentId: res.data.documentId,
			attributes: res.data
		}),
		adminLink: () => 'https://cms.example.com/admin'
	};
	vi.mocked(strapiFetch).mockResolvedValue({
		data: { id: 1, documentId: 'doc-1', updatedAt: 'remote-1' }
	});
	vi.mocked(refreshWebsite).mockResolvedValue({
		status: 'requested',
		message: 'Refresh requested.'
	});
});
// The unique test-owned directory is intentionally retained for inspection in OS temp.
afterAll(() => {
	/* No application or user data is removed. */
});
function prepare(overrides = {}) {
	return createPage(
		{
			website: '12thWonder',
			contentTypeUid: mocks.schema.uid,
			contentTypeDisplayName: 'Article',
			schema: mocks.schema,
			mappingResult: {
				payload: {
					title: 'Test article',
					slug: 'test-article',
					content: [{ type: 'paragraph', children: [{ type: 'text', text: 'Body copy' }] }]
				}
			},
			validation: { publicationEligibility: { dryRunEligible: true } },
			assets: [],
			...overrides
		},
		admin,
		mocks.env.STRAPI_URL
	);
}
async function request(page, body, session = admin) {
	return PUT(
		/** @type {any} */ ({
			params: { id: page.id },
			locals: { session },
			getClientAddress: () => `test-${counter++}`,
			request: new Request('http://localhost/api/page', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ revision: page.revision, ...body })
			})
		})
	);
}

describe('Smart Publishing workspace', () => {
	it('persists a real uploaded DOCX and can reopen editable mapped content', async () => {
		const buffer = await Packer.toBuffer(
			new Document({
				sections: [
					{
						children: [
							new Paragraph({ text: 'A portable test article', heading: HeadingLevel.TITLE }),
							new Paragraph('A useful introduction for the article.'),
							new Paragraph({ text: 'First section', heading: HeadingLevel.HEADING_1 }),
							new Paragraph('The section contains our document content.')
						]
					}
				]
			})
		);
		const form = new FormData();
		form.set('website', '12thWonder');
		form.set('contentTypeUid', mocks.schema.uid);
		form.set('file', new File([new Uint8Array(buffer)], 'article.docx'));
		form.set('persist', 'true');
		const response = await processDocument(
			/** @type {any} */ ({
				request: new Request('http://localhost/process', { method: 'POST', body: form }),
				locals: { session: admin }
			})
		);
		const body = await response.json();
		expect(response.status, JSON.stringify(body)).toBe(200);
		expect(body.page.id).toBeTruthy();
		expect(body.page.payload.title).toBeTruthy();
		expect(readPage(body.page.id, admin).payload).toEqual(body.page.payload);
		expect(mocks.adapter.create).not.toHaveBeenCalled();
	});
	it('saves edits, rejects stale revisions, and restores previous content without publishing', async () => {
		const page = prepare();
		const res = await request(page, {
			action: 'save',
			payload: { ...page.payload, title: 'Changed title' }
		});
		expect(res.status).toBe(200);
		const changed = await res.json();
		expect(changed.revision).toBe(2);
		expect((await request(page, { action: 'save', payload: page.payload })).status).toBe(409);
		const restored = await request(changed, { action: 'restore', restoreRevision: 1 });
		expect((await restored.json()).payload.title).toBe('Test article');
		expect(mocks.adapter.create).not.toHaveBeenCalled();
	});
	it('requires authentication and filters pages by content-type permission', async () => {
		const page = prepare();
		expect(
			(await GET(/** @type {any} */ ({ params: { id: page.id }, locals: { session: null } })))
				.status
		).toBe(401);
		expect(() => readPage(page.id, { role: 'unknown' })).toThrow('access');
		expect(listPages({ role: 'unknown' })).toEqual([]);
		expect((await request(page, { action: 'publish', payload: page.payload }, null)).status).toBe(
			401
		);
	});
	it('refuses CMS writes without explicit approval', async () => {
		const page = prepare();
		expect((await request(page, { action: 'publish', payload: page.payload })).status).toBe(400);
		expect(mocks.adapter.create).not.toHaveBeenCalled();
	});
	it('publishes, records the CMS document ID, and requests website refresh', async () => {
		const page = prepare();
		const result = await publishPage(page, admin);
		expect(result.status).toBe('published');
		expect(result.entry.documentId).toBe('doc-1');
		expect(mocks.adapter.create).toHaveBeenCalledWith(
			'articles',
			expect.objectContaining({ title: 'Test article' }),
			{ draft: true, isSingleType: false }
		);
		expect(mocks.adapter.publish).toHaveBeenCalledWith('articles', 'doc-1', {
			isSingleType: false
		});
		expect(refreshWebsite).toHaveBeenCalledOnce();
	});
	it('retries a failed publish against its saved draft instead of creating another page', async () => {
		const page = prepare();
		mocks.adapter.publish.mockRejectedValueOnce(new Error('CMS unavailable'));
		await expect(publishPage(page, admin)).rejects.toThrow('CMS unavailable');
		const saved = readPage(page.id, admin);
		expect(saved.entry.documentId).toBe('doc-1');
		await publishPage(saved, admin);
		expect(mocks.adapter.create).toHaveBeenCalledOnce();
		expect(mocks.adapter.update).toHaveBeenCalledOnce();
	});
	it('blocks duplicate pages, schema drift, and switched CMS destinations', async () => {
		const page = prepare();
		mocks.adapter.findByField.mockResolvedValueOnce({ documentId: 'another' });
		await expect(publishPage(page, admin)).rejects.toThrow('already exists');
		mocks.schema = {
			...mocks.schema,
			attributes: { ...mocks.schema.attributes, extra: { type: 'text' } }
		};
		await expect(publishPage(page, admin)).rejects.toThrow('fields changed');
		mocks.env.STRAPI_URL = 'https://another.example.com';
		await expect(publishPage(page, admin)).rejects.toThrow('connection changed');
		expect(mocks.adapter.create).not.toHaveBeenCalled();
	});
	it('blocks automatic publishing when recognition requires review', async () => {
		const page = prepare({ validation: { publicationEligibility: { dryRunEligible: false } } });
		await expect(publishPage(page, admin, { automatic: true })).rejects.toThrow('needs a preview');
		expect(mocks.adapter.create).not.toHaveBeenCalled();
	});
	it('allows automatic publishing for eligible documents only', async () => {
		const page = prepare();
		expect((await publishPage(page, admin, { automatic: true })).status).toBe('published');
	});
	it('keeps CMS draft saving separate from publication', async () => {
		const page = prepare();
		expect((await publishPage(page, admin, { draft: true })).status).toBe('draft');
		expect(mocks.adapter.publish).not.toHaveBeenCalled();
		expect(refreshWebsite).not.toHaveBeenCalled();
	});
	it('does not report publication when the CMS returns an unconfirmed draft', async () => {
		const page = prepare();
		mocks.adapter.publish.mockResolvedValueOnce({ attributes: { publishedAt: null } });
		await expect(publishPage(page, admin)).rejects.toThrow('did not confirm');
		expect(readPage(page.id, admin).status).toBe('draft');
	});
	it('does not silently publish when draft support is disabled', async () => {
		mocks.schema.draftAndPublish = false;
		const page = prepare();
		await expect(publishPage(page, admin, { draft: true })).rejects.toThrow(
			'does not support drafts'
		);
		expect(mocks.adapter.create).not.toHaveBeenCalled();
	});
	it('does not unpublish a v4 page when saving a separate draft is requested', async () => {
		const page = prepare();
		page.lastPublishedAt = new Date().toISOString();
		page.status = 'unpublished_changes';
		mocks.adapter.version = '4';
		await expect(publishPage(page, admin, { draft: true })).rejects.toThrow('separate draft');
		expect(mocks.adapter.update).not.toHaveBeenCalled();
	});
	it('detects external edits in Strapi before overwriting them', async () => {
		const page = prepare();
		page.entry = { id: 1, documentId: 'doc-1', updatedAt: 'older' };
		await expect(publishPage(page, admin)).rejects.toThrow('edited directly in Strapi');
		expect(mocks.adapter.update).not.toHaveBeenCalled();
	});
	it('blocks invalid fields and unsafe content and does not return binary assets', async () => {
		const page = prepare({
			assets: [{ id: 'cover', base64: 'secret-binary', filename: 'cover.png' }]
		});
		expect(
			validatePage(page, { title: '', slug: 'test', injected: 'field' }).length
		).toBeGreaterThan(0);
		expect(validatePage(page, { ...page.payload, title: '<script>alert(1)</script>' })).toContain(
			'Remove unsafe HTML or links before publishing.'
		);
		expect(JSON.stringify(publicPage(page))).not.toContain('secret-binary');
		expect(publicPage(page).destination).toBeUndefined();
	});
	it('persists uploaded image IDs across a failed CMS write', async () => {
		const page = prepare({
			assets: [
				{
					id: 'cover',
					filename: 'cover.png',
					mimeType: 'image/png',
					base64:
						'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX9sAAAAASUVORK5CYII='
				}
			]
		});
		page.payload.cover = { localAsset: 'cover' };
		mocks.adapter.create.mockRejectedValueOnce(new Error('Temporary failure'));
		await expect(publishPage(page, admin)).rejects.toThrow('Temporary failure');
		await publishPage(readPage(page.id, admin), admin);
		expect(uploadMedia).toHaveBeenCalledOnce();
	});
	it('reports website refresh failure without losing published state', async () => {
		vi.mocked(refreshWebsite).mockResolvedValueOnce({
			status: 'failed',
			message: 'Retry refresh.'
		});
		const page = prepare(),
			result = await publishPage(page, admin);
		expect(result.status).toBe('published');
		expect(result.websiteRefresh.status).toBe('failed');
	});
	it('prevents concurrent writes to the same page', async () => {
		const page = prepare();
		let release = () => {};
		const blocker = new Promise((resolve) => (release = () => resolve(null)));
		const first = changePage(page.id, admin, 1, () => blocker);
		await expect(changePage(page.id, admin, 1, async () => null)).rejects.toThrow('being saved');
		release();
		await first;
	});
});
