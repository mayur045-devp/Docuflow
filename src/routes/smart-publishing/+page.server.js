import { loadSmartPublishingSchemas } from '$lib/server/recognition/schema-loader.js';

/**
 * Loads initial authorized Smart Publishing schemas for the authenticated user.
 */
export async function load({ locals }) {
	const initialSchemas = await loadSmartPublishingSchemas(locals.session, {
		website: '12thWonder'
	});

	return {
		session: locals.session,
		initialSchemas
	};
}
