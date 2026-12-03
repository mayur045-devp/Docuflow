import process from 'node:process';
import { load } from 'cheerio';
const env = process.env;

const types = new Set([
	'blog',
	'article',
	'casestudy',
	'titan-blog',
	'titan-case-study',
	'titan-news-and-event'
]);
export function typeEndpoint(type) {
	if (!types.has(type)) throw new Error('Unknown content type.');
	return { casestudy: 'casestudies', 'titan-case-study': 'titan-case-studies' }[type] || `${type}s`;
}
async function cmsPage(type, { slug = '', page = 1, pageSize = 3 } = {}) {
	if (!env.STRAPI_URL || !env.STRAPI_API_TOKEN)
		throw new Error('Configure the server-side CMS connection.');
	const query = new URLSearchParams({
		...(env.STRAPI_VERSION === '4' ? { publicationState: 'live' } : { status: 'published' }),
		populate: '*',
		'pagination[pageSize]': String(slug ? 1 : pageSize),
		'pagination[page]': String(page),
		sort: 'publishedAt:desc'
	});
	if (slug) query.set('filters[slug][$eq]', slug);
	const base = env.STRAPI_URL.replace(/\/$/, '').replace(/\/api$/, '');
	const url = `${base}/api/${typeEndpoint(type)}?${query}`;
	const response = await fetch(url, {
		headers: { Authorization: `Bearer ${env.STRAPI_API_TOKEN}` },
		signal: AbortSignal.timeout(15000),
		redirect: 'error'
	});
	if (!response.ok) throw new Error(`CMS returned ${response.status}.`);
	const body = await response.json();
	function normalize(value) {
		if (Array.isArray(value)) return value.map(normalize);
		if (value && typeof value === 'object') {
			if (Object.hasOwn(value, 'data')) return normalize(value.data);
			const result = Object.fromEntries(
				Object.entries({ ...value, ...(value.attributes || {}) })
					.filter(([key]) => key !== 'attributes')
					.map(([key, item]) => [key, normalize(item)])
			);
			if (typeof result.url === 'string' && result.url.startsWith('/'))
				result.url = new URL(result.url, base).href;
			return result;
		}
		return value;
	}
	return { entries: normalize(body.data || []), pagination: body.meta?.pagination };
}

export async function cmsEntries(type = 'blog', slug = '') {
	return (await cmsPage(type, { slug })).entries;
}

// Load the published feed for client-side categories and nine-card pagination.
// Never silently present a partial collection as the complete blog archive.
export async function cmsBlogFeed(type = 'blog') {
	const entries = [];
	for (let page = 1; page <= 10; page++) {
		const result = await cmsPage(type, { page, pageSize: 100 });
		entries.push(...result.entries);
		if (result.pagination?.pageCount != null) {
			if (page >= result.pagination.pageCount) return entries;
		} else if (result.entries.length < 100) return entries;
	}
	throw new Error('The blog archive exceeds the local preview feed limit.');
}

export function present(payload) {
	const html = {};
	const allowed = new Set([
		'p',
		'br',
		'strong',
		'b',
		'em',
		'i',
		'u',
		's',
		'h1',
		'h2',
		'h3',
		'h4',
		'h5',
		'h6',
		'ul',
		'ol',
		'li',
		'blockquote',
		'pre',
		'code',
		'table',
		'thead',
		'tbody',
		'tr',
		'th',
		'td',
		'a',
		'img',
		'hr',
		'span'
	]);
	function walk(value, path = '') {
		if (typeof value === 'string' && /<[a-z]/i.test(value)) {
			const $ = load(value);
			$('script,style,iframe,object,embed,form,svg,math').remove();
			$('*').each((_, element) => {
				if (!('tagName' in element) || !('attribs' in element)) return;
				if (!allowed.has(element.tagName) && !['html', 'head', 'body'].includes(element.tagName)) {
					$(element).replaceWith($(element).contents());
					return;
				}
				for (const name of Object.keys(element.attribs || {})) {
					const value = element.attribs[name];
					if (
						!['href', 'src', 'alt', 'title'].includes(name) ||
						(['href', 'src'].includes(name) && !/^(https?:\/\/|\/(?!\/)|#)/i.test(value))
					)
						$(element).removeAttr(name);
				}
			});
			html[path] = $('body').html() || '';
		} else if (value && typeof value === 'object')
			Object.entries(value).forEach(([key, item]) => walk(item, path ? `${path}.${key}` : key));
	}
	walk(payload);
	return { payload, html };
}
