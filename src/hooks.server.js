import { redirect, json, error } from '@sveltejs/kit';
import { requireContentTypeAccess } from '$lib/server/security/permissions.js';
import { getJob } from '$lib/server/jobs/store.js';
import { verifySessionToken, SESSION_COOKIE_NAME } from '$lib/server/security/auth.js';
import { building } from '$app/env';
import { startJobCleanup } from '$lib/server/jobs/retention.js';
import { beginJobActivity } from '$lib/server/jobs/store.js';
import { getAllAllowedPreviewOrigins, getWebsitePreviewUrl } from '$lib/server/strapi/content-manager.js';

export function init() {
	if (!building) startJobCleanup();
}

/** @param {{ event: any, resolve: (event: any) => Promise<Response> }} param0 */
export async function handle({ event, resolve }) {
	const { url, cookies } = event;
	const pathname = url.pathname;

	// Public routes
	const isHealthApi = pathname === '/api/health';
	const isLoginRoute = pathname === '/login';

	const token = cookies.get(SESSION_COOKIE_NAME);
	const session = verifySessionToken(token);
	event.locals.session = session;

	if (!session && !isLoginRoute && !isHealthApi) {
		if (pathname.startsWith('/api/')) {
			return json(
				{
					error: {
						code: 'UNAUTHORIZED',
						message: 'Authentication required'
					}
				},
				{ status: 401 }
			);
		}
		const redirectTo = encodeURIComponent(pathname + url.search);
		throw redirect(303, `/login?redirect=${redirectTo}`);
	}

	if (session && isLoginRoute && event.request.method === 'GET') {
		throw redirect(303, '/');
	}

	if (session) {
		// If a navigation inside the Content Manager preview iframe escapes to a website route
		// on DocuFlow's origin, transparently route it back through the preview proxy.
		const fetchDest = event.request.headers.get('sec-fetch-dest');
		const isDocuFlowRoute =
			pathname === '/' ||
			/^\/(login|history|content-manager|settings|jobs|api|_app)(\/|$)/.test(pathname);
		if (fetchDest === 'iframe' && event.request.method === 'GET' && !isDocuFlowRoute) {
			const previewBase = getWebsitePreviewUrl();
			if (previewBase) {
				const targetUrl = `${previewBase.replace(/\/+$/, '')}${pathname}${url.search}`;
				throw redirect(307, `/api/content-manager/preview/proxy?url=${encodeURIComponent(targetUrl)}`);
			}
		}

		const routePath = event.route.id || pathname;
		// Covers job pages, images, extraction, review, import and deletion.
		if (event.params.id && /^\/(api\/)?jobs\//.test(routePath)) {
			if (!/^[a-zA-Z0-9_-]+$/.test(event.params.id)) error(400, 'Invalid job ID.');
			const job = getJob(event.params.id);
			if (job) requireContentTypeAccess(session, job.contentTypeUid);
		}
	}

	const modifiesJob =
		['POST', 'PUT', 'PATCH'].includes(event.request.method) &&
		/^\/api\/jobs\/\[id\]\/(extract|import|review)$/.test(event.route.id || '');
	const releaseJob = modifiesJob ? beginJobActivity(event.params.id) : null;
	let response;
	try {
		response = await resolve(event);
	} finally {
		releaseJob?.();
	}

	const allowedOrigins = getAllAllowedPreviewOrigins();
	const frameSrc = allowedOrigins.length > 0 ? `'self' ${allowedOrigins.join(' ')}` : "'self'";

	// Security headers
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');

	if (pathname === '/api/content-manager/preview/proxy') {
		response.headers.set('X-Frame-Options', 'SAMEORIGIN');
		response.headers.set(
			'Content-Security-Policy',
			"default-src * data: blob: 'unsafe-inline' 'unsafe-eval'; img-src * data: blob:; style-src * 'unsafe-inline'; script-src * 'unsafe-inline' 'unsafe-eval'; font-src * data:; connect-src *; frame-ancestors 'self';"
		);
	} else {
		response.headers.set('X-Frame-Options', 'DENY');
		response.headers.set(
			'Content-Security-Policy',
			`default-src 'self'; img-src 'self' data: blob: docimg:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self'; frame-src ${frameSrc};`
		);
	}

	return response;
}
