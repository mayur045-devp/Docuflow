import { json } from '@sveltejs/kit';
import { resolveAvailableSchemas } from '$lib/server/schema/resolve.js';
import { filterContentTypes } from '$lib/server/security/permissions.js';
import {
	resolveRouteToContent,
	getContentEntryDetail,
	listContentEntries
} from '$lib/server/strapi/content-manager.js';
import { redact } from '$lib/server/security/redact.js';

export async function GET({ url, locals }) {
	const path = url.searchParams.get('path') || '/';

	try {
		const resolvedSchemas = await resolveAvailableSchemas();
		const allowedTypes = filterContentTypes(locals.session, resolvedSchemas.contentTypes);
		const match = await resolveRouteToContent(path, allowedTypes);

		if (match.matchType === 'entry' && match.schema) {
			const entry = await getContentEntryDetail(match.schema, match.entryId, { status: 'draft' });
			return json({
				...match,
				entry
			});
		}

		if (match.matchType === 'collection' && match.schema) {
			const listRes = await listContentEntries(match.schema, {
				page: 1,
				pageSize: 15,
				sort: 'updatedAt:desc',
				search: match.slug || ''
			});
			return json({
				...match,
				entries: listRes.entries,
				pagination: listRes.pagination
			});
		}

		return json(match);
	} catch (err) {
		const safeMsg = redact(err instanceof Error ? err.message : String(err));
		return json(
			{ error: { code: 'ROUTE_RESOLVE_FAILED', message: safeMsg } },
			{ status: 502 }
		);
	}
}
