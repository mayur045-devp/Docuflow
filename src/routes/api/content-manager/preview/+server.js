import crypto from 'node:crypto';
import { json } from '@sveltejs/kit';
import {
	requireContentTypeAccess,
	isSuperAdmin
} from '$lib/server/security/permissions.js';
import { getEnv } from '$lib/server/env.js';
import { getContentTypeSchema } from '$lib/server/schema/resolve.js';
import { sanitizePayloadBySchema } from '$lib/server/security/sanitize.js';
import {
	getWebsitePreviewUrl,
	setWebsitePreviewUrl,
	resolvePreviewPagePath
} from '$lib/server/strapi/content-manager.js';

export async function GET() {
	const previewUrl = getWebsitePreviewUrl();
	return json({
		previewUrlConfigured: Boolean(previewUrl),
		previewUrl
	});
}

export async function PUT({ request, locals }) {
	if (!isSuperAdmin(locals.session)) {
		return json(
			{ error: { code: 'FORBIDDEN', message: 'Only super admins can update the website preview URL.' } },
			{ status: 403 }
		);
	}

	let body;
	try {
		body = await request.json();
	} catch {
		return json({ error: { code: 'INVALID_JSON', message: 'Invalid JSON.' } }, { status: 400 });
	}

	try {
		const updated = setWebsitePreviewUrl(body?.previewUrl || '');
		return json({
			success: true,
			previewUrlConfigured: Boolean(updated),
			previewUrl: updated
		});
	} catch (err) {
		return json(
			{
				error: {
					code: 'INVALID_PREVIEW_URL',
					message: err instanceof Error ? err.message : String(err)
				}
			},
			{ status: 400 }
		);
	}
}

export async function POST({ request, locals }) {
	let body;
	try {
		body = await request.json();
	} catch {
		return json({ error: { code: 'INVALID_JSON', message: 'Invalid JSON.' } }, { status: 400 });
	}

	const { uid = '', id = null, slug = '', status = 'draft', data = {}, customPath = '' } = body || {};

	let schema = null;
	let sanitizedData = data || {};
	if (uid && typeof uid === 'string') {
		requireContentTypeAccess(locals.session, uid);
		schema = await getContentTypeSchema(uid);
		if (!schema) {
			return json(
				{ error: { code: 'SCHEMA_NOT_FOUND', message: `Content type "${uid}" not found.` } },
				{ status: 404 }
			);
		}
		sanitizedData = sanitizePayloadBySchema(data || {}, schema);
	}
	const previewBaseUrl = getWebsitePreviewUrl();

	if (!previewBaseUrl) {
		return json({
			mode: 'unconfigured',
			previewUrlConfigured: false,
			sanitizedData,
			requirements: [
				'Configure WEBSITE_PREVIEW_URL in .env or Content Manager Preview Settings (e.g. https://your-website.com/api/preview).',
				'Implement a draft preview endpoint on your website frontend that accepts ?secret=...&uid=...&slug=...&status=draft and enables draft/preview mode.',
				'Ensure the website preview endpoint sets appropriate framing headers (Content-Security-Policy frame-ancestors) to allow embedding from DocuFlow.'
			]
		});
	}

	// Determine target page path (allow safe relative path override or auto-resolve from schema & slug)
	let resolvedPath = '/';
	if (typeof customPath === 'string' && customPath.trim()) {
		const trimmed = customPath.trim();
		resolvedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
		const lowerPath = resolvedPath.replace(/\/+$/, '').toLowerCase();
		if (lowerPath === '/suite/lims') resolvedPath = '/suites/lims';
		else if (lowerPath.startsWith('/suite/')) resolvedPath = `/suites/${resolvedPath.slice('/suite/'.length)}`;
		else if (lowerPath === '/write-us') resolvedPath = '/write-for-us';
	} else if (schema) {
		resolvedPath = resolvePreviewPagePath(schema, { ...sanitizedData, slug: slug || sanitizedData?.slug });
	}

	const parsedBase = new URL(previewBaseUrl);
	const isPreviewApiRoute = parsedBase.pathname.includes('/api/preview');
	const env = getEnv();

	let directUrl;
	let iframeUrl;
	if (isPreviewApiRoute) {
		const signingSecret = env.WEBSITE_PREVIEW_SECRET || env.SESSION_SECRET;
		const exp = Date.now() + 5 * 60 * 1000;
		const payloadToSign = `${uid}:${id || ''}:${slug || ''}:${status}:${exp}`;
		const signature = crypto
			.createHmac('sha256', signingSecret)
			.update(payloadToSign)
			.digest('hex');

		const url = new URL(previewBaseUrl);
		url.searchParams.set('uid', uid);
		if (id) url.searchParams.set('id', String(id));
		if (slug) url.searchParams.set('slug', String(slug));
		url.searchParams.set('status', status === 'published' ? 'published' : 'draft');
		url.searchParams.set('exp', String(exp));
		url.searchParams.set('sig', signature);
		directUrl = url.toString();
		iframeUrl = directUrl;
	} else {
		// Direct website base URL (e.g. https://preprod.testlifecycle.com or https://preprod-app.12thwonder.com)
		directUrl = `${previewBaseUrl.replace(/\/+$/, '')}${resolvedPath === '/' ? '/' : resolvedPath}`;
		iframeUrl = `/api/content-manager/preview/proxy?url=${encodeURIComponent(directUrl)}`;
	}

	return json({
		mode: 'external_website',
		previewUrlConfigured: true,
		previewBaseUrl,
		resolvedPath,
		isPreviewApiRoute,
		directUrl,
		iframeUrl,
		sanitizedData
	});
}
