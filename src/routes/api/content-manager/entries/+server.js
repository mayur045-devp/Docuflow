import { json } from '@sveltejs/kit';
import { requireContentTypeAccess } from '$lib/server/security/permissions.js';
import { getContentTypeSchema } from '$lib/server/schema/resolve.js';
import { listContentEntries } from '$lib/server/strapi/content-manager.js';
import { redact } from '$lib/server/security/redact.js';

export async function GET({ url, locals }) {
	const uid = url.searchParams.get('uid') || '';
	if (!uid) {
		return json(
			{ error: { code: 'MISSING_UID', message: 'Content type UID is required.' } },
			{ status: 400 }
		);
	}

	requireContentTypeAccess(locals.session, uid);

	const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
	const pageSize = Math.min(50, Math.max(1, parseInt(url.searchParams.get('pageSize') || '15', 10) || 15));
	const sort = url.searchParams.get('sort') || 'updatedAt:desc';
	const search = url.searchParams.get('q') || '';
	const status = url.searchParams.get('status') || 'all';
	const forceRefresh = url.searchParams.get('refreshSchema') === 'true';

	try {
		const schema = await getContentTypeSchema(uid, { forceRefresh });
		if (!schema) {
			return json(
				{ error: { code: 'SCHEMA_NOT_FOUND', message: `Content type "${uid}" not found.` } },
				{ status: 404 }
			);
		}

		const result = await listContentEntries(schema, {
			page,
			pageSize,
			sort,
			search,
			status
		});

		return json({
			schema,
			...result
		});
	} catch (err) {
		const safeMsg = redact(err instanceof Error ? err.message : String(err));
		const httpStatus =
			err && typeof /** @type {any} */ (err).status === 'number'
				? /** @type {any} */ (err).status
				: 502;
		return json(
			{
				error: {
					code: /** @type {any} */ (err)?.errorCode || 'STRAPI_FETCH_FAILED',
					message: safeMsg
				}
			},
			{ status: httpStatus >= 400 && httpStatus < 600 ? httpStatus : 502 }
		);
	}
}
