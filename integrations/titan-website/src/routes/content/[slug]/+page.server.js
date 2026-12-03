import { error } from '@sveltejs/kit';
import { cmsEntries, present } from '$lib/server/content.js';
export async function load({ params, url, setHeaders }) {
	setHeaders({ 'Cache-Control': 'no-store' });
	try {
		const type = url.searchParams.get('type') || 'blog';
		const entries = await cmsEntries(type, params.slug);
		if (!entries.length) error(404, 'Page not found.');
		const entry = entries[0];
		const payload = Object.fromEntries(
			Object.entries(entry).filter(
				([key]) =>
					![
						'id',
						'documentId',
						'attributes',
						'createdAt',
						'updatedAt',
						'publishedAt',
						'locale',
						'localizations'
					].includes(key)
			)
		);
		return {
			...present(payload),
			contentTypeUid: type,
			contentTypeDisplayName: 'Insights',
			assets: [],
			preview: false
		};
	} catch (err) {
		error(
			err.status || 502,
			err.status === 404 ? 'Page not found.' : 'Content is temporarily unavailable.'
		);
	}
}
