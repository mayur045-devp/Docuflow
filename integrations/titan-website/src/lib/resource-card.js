function plainText(value) {
	return String(value || '')
		.replace(/<[^>]*>/g, ' ')
		.replace(/&nbsp;/gi, ' ')
		.replace(/&amp;/gi, '&')
		.replace(/&quot;/gi, '"')
		.replace(/\s+/g, ' ')
		.trim();
}

function categoryNames(value) {
	if (Array.isArray(value)) return value.flatMap(categoryNames);
	if (value && typeof value === 'object')
		return categoryNames(
			value.name || value.title || value.categoryname || value.data || value.attributes
		);
	return value ? [plainText(value)] : [];
}

// Used by the published homepage and draft previews, so both follow the same field mapping.
export function resourceCard(
	payload,
	{ assets = [], href = '#', category = 'Blog', preview = false } = {}
) {
	const titleField = ['title', 'headline', 'eventName'].find((key) => payload[key]) || 'title';
	const excerptField =
		['description', 'summary', 'excerpt'].find((key) => payload[key]) || 'description';
	const imageField =
		['coverImage', 'featuredImage', 'bannerImage', 'thumbnail', 'image', 'cover'].find(
			(key) => payload[key]
		) || 'coverImage';
	let image = payload[imageField];
	if (Array.isArray(image)) image = image[0];
	const img = assets.find((asset) => asset.id === image?.localAsset)?.url || image?.url || '';
	const dateField = ['date', 'publishDate', 'publishedAt'].find((key) => payload[key]);
	const dateValue = dateField ? String(payload[dateField]) : '';
	return {
		category,
		categories: categoryNames(payload.categoryname || payload.category || payload.categories),
		date:
			/^\d{4}-\d{2}-\d{2}/.test(dateValue) && !Number.isNaN(Date.parse(dateValue))
				? dateValue.slice(0, 10)
				: '',
		dateField,
		img: img || '/images/blog.png',
		alt: plainText(payload[titleField]) || 'Blog cover',
		title: plainText(payload[titleField]) || 'Untitled blog',
		excerpt: plainText(payload[excerptField]),
		arrowHref: href,
		readMoreHref: href,
		external: false,
		preview,
		titleField,
		excerptField,
		imageField
	};
}

export function insertPreviewCard(card, neighbors, slug, limit = 3) {
	// A previously published version of this same blog must not appear a second time.
	return [
		card,
		...neighbors
			.filter((item) => !slug || item.slug !== slug)
			.slice(0, Math.max(0, limit - 1))
			.map(({ slug: _slug, ...item }) => item)
	];
}
