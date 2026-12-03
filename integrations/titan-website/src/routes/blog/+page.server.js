import { cmsBlogFeed } from '$lib/server/content.js';
import { resourceCard } from '$lib/resource-card.js';

export async function load({ url, setHeaders }) {
	setHeaders({ 'Cache-Control': 'no-store' });
	const type = url.searchParams.get('type') || 'blog';
	try {
		const entries = await cmsBlogFeed(type);
		return {
			articles: entries.map((entry) =>
				resourceCard(entry, {
					href: `/content/${encodeURIComponent(entry.slug)}?type=${encodeURIComponent(type)}`
				})
			),
			cmsAvailable: true
		};
	} catch {
		return { articles: [], cmsAvailable: false };
	}
}
