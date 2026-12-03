import { json } from '@sveltejs/kit';
import { approveAndSaveExample } from '$lib/server/recognition/examples-store.js';

/**
 * POST /api/smart-publishing/approve-example
 * Persists an authorized, reusable mapping example or heading/field rule
 * for the selected website and content type.
 */
export async function POST({ request, locals }) {
	if (!locals.session) {
		return json({ error: 'Authentication required' }, { status: 401 });
	}

	let body;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Invalid JSON request body' }, { status: 400 });
	}

	try {
		const record = approveAndSaveExample(body, {
			username: locals.session.user,
			role: locals.session.role
		});
		return json({ ok: true, example: record }, { status: 201 });
	} catch (err) {
		const msg = err?.message || 'Failed to save approved mapping example';
		if (msg.startsWith('Forbidden:')) {
			return json({ error: msg }, { status: 403 });
		}
		if (msg.startsWith('Unauthorized:')) {
			return json({ error: msg }, { status: 401 });
		}
		if (err?.name === 'ZodError') {
			return json({ error: 'Invalid mapping rule payload', issues: err.issues }, { status: 400 });
		}
		return json({ error: msg }, { status: 400 });
	}
}
