import { cmsEntries } from '$lib/server/content.js';
import { resourceCard } from '$lib/resource-card.js';
export async function load() {
	try {
		const entries = await cmsEntries('blog');
		return {
			articles: entries.map((entry) =>
				resourceCard(entry, { href: `/content/${encodeURIComponent(entry.slug)}?type=blog` })
			),
			cmsAvailable: true
		};
	} catch {
		return { articles: [], cmsAvailable: false };
	}
}
