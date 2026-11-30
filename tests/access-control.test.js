import { afterEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({
	APP_PASSWORD: 'admin-test-password',
	SUPER_ADMIN_USERNAME: 'superadmin',
	MARKETING_USERNAME: 'marketing',
	MARKETING_PASSWORD: 'marketing-test-password',
	MARKETING_CONTENT_TYPE_UIDS:
		'api::article.article,api::blog.blog,api::casestudy.casestudy,api::titan-blog.titan-blog,api::titan-case-study.titan-case-study,api::titan-news-and-event.titan-news-and-event',
	SESSION_SECRET: 'a-test-secret-that-is-at-least-32-characters'
}));
const discoveredSchemas = vi.hoisted(() => ({ types: null }));
const activeConnection = vi.hoisted(() => ({
	strapiUrl: 'https://cms.example.com',
	apiToken: 'test-token',
	version: '5'
}));
vi.mock('../src/lib/server/env.js', () => ({ getEnv: () => env }));
vi.mock('$app/env', () => ({ building: true }));
vi.mock('../src/lib/server/jobs/retention.js', () => ({ startJobCleanup: vi.fn() }));
vi.mock('../src/lib/server/jobs/store.js', () => ({
	getJob: (id) => ({ id, contentTypeUid: id === 'allowed' ? 'api::blog.blog' : 'api::sale.sale' }),
	beginJobActivity: () => () => {},
	updateJobState: vi.fn(),
	listJobs: () => [
		{ id: 'allowed', contentTypeUid: 'api::blog.blog' },
		{ id: 'restricted', contentTypeUid: 'api::sale.sale' }
	]
}));
vi.mock('../src/lib/server/schema/resolve.js', () => ({
	resolveAvailableSchemas: async () => ({
		contentTypes: discoveredSchemas.types || {
			'api::blog.blog': { uid: 'api::blog.blog' },
			'api::sale.sale': { uid: 'api::sale.sale' }
		},
		contentTypesCount: 2
	}),
	getContentTypeSchema: vi.fn(async (uid) => {
		const name = uid.split('.')[1];
		return { uid, kind: 'collectionType', singularName: name, pluralName: name + 's' };
	})
}));
vi.mock('../src/lib/server/strapi/connection.js', () => ({
	getActiveConnection: () => activeConnection,
	resolveStrapiConnection: (body) => ({
		strapiUrl: body.strapiUrl || activeConnection.strapiUrl,
		apiToken: body.apiToken || activeConnection.apiToken
	}),
	testStrapiConnection: vi.fn(async ({ strapiUrl }) => ({
		success: true,
		normalizedUrl: strapiUrl,
		version: '5'
	})),
	setActiveConnection: vi.fn((value) => Object.assign(activeConnection, value))
}));
vi.mock('../src/lib/server/strapi/relations.js', () => ({
	searchRelations: vi.fn(async () => [])
}));

import {
	authenticateUser,
	createSessionToken,
	verifySessionToken
} from '../src/lib/server/security/auth.js';
import { canAccessContentType, filterJobs } from '../src/lib/server/security/permissions.js';
import { handle } from '../src/hooks.server.js';
import { GET as schemaGETHandler } from '../src/routes/api/schema/+server.js';
import { GET as jobsGETHandler } from '../src/routes/api/jobs/+server.js';
import { POST as uploadPOSTHandler } from '../src/routes/api/jobs/+server.js';
import { GET as relationsGETHandler } from '../src/routes/api/strapi/relations/+server.js';
import { searchRelations } from '../src/lib/server/strapi/relations.js';
import { load as settingsLoad } from '../src/routes/settings/+page.server.js';
import { POST as connectionPOST } from '../src/routes/api/strapi/test/+server.js';
import { load as loginLoad, actions as loginActions } from '../src/routes/login/+page.server.js';
import { registerUploadedSchema } from '../src/lib/server/schema/loader-upload.js';
import { POST as schemaPOSTHandler } from '../src/routes/api/schema/+server.js';
import { POST as extractPOSTHandler } from '../src/routes/api/jobs/[id]/extract/+server.js';
import { updateJobState } from '../src/lib/server/jobs/store.js';
import { getContentTypeSchema } from '../src/lib/server/schema/resolve.js';

vi.mock('../src/lib/server/strapi/detect-version.js', () => ({
	detectStrapiVersion: async () => '5'
}));
vi.mock('../src/lib/server/schema/loader-upload.js', async (importOriginal) => ({
	...(await importOriginal()),
	registerUploadedSchema: vi.fn((schema) => ({
		...schema,
		uid: schema.uid || `api::${schema.info.singularName}.${schema.info.singularName}`
	}))
}));

const schemaPOST = (event) => schemaPOSTHandler(/** @type {any} */ (event));
const schemaGET = (event) => schemaGETHandler(/** @type {any} */ (event));
const jobsGET = (event) => jobsGETHandler(/** @type {any} */ (event));
const uploadPOST = (event) => uploadPOSTHandler(/** @type {any} */ (event));
const relationsGET = (event) => relationsGETHandler(/** @type {any} */ (event));

const marketing = { user: 'marketing', role: 'marketing' };
const admin = { user: 'superadmin', role: 'super_admin' };
afterEach(() => {
	discoveredSchemas.types = null;
	vi.restoreAllMocks();
});

describe('Role authentication', () => {
	it('assigns roles from credentials and rejects cross-account passwords', () => {
		expect(authenticateUser('superadmin', env.APP_PASSWORD)).toEqual(admin);
		expect(authenticateUser('marketing', env.MARKETING_PASSWORD)).toEqual(marketing);
		expect(authenticateUser('marketing', env.APP_PASSWORD)).toBeNull();
		expect(authenticateUser('superadmin', env.MARKETING_PASSWORD)).toBeNull();
		expect(authenticateUser(null, env.APP_PASSWORD)).toBeNull();
	});
	it('disables marketing when no password is configured', () => {
		const password = env.MARKETING_PASSWORD;
		try {
			env.MARKETING_PASSWORD = '';
			expect(authenticateUser('marketing', '')).toBeNull();
		} finally {
			env.MARKETING_PASSWORD = password;
		}
	});
	it('accepts signed roles and rejects tampering, expired and legacy sessions', () => {
		const token = createSessionToken(marketing);
		expect(verifySessionToken(token)).toMatchObject(marketing);
		expect(verifySessionToken(token + 'x')).toBeNull();
		expect(verifySessionToken(createSessionToken({ user: 'operator' }))).toBeNull();
		expect(verifySessionToken(createSessionToken({ role: 'unknown' }))).toBeNull();
		vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 8 * 24 * 60 * 60 * 1000);
		expect(verifySessionToken(token)).toBeNull();
	});
});

describe('Content restrictions', () => {
	it.each([
		'api::blog.blog',
		'api::article.article',
		'api::casestudy.casestudy',
		'api::titan-blog.titan-blog',
		'api::titan-case-study.titan-case-study',
		'api::titan-news-and-event.titan-news-and-event'
	])('allows marketing content %s', (uid) => {
		expect(canAccessContentType(marketing, uid)).toBe(true);
	});
	it.each([
		'api::sale.sale',
		'plugin::users-permissions.user',
		'blogs',
		'api::blog.blog/other',
		'api::titan-blog-category.titan-blog-category',
		'api::other-blog.other-blog'
	])('blocks other UIDs %s', (uid) => {
		expect(canAccessContentType(marketing, uid)).toBe(false);
		expect(canAccessContentType(admin, uid)).toBe(true);
		expect(canAccessContentType(null, uid)).toBe(false);
	});
	it('filters schema responses and counts without mutating the shared schemas', async () => {
		const response = await schemaGET({
			url: new URL('https://app.example.com/api/schema'),
			locals: { session: marketing }
		});
		const body = await response.json();
		expect(Object.keys(body.contentTypes)).toEqual(['api::blog.blog']);
		expect(body.contentTypesCount).toBe(1);
		const all = await schemaGET({
			url: new URL('https://app.example.com/api/schema'),
			locals: { session: admin }
		});
		expect((await all.json()).contentTypesCount).toBe(2);
	});
	it('blocks a forbidden schema before retrieving it', async () => {
		vi.mocked(getContentTypeSchema).mockClear();
		await expect(
			schemaGET({
				url: new URL('https://app.example.com/api/schema?uid=api::sale.sale'),
				locals: { session: marketing }
			})
		).rejects.toMatchObject({ status: 403 });
		expect(getContentTypeSchema).not.toHaveBeenCalled();
	});
	it('filters job history in the API', async () => {
		const response = await jobsGET({ locals: { session: marketing } });
		expect((await response.json()).jobs.map((job) => job.id)).toEqual(['allowed']);
		expect(filterJobs(null, [{ contentTypeUid: 'api::blog.blog' }])).toEqual([]);
	});
	it('blocks uploads to forbidden content before schema lookup or document parsing', async () => {
		vi.mocked(getContentTypeSchema).mockClear();
		const form = new FormData();
		form.append('contentType', 'api::sale.sale');
		form.append('file', new Blob(['test']), 'test.docx');
		await expect(
			uploadPOST({
				request: new Request('https://app.example.com/api/jobs', { method: 'POST', body: form }),
				locals: { session: marketing },
				getClientAddress: () => 'test-upload'
			})
		).rejects.toMatchObject({ status: 403 });
		expect(getContentTypeSchema).not.toHaveBeenCalled();
	});
	it('blocks arbitrary relation targets before contacting Strapi', async () => {
		await expect(
			relationsGET({
				url: new URL('https://app.example.com/api/strapi/relations?target=api::sale.sale'),
				locals: { session: marketing }
			})
		).rejects.toMatchObject({ status: 403 });
		expect(searchRelations).not.toHaveBeenCalled();
	});
});

function requestEvent(path, session, method = 'GET', id = undefined) {
	return {
		url: new URL(path, 'https://app.example.com'),
		request: new Request('https://app.example.com' + path, { method }),
		cookies: { get: () => createSessionToken(session) },
		locals: {},
		params: { id },
		route: { id: path }
	};
}

describe('Server route authorization', () => {
	it.each([
		['/jobs/restricted', 'GET'],
		['/api/jobs/restricted', 'GET'],
		['/api/jobs/restricted', 'DELETE'],
		['/api/jobs/restricted/extract', 'POST'],
		['/api/jobs/restricted/review', 'PUT'],
		['/api/jobs/restricted/import', 'POST'],
		['/api/jobs/restricted/images/image-1', 'GET']
	])('rejects marketing access to %s (%s) before resolving', async (path, method) => {
		const resolve = vi.fn();
		await expect(
			handle({ event: requestEvent(path, marketing, method, 'restricted'), resolve })
		).rejects.toMatchObject({ status: 403 });
		expect(resolve).not.toHaveBeenCalled();
	});
	it('allows marketing jobs and all admin routes', async () => {
		for (const [path, session, id] of [
			['/api/jobs/allowed', marketing, 'allowed'],
			['/api/jobs/restricted', admin, 'restricted'],
			['/settings', admin, undefined],
			['/settings', marketing, undefined]
		]) {
			const resolve = vi.fn(async () => new Response('ok'));
			expect(
				(await handle({ event: requestEvent(path, session, 'GET', id), resolve })).status
			).toBe(200);
			expect(resolve).toHaveBeenCalledOnce();
		}
	});
	it('lets authenticated users reach the logout action', async () => {
		const resolve = vi.fn(async () => new Response('ok'));
		await handle({ event: requestEvent('/login', marketing, 'POST'), resolve });
		expect(resolve).toHaveBeenCalledOnce();
	});
});

describe('Marketing settings and account switching', () => {
	it('allows marketing to switch CMS and still filters Settings and schema choices', async () => {
		for (const strapiUrl of [
			'https://12thwonder.example.com',
			'https://testlifecycle.example.com'
		]) {
			const event = requestEvent('/api/strapi/test', marketing, 'POST');
			event.request = new Request('https://app.example.com/api/strapi/test', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ strapiUrl, apiToken: 'target-token', save: true })
			});
			const response = await handle({ event, resolve: () => connectionPOST(event) });
			expect(response.status).toBe(200);
			const settings = await settingsLoad(/** @type {any} */ ({ locals: { session: marketing } }));
			expect(settings.config.strapiUrl).toBe(strapiUrl);
			expect(settings.contentTypes.map((type) => type.uid)).toEqual(['api::blog.blog']);
			const schema = await schemaGET({
				url: new URL('https://app.example.com/api/schema?refresh=true'),
				locals: { session: marketing }
			});
			expect(Object.keys((await schema.json()).contentTypes)).toEqual(['api::blog.blog']);
			const all = await settingsLoad(/** @type {any} */ ({ locals: { session: admin } }));
			expect(all.contentTypes).toHaveLength(2);
		}
	});
	it.each([
		{ info: { singularName: 'blog' }, attributes: {} },
		{ uid: 'api::article.article', info: { singularName: 'article' }, attributes: {} }
	])('allows registering an allowed schema', async (schema) => {
		const response = await schemaPOST({
			request: new Request('https://app.example.com/api/schema', {
				method: 'POST',
				body: JSON.stringify({ schema })
			}),
			locals: { session: marketing }
		});
		expect(response.status).toBe(200);
	});
	it.each([
		{ info: { singularName: 'sale' }, attributes: {} },
		{ uid: 'api::sale.sale', info: { singularName: 'blog' }, attributes: {} }
	])('rejects forbidden schema registration before writes', async (schema) => {
		vi.mocked(registerUploadedSchema).mockClear();
		await expect(
			schemaPOST({
				request: new Request('https://app.example.com/api/schema', {
					method: 'POST',
					body: JSON.stringify({ schema })
				}),
				locals: { session: marketing }
			})
		).rejects.toMatchObject({ status: 403 });
		expect(registerUploadedSchema).not.toHaveBeenCalled();
	});
	it('rejects a permitted UID pointing at another collection endpoint', async () => {
		vi.mocked(registerUploadedSchema).mockClear();
		const response = await schemaPOST({
			request: new Request('https://app.example.com/api/schema', {
				method: 'POST',
				body: JSON.stringify({
					schema: {
						uid: 'api::blog.blog',
						info: { singularName: 'blog', pluralName: 'sales' },
						attributes: {}
					}
				})
			}),
			locals: { session: marketing }
		});
		expect(response.status).toBe(403);
		expect(registerUploadedSchema).not.toHaveBeenCalled();
	});
	it.each(['super_admin', 'marketing'])(
		'switches to %s by clearing the session and showing login',
		async (account) => {
			const form = new FormData();
			form.set('account', account);
			const cookies = { delete: vi.fn(), set: vi.fn() };
			await expect(
				loginActions.switchAccount(
					/** @type {any} */ ({
						request: new Request('https://app.example.com/login', { method: 'POST', body: form }),
						cookies
					})
				)
			).rejects.toMatchObject({ status: 303, location: '/login?account=' + account });
			expect(cookies.delete).toHaveBeenCalledWith('docuflow_session', { path: '/' });
			expect(cookies.set).not.toHaveBeenCalled();
			expect(
				loginLoad(
					/** @type {any} */ ({ url: new URL('https://app.example.com/login?account=' + account) })
				).selectedAccount
			).toBe(account);
		}
	);
	it('requires the admin password when switching from marketing to admin', async () => {
		const form = new FormData();
		form.set('username', 'superadmin');
		form.set('password', env.MARKETING_PASSWORD);
		const cookies = { set: vi.fn() };
		const result = await loginActions.login(
			/** @type {any} */ ({
				request: new Request('https://app.example.com/login', { method: 'POST', body: form }),
				cookies,
				url: new URL('https://app.example.com/login?account=super_admin'),
				getClientAddress: () => 'switch-account-test'
			})
		);
		expect(result.status).toBe(400);
		expect(cookies.set).not.toHaveBeenCalled();
	});
});

describe('TestLifecycle marketing content', () => {
	it('offers the verified Titan types while keeping other TestLifecycle types hidden', async () => {
		discoveredSchemas.types = Object.fromEntries(
			[
				'api::titan-blog.titan-blog',
				'api::titan-case-study.titan-case-study',
				'api::titan-news-and-event.titan-news-and-event',
				'api::titan-blog-category.titan-blog-category',
				'api::titan-functional.titan-functional'
			].map((uid) => [uid, { uid }])
		);
		const response = await schemaGET({
			url: new URL('https://app.example.com/api/schema'),
			locals: { session: marketing }
		});
		const body = await response.json();
		expect(Object.keys(body.contentTypes)).toEqual([
			'api::titan-blog.titan-blog',
			'api::titan-case-study.titan-case-study',
			'api::titan-news-and-event.titan-news-and-event'
		]);
		expect(body.contentTypesCount).toBe(3);
		const settings = await settingsLoad(/** @type {any} */ ({ locals: { session: marketing } }));
		expect(settings.contentTypes.map((type) => type.uid)).toEqual(Object.keys(body.contentTypes));
	});
	it('does not grant all CMS content when no permitted type exists', async () => {
		discoveredSchemas.types = {
			'api::titan-functional.titan-functional': { uid: 'api::titan-functional.titan-functional' }
		};
		const response = await schemaGET({
			url: new URL('https://app.example.com/api/schema'),
			locals: { session: marketing }
		});
		expect((await response.json()).contentTypesCount).toBe(0);
	});
	it('rejects extraction retargeting to a forbidden type before changing the job', async () => {
		vi.mocked(updateJobState).mockClear();
		await expect(
			extractPOSTHandler(
				/** @type {any} */ ({
					params: { id: 'allowed' },
					request: new Request('https://app.example.com/api/jobs/allowed/extract', {
						method: 'POST',
						body: JSON.stringify({ contentType: 'api::sale.sale' })
					}),
					locals: { session: marketing },
					getClientAddress: () => 'retarget-test'
				})
			)
		).rejects.toMatchObject({ status: 403 });
		expect(updateJobState).not.toHaveBeenCalled();
	});
});

describe('12th Wonder marketing content', () => {
	it('offers Article, Blog and CaseStudy while keeping other collections hidden', async () => {
		discoveredSchemas.types = Object.fromEntries(
			[
				'api::article.article',
				'api::blog.blog',
				'api::casestudy.casestudy',
				'api::testimonial.testimonial',
				'plugin::users-permissions.user',
				'api::twelthwonder-blog-category.twelthwonder-blog-category'
			].map((uid) => [uid, { uid }])
		);
		const response = await schemaGET({
			url: new URL('https://app.example.com/api/schema'),
			locals: { session: marketing }
		});
		const body = await response.json();
		expect(Object.keys(body.contentTypes)).toEqual([
			'api::article.article',
			'api::blog.blog',
			'api::casestudy.casestudy'
		]);
		expect(body.contentTypesCount).toBe(3);
		const settings = await settingsLoad(/** @type {any} */ ({ locals: { session: marketing } }));
		expect(settings.contentTypes.map((type) => type.uid)).toEqual(Object.keys(body.contentTypes));
	});
});
