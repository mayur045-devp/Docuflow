import { json } from '@sveltejs/kit';
import { listPages } from '$lib/server/smart-publishing/store.js';
import { publicPage } from '$lib/server/smart-publishing/publisher.js';

export function GET({ locals }) {
	try {
		return json({
			pages: listPages(locals.session).map((page) => {
				const view = publicPage(page);
				return {
					id: view.id,
					title: view.payload.title || view.payload.headline || view.sanitizedFilename,
					website: view.website,
					contentTypeDisplayName: view.contentTypeDisplayName,
					status: view.status,
					updatedAt: view.updatedAt
				};
			})
		});
	} catch (err) {
		return json({ error: err.message }, { status: err.status || 500 });
	}
}
