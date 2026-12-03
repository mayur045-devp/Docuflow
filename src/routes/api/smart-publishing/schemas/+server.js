import { json } from '@sveltejs/kit';
import { loadSmartPublishingSchemas } from '$lib/server/recognition/schema-loader.js';

/**
 * GET /api/smart-publishing/schemas?website=12thWonder&refresh=1
 * Returns authorized content-type schemas for the selected website.
 */
export async function GET({ url, locals }) {
	if (!locals.session) {
		return json({ error: 'Authentication required' }, { status: 401 });
	}

	const website = url.searchParams.get('website') || '12thWonder';
	const forceRefresh =
		url.searchParams.get('refresh') === '1' || url.searchParams.get('refresh') === 'true';

	const result = await loadSmartPublishingSchemas(locals.session, { website, forceRefresh });
	return json(result);
}
