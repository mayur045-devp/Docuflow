import { json } from '@sveltejs/kit';
import {
	readPage,
	changePage,
	checkpoint,
	writePage,
	problem
} from '$lib/server/smart-publishing/store.js';
import { publicPage, publishPage } from '$lib/server/smart-publishing/publisher.js';
import { refreshWebsite } from '$lib/server/smart-publishing/sites.js';
import { actionLimiter } from '$lib/server/security/rate-limit.js';

export function GET({ params, locals }) {
	try {
		return json(publicPage(readPage(params.id, locals.session)));
	} catch (err) {
		return json({ error: err.message }, { status: err.status || 500 });
	}
}

export async function PUT({ params, request, locals, getClientAddress }) {
	if (!locals.session) return json({ error: 'Please sign in.' }, { status: 401 });
	if (!actionLimiter.check(getClientAddress?.() || '127.0.0.1').allowed)
		return json({ error: 'Please wait a moment before saving again.' }, { status: 429 });
	let body;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Invalid request.' }, { status: 400 });
	}
	try {
		const result = await changePage(params.id, locals.session, body.revision, async (page) => {
			if (!['save', 'publish', 'draft', 'restore', 'refresh'].includes(body.action))
				throw problem(400, 'Choose a valid action.');
			if (body.action === 'refresh') {
				if (page.status !== 'published')
					throw problem(400, 'Publish this page before refreshing the website.');
				page.websiteRefresh = await refreshWebsite(page);
				checkpoint(page, locals.session, 'Retried website refresh');
				writePage(page);
				return publicPage(page);
			}
			if (body.action === 'restore') {
				const previous = page.history.find((item) => item.revision === body.restoreRevision);
				if (!previous) throw problem(404, 'That saved version is no longer available.');
				body.payload = previous.payload;
			}
			if (!body.payload || typeof body.payload !== 'object' || Array.isArray(body.payload))
				throw problem(400, 'Page fields must be an object.');
			if (['publish', 'draft'].includes(body.action) && body.approved !== true)
				throw problem(400, 'Please confirm saving this content to the CMS.');
			checkpoint(
				page,
				locals.session,
				body.action === 'restore' ? 'Restored previous content' : 'Saved changes'
			);
			page.payload = body.payload;
			if (
				page.status === 'published' &&
				JSON.stringify(page.payload) !== JSON.stringify(page.history[0].payload)
			)
				page.status = 'unpublished_changes';
			writePage(page);
			if (body.action === 'publish' || body.action === 'draft')
				return publishPage(page, locals.session, { draft: body.action === 'draft' });
			return publicPage(page);
		});
		return json(result);
	} catch (err) {
		let page;
		try {
			page = publicPage(readPage(params.id, locals.session));
		} catch {
			/* No inaccessible page in error response. */
		}
		return json(
			{ error: err.message, page, staleRevision: Boolean(err.staleRevision) },
			{ status: err.status || 500 }
		);
	}
}
