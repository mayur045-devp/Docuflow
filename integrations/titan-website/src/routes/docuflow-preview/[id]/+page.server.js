import crypto from 'node:crypto';
import { error } from '@sveltejs/kit';
import process from 'node:process';
import { present, cmsBlogFeed } from '$lib/server/content.js';
import { resourceCard } from '$lib/resource-card.js';
const env = process.env;

export async function load({ params, url, setHeaders }) {
	const secret = env.DOCUFLOW_WEBSITE_PREVIEW_SECRET || '',
		expires = Number(url.searchParams.get('expires'));
	const origin = url.searchParams.get('siteOrigin'),
		signature = url.searchParams.get('signature') || '';
	const expectedOrigin = new URL(env.DOCUFLOW_TITAN_SITE_URL || url.origin).origin;
	if (secret.length < 32) error(503, 'The website preview signing secret is not configured.');
	if (origin !== expectedOrigin) error(403, 'The preview link belongs to another website origin.');
	if (
		!/^[a-f0-9-]{36}$/.test(params.id) ||
		!Number.isInteger(expires) ||
		expires < Date.now() ||
		expires > Date.now() + 15 * 60 * 1000 ||
		!/^[a-f0-9]{64}$/.test(signature)
	)
		error(403, 'This preview link expired. Reopen the page in DocuFlow.');
	const expected = crypto
		.createHmac('sha256', secret)
		.update(`${params.id}\n${origin}\n${expires}`)
		.digest('hex');
	if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature)))
		error(403, 'Invalid preview link.');
	const editorUrl = (env.DOCUFLOW_PUBLIC_URL || 'http://localhost:5173').replace(/\/$/, '');
	setHeaders({
		'Cache-Control': 'private, no-store',
		'Content-Security-Policy': `frame-ancestors ${new URL(editorUrl).origin}`,
		'Referrer-Policy': 'no-referrer'
	});
	const response = await fetch(
		`${editorUrl}/api/smart-publishing/website-preview/${params.id}?${url.searchParams}`,
		{ signal: AbortSignal.timeout(15000), redirect: 'error' }
	);
	if (!response.ok) error(response.status, 'Could not load this preview. Reopen it in DocuFlow.');
	const page = await response.json();
	const view = url.searchParams.get('view') === 'section' ? 'section' : 'article';
	const articleLink = new URL(url);
	articleLink.searchParams.set('view', 'article');
	const sectionLink = new URL(url);
	sectionLink.searchParams.set('view', 'section');
	let neighbors = [],
		neighborsAvailable = false;
	if (view === 'section') {
		try {
			const type = page.contentTypeUid?.split('::')[1]?.split('.')[0] || 'blog';
			const entries = await cmsBlogFeed(type);
			neighbors = entries.map((entry) => ({
				...resourceCard(entry, {
					href: `/content/${encodeURIComponent(entry.slug)}?type=${encodeURIComponent(type)}`
				}),
				slug: entry.slug
			}));
			neighborsAvailable = true;
		} catch {
			/* The draft still previews when the published feed is unavailable. */
		}
	}
	return {
		...page,
		...present(page.payload),
		preview: true,
		view,
		articleLink: articleLink.href,
		sectionLink: sectionLink.href,
		neighbors,
		neighborsAvailable,
		editorUrl
	};
}
