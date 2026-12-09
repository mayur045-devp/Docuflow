import { resolveAvailableSchemas } from '$lib/server/schema/resolve.js';
import { filterContentTypes, canPublishContent } from '$lib/server/security/permissions.js';
import { getActiveConnection } from '$lib/server/strapi/connection.js';
import { getStrapiAdapter } from '$lib/server/strapi/adapter.js';
import {
	getEntryDisplayTitle,
	getWebsitePreviewUrl,
	resolvePreviewPagePath
} from '$lib/server/strapi/content-manager.js';

const CANONICAL_SITE_PAGES = [
	{ label: 'Homepage (/)', path: '/', group: 'Pages' },
	{ label: 'About Us (/about-us)', path: '/about-us', group: 'Pages' },
	{ label: 'Adoption Services (/adoption-services)', path: '/adoption-services', group: 'Pages' },
	{ label: 'Blog (/blog)', path: '/blog', group: 'Pages' },
	{ label: 'Case Study (/case-study)', path: '/case-study', group: 'Pages' },
	{ label: 'Contact Us (/contact-us)', path: '/contact-us', group: 'Pages' },
	{ label: 'Cookie Policy (/cookie-policy)', path: '/cookie-policy', group: 'Pages' },
	{ label: 'FAQs (/faqs)', path: '/faqs', group: 'Pages' },
	{
		label: 'Industry: Automotive Testing TLM (/industry/automotive-testing-tlm)',
		path: '/industry/automotive-testing-tlm',
		group: 'Pages'
	},
	{ label: 'Industry: Aviation TLM (/industry/aviation-tlm)', path: '/industry/aviation-tlm', group: 'Pages' },
	{ label: 'Industry: Marine TLM (/industry/marine-tlm)', path: '/industry/marine-tlm', group: 'Pages' },
	{
		label: 'Landing Page: Automotive Testing',
		path: '/landing-page/automotive-testing',
		group: 'Pages'
	},
	{
		label: 'Landing Page: Aviation Industry (/landing-page/aviation-industry)',
		path: '/landing-page/aviation-industry',
		group: 'Pages'
	},
	{ label: 'Landing Page: Crash Testing', path: '/landing-page/Crash-Testing', group: 'Pages' },
	{ label: 'Landing Page: Gym Equipment', path: '/landing-page/Gym-Equipment', group: 'Pages' },
	{ label: 'LIMS: Aerospace (/lims/aerospace)', path: '/lims/aerospace', group: 'Pages' },
	{ label: 'News & Events (/news-and-events)', path: '/news-and-events', group: 'Pages' },
	{ label: 'Platform: OEMs (/platform/OEMs)', path: '/platform/OEMs', group: 'Pages' },
	{
		label: 'Platform: Proving Ground (/platform/proving-ground)',
		path: '/platform/proving-ground',
		group: 'Pages'
	},
	{ label: 'Platform: SCM (/platform/SCM)', path: '/platform/SCM', group: 'Pages' },
	{ label: 'Platform: TIC (/platform/TIC)', path: '/platform/TIC', group: 'Pages' },
	{ label: 'Privacy Policy (/privacy-policy)', path: '/privacy-policy', group: 'Pages' },
	{ label: 'Request Demo (/request-demo)', path: '/request-demo', group: 'Pages' },
	{ label: 'Resource Center (/resource-center)', path: '/resource-center', group: 'Pages' },
	{
		label: 'Solution: Booking Request Management (/solutions/booking-request-management)',
		path: '/solutions/booking-request-management',
		group: 'Solutions'
	},
	{
		label: 'Solution: Document Control (/solutions/document-control)',
		path: '/solutions/document-control',
		group: 'Solutions'
	},
	{
		label: 'Solution: Electronic Lab Notebook (/solutions/electronic-lab-notebook)',
		path: '/solutions/electronic-lab-notebook',
		group: 'Solutions'
	},
	{
		label: 'Solution: Project Management (/solutions/project-management)',
		path: '/solutions/project-management',
		group: 'Solutions'
	},
	{ label: 'Suite: LIMS (/suite/lims)', path: '/suite/lims', group: 'Pages' },
	{ label: 'Support (/support)', path: '/support', group: 'Pages' },
	{ label: 'Titan Benefits (/titan-benefits)', path: '/titan-benefits', group: 'Pages' },
	{ label: 'Why Choose Us (/why-choose-us)', path: '/why-choose-us', group: 'Pages' },
	{ label: 'Write For Us (/write-for-us)', path: '/write-for-us', group: 'Pages' }
];

export async function load({ locals }) {
	const activeConn = getActiveConnection();
	let schemas = { source: 'live_strapi', contentTypes: {}, strapiVersion: '5' };
	let schemaError = null;

	try {
		schemas = await resolveAvailableSchemas();
	} catch (err) {
		schemaError = err instanceof Error ? err.message : String(err);
	}

	const filtered = filterContentTypes(locals.session, schemas.contentTypes);
	const allTypes = Object.values(filtered);
	const collectionTypes = allTypes
		.filter((ct) => ct.kind !== 'singleType')
		.sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
	const singleTypes = allTypes
		.filter((ct) => ct.kind === 'singleType')
		.sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));

	const seenPaths = new Set();
	const previewPageOptions = [];
	const pushOption = (opt) => {
		if (!opt?.path || seenPaths.has(opt.path)) return;
		seenPaths.add(opt.path);
		previewPageOptions.push(opt);
	};

	for (const pageOpt of CANONICAL_SITE_PAGES) {
		pushOption(pageOpt);
	}

	for (const ct of singleTypes) {
		const path = resolvePreviewPagePath(ct);
		pushOption({
			label: `${ct.displayName || ct.singularName} (${path})`,
			path,
			group: 'Pages',
			uid: ct.uid
		});
	}

	// Fetch published [slug] pages for dynamic collections in parallel (non-blocking on error)
	try {
		const adapter = await getStrapiAdapter();
		const slugCollections = collectionTypes.filter((ct) => ct.attributes?.slug);
		const collectionResults = await Promise.all(
			slugCollections.map(async (ct) => {
				const endpoint = ct.endpoint || ct.pluralName || `${ct.singularName}s`;
				try {
					const firstPage = await adapter.listPaginated(endpoint, {
						page: 1, pageSize: 100, status: 'published', populate: []
					});
					const entries = [...(firstPage?.entries || [])];
					const pageCount = Math.min(Number(firstPage?.pagination?.pageCount) || 1, 100);
					if (pageCount > 1) {
						const remaining = await Promise.all(Array.from({ length: pageCount - 1 }, (_, i) =>
							adapter.listPaginated(endpoint, { page: i + 2, pageSize: 100, status: 'published', populate: [] })
						));
						for (const page of remaining) entries.push(...(page?.entries || []));
					}
					return { ct, entries };
				} catch {
					return { ct, entries: [] };
				}
			})
		);

		for (const { ct, entries } of collectionResults) {
			const groupName = ct.displayName || ct.singularName || 'Dynamic Pages';
			for (const entry of entries) {
				const attrs = entry?.attributes || {};
				if (!attrs.slug) continue;
				const path = resolvePreviewPagePath(ct, attrs);
				if (!path || path === '/') continue;
				const title = getEntryDisplayTitle(entry, ct);
				pushOption({
					label: `${title} (${path})`,
					path,
					group: groupName,
					uid: ct.uid
				});
			}
		}
	} catch {
		// Ignore adapter errors; canonical and single-type pages still populate
	}

	return {
		strapiUrl: activeConn.strapiUrl,
		strapiVersion: schemas.strapiVersion || '5',
		schemaError,
		collectionTypes,
		singleTypes,
		previewPageOptions,
		previewUrlConfigured: Boolean(getWebsitePreviewUrl()),
		canPublishAny: allTypes.some((ct) => canPublishContent(locals.session, ct.uid))
	};
}
