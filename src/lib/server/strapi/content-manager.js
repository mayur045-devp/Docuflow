import { getStrapiAdapter } from './adapter.js';
import { strapiFetch } from './client.js';
import { getActiveConnection, normalizeStrapiUrl } from './connection.js';
import { getEnv } from '../env.js';
import { strapiBlocksToHtml } from '../mapping/blocks.js';
import { buildStrapiPayload } from '../mapping/build-payload.js';
import { sanitizePayloadBySchema } from '../security/sanitize.js';
import { validateContentData } from '../schema/to-zod.js';

let dynamicPreviewUrl = null;

/**
 * Parses WEBSITE_PREVIEW_MAP ("strapiHost=websiteUrl,...") into a Map.
 * @returns {Map<string, string>}
 */
export function parseWebsitePreviewMap() {
	const rawMap = getEnv().WEBSITE_PREVIEW_MAP || '';
	/** @type {Map<string, string>} */
	const map = new Map();
	for (const entry of rawMap.split(',')) {
		const eqIdx = entry.indexOf('=');
		if (eqIdx === -1) continue;
		const strapiHost = entry.slice(0, eqIdx).trim().toLowerCase();
		const targetUrl = normalizePreviewUrl(entry.slice(eqIdx + 1));
		if (strapiHost && targetUrl) {
			map.set(strapiHost, targetUrl);
		}
	}
	return map;
}

/**
 * Returns the website preview base URL for the currently active Strapi connection.
 * Priority:
 *  1. Runtime override set via Settings (if non-empty)
 *  2. Host-matched entry from WEBSITE_PREVIEW_MAP (e.g. testlifecycle vs 12thwonder)
 *  3. Static WEBSITE_PREVIEW_URL from .env
 *
 * @param {string} [strapiUrlOverride]
 * @returns {string}
 */
export function getWebsitePreviewUrl(strapiUrlOverride) {
	if (dynamicPreviewUrl !== null && dynamicPreviewUrl !== '') {
		return normalizePreviewUrl(dynamicPreviewUrl);
	}

	const activeStrapiUrl = strapiUrlOverride || getActiveConnection().strapiUrl || '';
	const previewMap = parseWebsitePreviewMap();
	if (activeStrapiUrl && previewMap.size > 0) {
		try {
			const activeHost = new URL(normalizeStrapiUrl(activeStrapiUrl)).hostname.toLowerCase();
			if (previewMap.has(activeHost)) {
				return previewMap.get(activeHost) || '';
			}
			for (const [mappedHost, targetUrl] of previewMap.entries()) {
				const domain = mappedHost.split('.').slice(-2).join('.');
				if (domain && activeHost.endsWith(domain)) {
					return targetUrl;
				}
			}
		} catch {
			// ignore invalid active URL
		}
	}

	return normalizePreviewUrl(getEnv().WEBSITE_PREVIEW_URL || '');
}

/**
 * Returns all configured preview origins for CSP frame-src allowlisting.
 * @returns {string[]}
 */
export function getAllAllowedPreviewOrigins() {
	/** @type {Set<string>} */
	const origins = new Set();
	const candidates = [
		dynamicPreviewUrl,
		getEnv().WEBSITE_PREVIEW_URL,
		...parseWebsitePreviewMap().values()
	];
	for (const candidate of candidates) {
		const normalized = normalizePreviewUrl(candidate || '');
		if (!normalized) continue;
		try {
			origins.add(new URL(normalized).origin);
		} catch {
			// ignore
		}
	}
	return [...origins];
}

/**
 * Returns all configured preview origins + active Strapi CMS origins
 * that the preview proxy is permitted to fetch on behalf of the website.
 * @returns {string[]}
 */
export function getAllAllowedProxyOrigins() {
	/** @type {Set<string>} */
	const origins = new Set(getAllAllowedPreviewOrigins());
	const strapiCandidates = [getActiveConnection().strapiUrl, getEnv().STRAPI_URL];
	for (const host of parseWebsitePreviewMap().keys()) {
		strapiCandidates.push(`https://${host}`);
	}
	for (const candidate of strapiCandidates) {
		if (!candidate) continue;
		try {
			origins.add(new URL(normalizeStrapiUrl(candidate)).origin);
		} catch {
			// ignore
		}
	}
	return [...origins];
}

/**
 * Checks whether a target origin is permitted for the preview proxy.
 * Allows exact configured preview/Strapi origins and HTTPS sibling subdomains
 * of configured preview/Strapi domains (e.g. *.testlifecycle.com, *.12thwonder.com).
 *
 * @param {string} targetOrigin
 * @returns {boolean}
 */
export function isAllowedProxyOrigin(targetOrigin) {
	if (!targetOrigin) return false;
	const allowed = getAllAllowedProxyOrigins();
	if (allowed.includes(targetOrigin)) return true;

	try {
		const target = new URL(targetOrigin);
		if (target.protocol !== 'https:') return false;
		const targetHost = target.hostname.toLowerCase();
		if (targetHost === 'localhost' || targetHost.endsWith('.localhost')) return false;

		for (const origin of allowed) {
			const baseHost = new URL(origin).hostname.toLowerCase();
			const rootDomain = baseHost.split('.').slice(-2).join('.');
			if (rootDomain && (targetHost === rootDomain || targetHost.endsWith(`.${rootDomain}`))) {
				return true;
			}
		}
	} catch {
		return false;
	}
	return false;
}

/**
 * Normalizes a slug/segment string into a URL-safe lowercase path segment.
 * @param {any} val
 * @returns {string}
 */
function toUrlSegment(val) {
	if (!val) return '';
	const raw =
		typeof val === 'object'
			? val.slug || val.name || val.label || val.title || ''
			: String(val);
	return String(raw)
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9/_-]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.replace(/^\/+|\/+$/g, '');
}

const SINGLE_TYPE_ROUTE_ALIASES = {
	'/': ['homepage', 'home', 'home-page', 'landing-page', 'global'],
	'/titan-benefits': ['titan-benefits', 'titan-benefit', 'benefits', 'benefit'],
	'/write-for-us': ['write-for-us', 'titan-write-for-us', 'write-for-u', 'write-us', 'titan-write-us'],
	'/write-us': ['write-for-us', 'titan-write-for-us', 'write-for-u', 'write-us', 'titan-write-us'],
	'/platform/oems': ['industrypage-oems', 'industrypage-oem', 'oems', 'oem', 'industry-oems', 'industry-oem', 'industries-oems', 'industries-oem', 'titan-oems', 'titan-oem'],
	'/industries/oems': ['industrypage-oems', 'industrypage-oem', 'oems', 'oem', 'industry-oems', 'industry-oem', 'industries-oems', 'industries-oem', 'titan-oems', 'titan-oem'],
	'/oems': ['industrypage-oems', 'industrypage-oem', 'oems', 'oem', 'industry-oems', 'industry-oem', 'industries-oems', 'industries-oem', 'titan-oems', 'titan-oem'],
	'/platform/scm': ['industrypage-scm', 'titan-industrypage-scm', 'scm', 'scms', 'industry-scm', 'industries-scm', 'titan-scm'],
	'/industries/scm': ['industrypage-scm', 'titan-industrypage-scm', 'scm', 'scms', 'industry-scm', 'industries-scm', 'titan-scm'],
	'/scm': ['industrypage-scm', 'titan-industrypage-scm', 'scm', 'scms', 'industry-scm', 'industries-scm', 'titan-scm'],
	'/platform/tic': ['industrypage-tic', 'titan-industrypage-tic', 'tic', 'tics', 'industry-tic', 'industries-tic', 'titan-tic'],
	'/industries/tic': ['industrypage-tic', 'titan-industrypage-tic', 'tic', 'tics', 'industry-tic', 'industries-tic', 'titan-tic'],
	'/tic': ['industrypage-tic', 'titan-industrypage-tic', 'tic', 'tics', 'industry-tic', 'industries-tic', 'titan-tic'],
	'/platform/proving-ground': [
		'industrypage-proving-ground',
		'titan-industrypage-proving-ground',
		'proving-ground',
		'proving-grounds',
		'industry-proving-ground',
		'industries-proving-ground',
		'titan-proving-ground'
	],
	'/industries/proving-ground': [
		'industrypage-proving-ground',
		'titan-industrypage-proving-ground',
		'proving-ground',
		'proving-grounds',
		'industry-proving-ground',
		'industries-proving-ground',
		'titan-proving-ground'
	],
	'/proving-ground': [
		'industrypage-proving-ground',
		'titan-industrypage-proving-ground',
		'proving-ground',
		'proving-grounds',
		'industry-proving-ground',
		'industries-proving-ground',
		'titan-proving-ground'
	],
	'/suites/lims': ['suits-lims', 'titan-suits-lims', 'suite-lims', 'suites-lims', 'lims-suite', 'lims-suites', 'titan-suite-lims'],
	'/suite/lims': ['suits-lims', 'titan-suits-lims', 'suite-lims', 'suites-lims', 'lims-suite', 'lims-suites', 'titan-suite-lims'],
	'/lims/aerospace': ['lims-aerospace', 'titan-lims-aerospace', 'aerospace'],
	'/lims/automotive': ['lims-automotive', 'titan-lims-automotive', 'automotive'],
	'/industry/automotive-testing-tlm': [
		'landing-page-automotive-testing',
		'titan-landing-page-automotive-testing',
		'automotive-testing-tlm',
		'industry-automotive-testing-tlm',
		'landing-page-automotive'
	],
	'/industry/aviation-tlm': [
		'landing-page-aviation-testing',
		'landing-page-aviation',
		'titan-landing-page-aviation-testing',
		'titan-landing-page-aviation',
		'aviation-tlm',
		'industry-aviation-tlm',
		'aviation'
	],
	'/industry/marine-tlm': [
		'landing-page-marine-testing',
		'landing-page-marine',
		'titan-landing-page-marine-testing',
		'titan-landing-page-marine',
		'marine-tlm',
		'industry-marine-tlm',
		'marine'
	],
	'/landing-page/railway-industries': [
		'landing-page-railway-industries',
		'landing-page-railway-industry',
		'landing-page-railways',
		'landing-page-railway',
		'railway-industries',
		'railways'
	],
	'/landing-page/consumer-electronics-testing': [
		'landing-page-consumer-electronics-testing',
		'landing-page-consumer-electronics',
		'landing-page-consumer-electronic',
		'consumer-electronics-testing',
		'consumer-electronics'
	],
	'/landing-page/crash-testing': [
		'landing-page-crash-testing',
		'titan-landing-page-crash-testing',
		'crash-testing'
	],
	'/landing-page/gym-equipment': [
		'landing-page-gym-equipment',
		'titan-landing-page-gym-equipment',
		'gym-equipment'
	]
};

/**
 * Normalizes a Single Type schema into its canonical website route path.
 * @param {any} schema
 * @param {Record<string, any>} [data={}]
 * @returns {string}
 */
function resolveSingleTypePath(schema, data = {}) {
	const rawSlug = typeof data?.slug === 'string' ? data.slug.trim().replace(/^\/+/, '') : '';
	const singular = (schema?.singularName || '').toLowerCase();
	const cleanSingular = singular.replace(/^titan-/, '');

	if (
		!cleanSingular ||
		cleanSingular === 'homepage' ||
		cleanSingular === 'home' ||
		cleanSingular === 'home-page' ||
		cleanSingular === 'landing-page' ||
		cleanSingular === 'global'
	) {
		return '/';
	}

	if (rawSlug) {
		const cleanRawSlug = rawSlug.replace(/\/+$/, '');
		const lowerRawSlug = cleanRawSlug.toLowerCase();
		if (lowerRawSlug === 'write-us') return '/write-for-us';
		if (lowerRawSlug === 'suite/lims') return '/suites/lims';
		if (lowerRawSlug.startsWith('suite/')) return `/suites/${cleanRawSlug.slice('suite/'.length)}`;
		return `/${cleanRawSlug}`;
	}

	if (cleanSingular === 'benefits' || cleanSingular === 'benefit') return '/titan-benefits';
	if (cleanSingular === 'write-for-us' || cleanSingular === 'write-for-u' || cleanSingular === 'write-us') {
		return '/write-for-us';
	}
	if (cleanSingular === 'industrypage-scm') return '/platform/SCM';
	if (cleanSingular === 'landing-page-automotive-testing') return '/industry/automotive-testing-tlm';
	if (cleanSingular === 'landing-page-aviation-testing' || cleanSingular === 'landing-page-aviation' || cleanSingular === 'aviation-tlm') {
		return '/industry/aviation-tlm';
	}
	if (cleanSingular === 'landing-page-marine-testing' || cleanSingular === 'landing-page-marine' || cleanSingular === 'marine-tlm') {
		return '/industry/marine-tlm';
	}
	if (cleanSingular === 'landing-page-railway-industries' || cleanSingular === 'landing-page-railway-industry' || cleanSingular === 'landing-page-railways') {
		return '/landing-page/Railway-industries';
	}
	if (cleanSingular === 'landing-page-consumer-electronics-testing' || cleanSingular === 'landing-page-consumer-electronics') {
		return '/landing-page/Consumer-Electronics-Testing';
	}
	if (cleanSingular === 'landing-page-crash-testing') return '/landing-page/Crash-Testing';
	if (cleanSingular === 'landing-page-gym-equipment') return '/landing-page/Gym-Equipment';
	if (cleanSingular === 'industrypage-oems' || cleanSingular === 'industrypage-oem') return '/platform/OEMs';
	if (cleanSingular === 'industrypage-tic') return '/platform/TIC';
	if (cleanSingular.startsWith('industrypage-')) return `/platform/${cleanSingular.slice('industrypage-'.length)}`;
	if (cleanSingular === 'oems' || cleanSingular === 'oem' || cleanSingular === 'industry-oems' || cleanSingular === 'industry-oem') {
		return '/industries/oems';
	}
	if (cleanSingular === 'scm' || cleanSingular === 'industry-scm') return '/industries/scm';
	if (cleanSingular === 'tic' || cleanSingular === 'industry-tic') return '/industries/tic';
	if (cleanSingular === 'proving-ground' || cleanSingular === 'proving-grounds' || cleanSingular === 'industry-proving-ground') {
		return '/industries/proving-ground';
	}
	if (
		cleanSingular === 'suits-lims' ||
		cleanSingular === 'suite-lims' ||
		cleanSingular === 'suites-lims' ||
		cleanSingular === 'lims-suite'
	) {
		return '/suites/lims';
	}
	if (cleanSingular.startsWith('lims-')) return `/lims/${cleanSingular.slice('lims-'.length)}`;
	if (cleanSingular.startsWith('suits-')) return `/suites/${cleanSingular.slice('suits-'.length)}`;
	if (cleanSingular.startsWith('suite-')) return `/suites/${cleanSingular.slice('suite-'.length)}`;
	if (cleanSingular.startsWith('suites-')) return `/suites/${cleanSingular.slice('suites-'.length)}`;
	if (cleanSingular.endsWith('-suite')) return `/suites/${cleanSingular.slice(0, -'-suite'.length)}`;
	if (cleanSingular.endsWith('-suites')) return `/suites/${cleanSingular.slice(0, -'-suites'.length)}`;
	if (cleanSingular.startsWith('industry-')) return `/industries/${cleanSingular.slice('industry-'.length)}`;
	if (cleanSingular.startsWith('industries-')) return `/industries/${cleanSingular.slice('industries-'.length)}`;

	return `/${cleanSingular}`;
}

/**
 * Resolves a default website route path for a given Strapi schema and entry data.
 * @param {any} schema
 * @param {Record<string, any>} [data={}]
 * @returns {string}
 */
export function resolvePreviewPagePath(schema, data = {}) {
	const rawSlug = typeof data?.slug === 'string' ? data.slug.trim().replace(/^\/+/, '') : '';
	const singular = (schema?.singularName || '').toLowerCase();
	const cleanSingular = singular.replace(/^titan-/, '');

	if (schema?.kind === 'singleType') {
		return resolveSingleTypePath(schema, data);
	}

	if (!rawSlug) return '/';

	// Resource center / events mapped as /[eventType]/[slug]
	const eventTypeSegment = toUrlSegment(data?.eventType);
	if (
		cleanSingular === 'resource-center' ||
		cleanSingular === 'resource' ||
		cleanSingular === 'resources' ||
		cleanSingular === 'news-and-event' ||
		cleanSingular === 'news-and-events'
	) {
		if (eventTypeSegment) {
			return `/${eventTypeSegment}/${rawSlug}`;
		}
		return cleanSingular === 'news-and-event' || cleanSingular === 'news-and-events'
			? `/news-and-events/${rawSlug}`
			: `/resource-center/${rawSlug}`;
	}

	if (cleanSingular === 'blog') return `/post/${rawSlug}`;
	if (cleanSingular === 'article') return `/articles/${rawSlug}`;
	if (cleanSingular === 'casestudy' || cleanSingular === 'case-study') {
		return `/casestudy-post/${rawSlug}`;
	}
	if (cleanSingular === 'functional' || cleanSingular === 'functional-test-area') {
		return `/functional-test-area/${rawSlug}`;
	}
	if (cleanSingular === 'industry-voice' || cleanSingular === 'industry-voices') {
		return `/industry-voices/${rawSlug}`;
	}
	if (
		cleanSingular === 'solution' ||
		cleanSingular === 'solutions' ||
		cleanSingular === 'solution-page'
	) {
		return `/solutions/${rawSlug}`;
	}

	return `/${cleanSingular || 'content'}/${rawSlug}`;
}

/**
 * Reverse-maps a website route path (e.g. "/", "/post/my-slug", "/solutions/ev-testing")
 * back to the corresponding Strapi Content Type and entry ID.
 *
 * @param {string} rawPath
 * @param {Record<string, any>} contentTypes
 * @returns {Promise<{
 *   matchType: 'entry' | 'collection' | 'none',
 *   path: string,
 *   schema: any | null,
 *   entryId: string | number | null,
 *   slug?: string
 * }>}
 */
export async function resolveRouteToContent(rawPath, contentTypes = {}) {
	const cleanPath = String(rawPath || '/')
		.split('?')[0]
		.split('#')[0]
		.trim()
		.replace(/\/+$/, '') || '/';

	const allSchemas = Object.values(contentTypes || {});
	const singleTypes = allSchemas.filter((s) => s?.kind === 'singleType');
	const collectionTypes = allSchemas.filter((s) => s?.kind !== 'singleType');

	const stripTitan = (name) => String(name || '').toLowerCase().replace(/^titan-/, '');

	const getSingleTypeKeys = (s) => {
		const rawNames = [
			String(s?.singularName || '').toLowerCase(),
			String(s?.pluralName || '').toLowerCase(),
			toUrlSegment(s?.displayName)
		].filter(Boolean);
		const keys = new Set();
		for (const name of rawNames) {
			const noTitan = stripTitan(name);
			for (const base of [name, noTitan]) {
				if (!base) continue;
				keys.add(base);
				if (base.endsWith('s') && base.length > 2) keys.add(base.slice(0, -1));
				else keys.add(`${base}s`);
			}
		}
		return keys;
	};

	const findSingleTypeByCandidates = (candidates) => {
		for (const cand of candidates) {
			const c = String(cand || '').toLowerCase();
			if (!c) continue;
			const found = singleTypes.find((s) => getSingleTypeKeys(s).has(c));
			if (found) return found;
		}
		return null;
	};

	const findCollectionByNames = (candidates) => {
		for (const cand of candidates) {
			const found = collectionTypes.find(
				(s) => stripTitan(s.singularName) === cand || stripTitan(s.pluralName) === cand
			);
			if (found) return found;
		}
		return null;
	};

	const findEntryBySlug = async (schema, slug) => {
		if (!schema || !slug || !schema.attributes?.slug) return null;
		try {
			const adapter = await getStrapiAdapter();
			const endpoint = schema.endpoint || schema.pluralName || `${schema.singularName}s`;
			return await adapter.findByField(endpoint, 'slug', slug);
		} catch {
			return null;
		}
	};

	// 1. Root path "/" -> Homepage Single Type
	if (cleanPath === '/') {
		let homeSchema = findSingleTypeByCandidates(SINGLE_TYPE_ROUTE_ALIASES['/']);
		if (!homeSchema && singleTypes.length === 1) {
			homeSchema = singleTypes[0];
		}
		if (homeSchema) {
			return { matchType: 'entry', path: '/', schema: homeSchema, entryId: null };
		}
		return { matchType: 'none', path: '/', schema: null, entryId: null };
	}

	// Check explicit Single Type route aliases first (e.g. /titan-benefits, /write-for-us, /industries/*, /suites/*)
	const lowerCleanPath = cleanPath.toLowerCase();
	if (SINGLE_TYPE_ROUTE_ALIASES[lowerCleanPath]) {
		const aliasedSingle = findSingleTypeByCandidates(SINGLE_TYPE_ROUTE_ALIASES[lowerCleanPath]);
		if (aliasedSingle) {
			return { matchType: 'entry', path: cleanPath, schema: aliasedSingle, entryId: null };
		}
	}

	const segments = cleanPath.replace(/^\/+/, '').split('/').filter(Boolean);

	// 2. Single-segment path (e.g. "/titan-benefits", "/write-for-us", "/about", "/blog")
	if (segments.length === 1) {
		const seg = segments[0].toLowerCase();

		// Check Single Type match first (exact, stripped titan-, singular/plural, displayName)
		const matchedSingle = findSingleTypeByCandidates([seg, stripTitan(seg)]);
		if (matchedSingle) {
			return { matchType: 'entry', path: cleanPath, schema: matchedSingle, entryId: null };
		}

		// Check Collection listing route aliases
		const listingAliases = {
			blog: ['blog'],
			blogs: ['blog'],
			articles: ['article'],
			'case-studies': ['casestudy', 'case-study'],
			casestudies: ['casestudy', 'case-study'],
			'functional-test-area': ['functional', 'functional-test-area'],
			'industry-voices': ['industry-voice', 'industry-voices'],
			solutions: ['solution', 'solutions', 'solution-page'],
			'resource-center': ['resource-center', 'resource', 'resources', 'news-and-event'],
			'news-and-events': ['news-and-event', 'news-and-events']
		};
		const candidateNames = listingAliases[seg] || [seg];
		const matchedCollection = findCollectionByNames(candidateNames);
		if (matchedCollection) {
			return { matchType: 'collection', path: cleanPath, schema: matchedCollection, entryId: null };
		}

		// Fallback: search collection types by slug
		const slugMatches = await Promise.all(
			collectionTypes
				.filter((s) => s.attributes?.slug)
				.slice(0, 8)
				.map(async (s) => ({ schema: s, entry: await findEntryBySlug(s, seg) }))
		);
		const hit = slugMatches.find((m) => m.entry);
		if (hit) {
			return {
				matchType: 'entry',
				path: cleanPath,
				schema: hit.schema,
				entryId: hit.entry.documentId || hit.entry.id,
				slug: seg
			};
		}

		return { matchType: 'none', path: cleanPath, schema: null, entryId: null };
	}

	// 3. Multi-segment path (e.g. "/suites/lims", "/industries/oems", "/post/my-slug", "/solutions/lab-automation")
	const prefix = segments[0].toLowerCase();
	const slug = segments[segments.length - 1];
	const slugLower = slug.toLowerCase();

	const prefixMap = {
		post: ['blog'],
		blog: ['blog'],
		articles: ['article'],
		article: ['article'],
		'casestudy-post': ['casestudy', 'case-study'],
		'case-studies': ['casestudy', 'case-study'],
		'functional-test-area': ['functional', 'functional-test-area'],
		'industry-voices': ['industry-voice', 'industry-voices'],
		solutions: ['solution', 'solutions', 'solution-page'],
		solution: ['solution', 'solutions', 'solution-page'],
		'news-and-events': ['news-and-event', 'news-and-events', 'resource-center'],
		'resource-center': ['resource-center', 'resource', 'resources', 'news-and-event']
	};

	const matchMultiSegmentSingleType = () => {
		const singleCandidates = [
			`${prefix}-${slugLower}`,
			`${prefix.replace(/s$/, '')}-${slugLower}`,
			...(prefix === 'suites' || prefix === 'suite' ? [`suits-${slugLower}`, `titan-suits-${slugLower}`] : []),
			...(prefix === 'platform' || prefix === 'industries' || prefix === 'industry'
				? [`industrypage-${slugLower}`, `industry-${slugLower}`, `industries-${slugLower}`, `titan-industrypage-${slugLower}`]
				: []),
			...(prefix === 'landing-page' || prefix === 'industry'
				? [`landing-page-${slugLower}`, `landing-page-${slugLower.replace(/-tlm$/, '-testing')}`, `landing-page-${slugLower.replace(/-tlm$/, '')}`]
				: []),
			`${slugLower}-${prefix}`,
			`${slugLower}-${prefix.replace(/s$/, '')}`,
			slugLower,
			stripTitan(slugLower)
		];
		return findSingleTypeByCandidates(singleCandidates);
	};

	// For non-collection-entry routes (e.g. /industries/*, /suites/*, /suite/*), check Single Types first
	if (!prefixMap[prefix]) {
		const matchedMultiSingle = matchMultiSegmentSingleType();
		if (matchedMultiSingle) {
			return { matchType: 'entry', path: cleanPath, schema: matchedMultiSingle, entryId: null };
		}
	}

	const preferredNames = prefixMap[prefix] || [prefix];
	const primarySchema = findCollectionByNames(preferredNames);
	if (primarySchema) {
		const entry = await findEntryBySlug(primarySchema, slug);
		if (entry) {
			return {
				matchType: 'entry',
				path: cleanPath,
				schema: primarySchema,
				entryId: entry.documentId || entry.id,
				slug
			};
		}
		return { matchType: 'collection', path: cleanPath, schema: primarySchema, entryId: null, slug };
	}

	// Check resource-center / news-and-event collections for /[eventType]/[slug]
	const resourceSchemas = collectionTypes.filter((s) => {
		const n = stripTitan(s.singularName);
		return (
			n === 'resource-center' ||
			n === 'resource' ||
			n === 'resources' ||
			n === 'news-and-event' ||
			n === 'news-and-events' ||
			Boolean(s.attributes?.eventType)
		);
	});
	for (const resSchema of resourceSchemas) {
		const entry = await findEntryBySlug(resSchema, slug);
		if (entry) {
			return {
				matchType: 'entry',
				path: cleanPath,
				schema: resSchema,
				entryId: entry.documentId || entry.id,
				slug
			};
		}
	}

	// Generic fallback across remaining collection types with slug
	const remaining = collectionTypes.filter((s) => s.attributes?.slug && s !== primarySchema);
	const fallbackMatches = await Promise.all(
		remaining.slice(0, 8).map(async (s) => ({ schema: s, entry: await findEntryBySlug(s, slug) }))
	);
	const fallbackHit = fallbackMatches.find((m) => m.entry);
	if (fallbackHit) {
		return {
			matchType: 'entry',
			path: cleanPath,
			schema: fallbackHit.schema,
			entryId: fallbackHit.entry.documentId || fallbackHit.entry.id,
			slug
		};
	}

	return { matchType: 'none', path: cleanPath, schema: null, entryId: null, slug };
}

/**
 * Updates the runtime website preview base URL.
 * @param {string} url
 * @returns {string}
 */
export function setWebsitePreviewUrl(url) {
	if (!url || !String(url).trim()) {
		dynamicPreviewUrl = '';
		return '';
	}
	const normalized = normalizePreviewUrl(url);
	if (!normalized) {
		throw new Error('Preview URL must be a valid http:// or https:// URL without credentials.');
	}
	dynamicPreviewUrl = normalized;
	return normalized;
}

/**
 * @param {string} raw
 * @returns {string}
 */
export function normalizePreviewUrl(raw) {
	if (!raw || typeof raw !== 'string' || !raw.trim()) return '';
	try {
		const parsed = new URL(raw.trim());
		if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
		if (parsed.username || parsed.password) return '';
		return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
	} catch {
		return '';
	}
}

/**
 * Builds a list of Strapi populate query paths from a normalized ContentTypeDef,
 * covering media, relations, nested components, repeatable components, and dynamic zones.
 *
 * @param {any} schema
 * @param {string} [prefix='']
 * @param {number} [depth=0]
 * @returns {string[]}
 */
export function buildPopulateFields(schema, prefix = '', depth = 0) {
	if (!schema?.attributes || depth >= 5) return [];
	/** @type {Set<string>} */
	const paths = new Set();

	for (const [key, attr] of Object.entries(schema.attributes)) {
		const path = prefix ? `${prefix}.${key}` : key;
		if (attr.type === 'media' || attr.type === 'relation') {
			paths.add(path);
		} else if (attr.type === 'component') {
			paths.add(path);
			if (attr.schema) {
				for (const sub of buildPopulateFields(attr.schema, path, depth + 1)) {
					paths.add(sub);
				}
			}
		} else if (attr.type === 'dynamiczone') {
			paths.add(path);
		}
	}

	return [...paths];
}

/**
 * Builds structured Strapi v4/v5 `populate[...]` query parameters for a schema,
 * recursively populating media, relations, nested components, and dynamic zones
 * (including `on[component][populate]` fragments inside dynamic zones).
 *
 * @param {any} schema
 * @param {string} [prefix='populate']
 * @param {number} [depth=0]
 * @returns {Record<string, string>}
 */
export function buildDeepPopulateParams(schema, prefix = 'populate', depth = 0) {
	/** @type {Record<string, string>} */
	const params = {};
	if (!schema?.attributes || depth >= 5) return params;

	const hasPopulatableChildren = (subSchema) =>
		Object.values(subSchema?.attributes || {}).some(
			(a) => a.type === 'media' || a.type === 'relation' || a.type === 'component' || a.type === 'dynamiczone'
		);

	for (const [key, attr] of Object.entries(schema.attributes)) {
		const baseKey = `${prefix}[${key}]`;
		if (attr.type === 'media' || attr.type === 'relation') {
			params[baseKey] = 'true';
		} else if (attr.type === 'component') {
			if (attr.schema && hasPopulatableChildren(attr.schema) && depth + 1 < 5) {
				Object.assign(params, buildDeepPopulateParams(attr.schema, `${baseKey}[populate]`, depth + 1));
			} else {
				params[baseKey] = 'true';
			}
		} else if (attr.type === 'dynamiczone') {
			const dzSchemas = attr.schemas && typeof attr.schemas === 'object' ? Object.entries(attr.schemas) : [];
			if (dzSchemas.length > 0 && depth + 1 < 5) {
				for (const [compUid, compSchema] of dzSchemas) {
					if (compSchema && hasPopulatableChildren(compSchema)) {
						const onPrefix = `${baseKey}[on][${compUid}][populate]`;
						Object.assign(params, buildDeepPopulateParams(compSchema, onPrefix, depth + 1));
					} else {
						params[`${baseKey}[on][${compUid}]`] = 'true';
					}
				}
			} else {
				params[baseKey] = 'true';
			}
		}
	}

	return params;
}

function hasPopulatableChildren(subSchema) {
	return Object.values(subSchema?.attributes || {}).some(
		(a) => a.type === 'media' || a.type === 'relation' || a.type === 'component' || a.type === 'dynamiczone'
	);
}

/**
 * Recursively builds Strapi v5-safe `populate` params for a component inside a
 * Dynamic Zone `[on][compUid][populate]`, using `true` for media/relations/scalar components
 * (never `*` on media, which triggers `Invalid key related` in Strapi 5).
 *
 * @param {any} schema
 * @param {string} prefix
 * @param {number} [depth=0]
 * @returns {Record<string, string>}
 */
function buildSafeComponentPopulate(schema, prefix, depth = 0) {
	/** @type {Record<string, string>} */
	const params = {};
	if (!schema?.attributes || depth >= 3) return params;

	for (const [key, attr] of Object.entries(schema.attributes)) {
		const baseKey = `${prefix}[${key}]`;
		if (attr.type === 'media' || attr.type === 'relation') {
			params[baseKey] = 'true';
		} else if (attr.type === 'component') {
			if (attr.schema && hasPopulatableChildren(attr.schema) && depth + 1 < 3) {
				Object.assign(params, buildSafeComponentPopulate(attr.schema, `${baseKey}[populate]`, depth + 1));
			} else {
				params[baseKey] = 'true';
			}
		}
	}

	return params;
}

/**
 * Builds base structured Strapi v4/v5 `populate[...]` parameters (shallow wildcard for
 * dynamic zones so level-2 components/media populate without exceeding Strapi's `qs` depth limit).
 *
 * @param {any} schema
 * @param {string} [prefix='populate']
 * @param {number} [depth=0]
 * @returns {Record<string, string>}
 */
export function buildBasePopulateParams(schema, prefix = 'populate', depth = 0) {
	/** @type {Record<string, string>} */
	const params = {};
	if (!schema?.attributes || depth >= 3) return params;

	for (const [key, attr] of Object.entries(schema.attributes)) {
		const baseKey = `${prefix}[${key}]`;
		if (attr.type === 'media' || attr.type === 'relation') {
			params[baseKey] = 'true';
		} else if (attr.type === 'component') {
			if (attr.schema && hasPopulatableChildren(attr.schema) && depth + 1 < 3) {
				Object.assign(params, buildBasePopulateParams(attr.schema, `${baseKey}[populate]`, depth + 1));
			} else {
				params[baseKey] = 'true';
			}
		} else if (attr.type === 'dynamiczone') {
			params[baseKey] = 'true';
		}
	}

	return params;
}

/**
 * Builds targeted `[on][usedCompUid][populate]=*` params ONLY for the Dynamic Zone
 * blocks actually present in a fetched entry, keeping bracket depth <= 4.
 *
 * @param {any} schema
 * @param {any} entry
 * @returns {Record<string, string> | null}
 */
function buildTargetedDynamicZoneParams(schema, entry) {
	if (!schema?.attributes || !entry?.attributes) return null;
	/** @type {Record<string, string>} */
	const params = {};
	let hasTargetedDz = false;

	for (const [key, attr] of Object.entries(schema.attributes)) {
		const baseKey = `populate[${key}]`;
		if (attr.type === 'media' || attr.type === 'relation') {
			params[baseKey] = 'true';
		} else if (attr.type === 'component') {
			if (attr.schema && hasPopulatableChildren(attr.schema)) {
				Object.assign(params, buildBasePopulateParams(attr.schema, `${baseKey}[populate]`, 1));
			} else {
				params[baseKey] = 'true';
			}
		} else if (attr.type === 'dynamiczone') {
			const blocks = Array.isArray(entry.attributes[key]) ? entry.attributes[key] : [];
			const usedCompUids = Array.from(
				new Set(blocks.map((b) => b?.__component).filter(Boolean))
			);
			if (usedCompUids.length === 0) {
				params[baseKey] = 'true';
				continue;
			}
			for (const compUid of usedCompUids) {
				const compSchema = attr.schemas?.[compUid];
				if (compSchema && hasPopulatableChildren(compSchema)) {
					const onPrefix = `${baseKey}[on][${compUid}][populate]`;
					Object.assign(params, buildSafeComponentPopulate(compSchema, onPrefix, 0));
					hasTargetedDz = true;
				} else {
					params[`${baseKey}[on][${compUid}]`] = 'true';
				}
			}
		}
	}

	return hasTargetedDz ? params : null;
}

/**
 * Deep-merges missing or unpopulated nested fields/media from `source` into `target`
 * without overwriting already-populated objects or Dynamic Zone blocks.
 *
 * @param {any} target
 * @param {any} source
 * @returns {any}
 */
function mergePopulatedAttributes(target, source) {
	if (source === undefined || source === null) return target;
	if (target === undefined || target === null) return source;

	if (Array.isArray(target) && Array.isArray(source)) {
		if (target.length === 0 && source.length > 0) return source;
		return target.map((item, idx) => {
			const sItem = source[idx];
			if (
				item &&
				sItem &&
				typeof item === 'object' &&
				typeof sItem === 'object' &&
				(!item.__component || !sItem.__component || item.__component === sItem.__component)
			) {
				return mergePopulatedAttributes(item, sItem);
			}
			return item;
		});
	}

	if (typeof target === 'object' && typeof source === 'object' && !Array.isArray(target) && !Array.isArray(source)) {
		const merged = { ...target };
		for (const [k, sVal] of Object.entries(source)) {
			const tVal = merged[k];
			if (tVal === undefined || tVal === null) {
				merged[k] = sVal;
			} else if (typeof tVal === 'object' && typeof sVal === 'object') {
				merged[k] = mergePopulatedAttributes(tVal, sVal);
			}
		}
		return merged;
	}

	return target;
}

/**
 * Fetches a single entry using 2-step smart populate (safe base populate, then
 * targeted `[on][usedCompUid][populate]=*` for nested Dynamic Zone blocks),
 * automatically falling back to flat populate paths or `*` on any Strapi query error.
 *
 * @param {any} adapter
 * @param {string} endpoint
 * @param {string|number|null} entryId
 * @param {{ isSingleType: boolean, status: string, draftAndPublish: boolean }} opts
 * @param {any} schema
 */
async function fetchOneWithPopulateFallback(adapter, endpoint, entryId, opts, schema) {
	const baseParams = buildBasePopulateParams(schema);
	const flatFields = buildPopulateFields(schema);
	const attempts = [
		...(Object.keys(baseParams).length > 0 ? [baseParams] : []),
		...(flatFields.length > 0 ? [flatFields] : []),
		[]
	];

	let baseEntry = null;
	let usedAttemptIndex = -1;
	let lastErr = null;
	for (let i = 0; i < attempts.length; i++) {
		try {
			baseEntry = await adapter.getOne(endpoint, entryId, {
				...opts,
				populate: attempts[i]
			});
			usedAttemptIndex = i;
			break;
		} catch (err) {
			lastErr = err;
			const status = /** @type {any} */ (err)?.status;
			if (i < attempts.length - 1 && (!status || status === 400 || status === 414 || status === 422 || status >= 500)) {
				console.warn(`[Content Manager] Populate attempt ${i + 1} failed (${status || 'error'}), falling back:`, err?.message || err);
				continue;
			}
			throw err;
		}
	}

	if (!baseEntry && lastErr) throw lastErr;
	if (!baseEntry) return null;

	let resultEntry = baseEntry;

	// Step 2: if the entry has Dynamic Zone blocks with nested populatable fields, refine with targeted [on][usedCompUid]
	const targetedParams = buildTargetedDynamicZoneParams(schema, baseEntry);
	if (targetedParams) {
		try {
			const deepEntry = await adapter.getOne(endpoint, entryId, {
				...opts,
				populate: targetedParams
			});
			if (deepEntry) {
				resultEntry = deepEntry;
			}
		} catch (err) {
			console.warn('[Content Manager] Targeted Dynamic Zone populate failed, using base entry:', err?.message || err);
		}
	}

	// Step 3: if schema has nested component/media paths (depth >= 2) and flatFields wasn't already the winning attempt,
	// fetch flat dot-notation populate (1 bracket deep, up to 5 component levels) and merge any missing nested fields.
	const usedFlatAlready = usedAttemptIndex >= 0 && attempts[usedAttemptIndex] === flatFields;
	const hasNestedComponentPaths = flatFields.some((p) => p.includes('.'));
	if (!usedFlatAlready && hasNestedComponentPaths) {
		try {
			const flatEntry = await adapter.getOne(endpoint, entryId, {
				...opts,
				populate: flatFields
			});
			if (flatEntry?.attributes) {
				resultEntry = {
					...resultEntry,
					attributes: mergePopulatedAttributes(resultEntry.attributes, flatEntry.attributes)
				};
			}
		} catch {
			// Ignore if flat populate fallback is rejected; keep resultEntry intact
		}
	}

	return resultEntry;
}

/**
 * Determines the best human-readable primary display field for a schema.
 * Never hardcodes collection names; inspects schema attributes dynamically.
 *
 * @param {any} schema
 * @returns {string}
 */
export function getPrimaryDisplayField(schema) {
	const attrs = schema?.attributes || {};
	const preferred = [
		'title',
		'name',
		'headline',
		'heading',
		'label',
		'question',
		'username',
		'email',
		'slug'
	];
	for (const key of preferred) {
		if (attrs[key]) return key;
	}
	for (const [key, attr] of Object.entries(attrs)) {
		if (attr.type === 'string' || attr.type === 'uid' || attr.type === 'email') {
			return key;
		}
	}
	return 'id';
}

/**
 * Returns searchable string/text/uid/email field names for a schema.
 * @param {any} schema
 * @returns {string[]}
 */
export function getSearchableFields(schema) {
	const attrs = schema?.attributes || {};
	const fields = [];
	for (const [key, attr] of Object.entries(attrs)) {
		if (['string', 'text', 'uid', 'email'].includes(attr.type)) {
			fields.push(key);
		}
		if (fields.length >= 5) break;
	}
	return fields;
}

/**
 * Extracts a clean display title from a normalized Strapi entry.
 * @param {any} entry
 * @param {any} schema
 * @returns {string}
 */
export function getEntryDisplayTitle(entry, schema) {
	const attrs = entry?.attributes || {};
	const primaryKey = getPrimaryDisplayField(schema);
	const val = attrs[primaryKey];
	if (val !== undefined && val !== null && String(val).trim()) {
		return String(val).trim();
	}
	for (const fallback of ['title', 'name', 'slug', 'email', 'username']) {
		if (attrs[fallback]) return String(attrs[fallback]);
	}
	return entry?.documentId ? `Entry ${entry.documentId}` : `Entry #${entry?.id ?? 'New'}`;
}

/**
 * Normalizes a Strapi media object for UI display and form editing.
 * @param {any} media
 */
function normalizeMediaItem(media) {
	if (!media || typeof media !== 'object') return media;
	const raw = media.data ? (media.data.attributes ? { id: media.data.id, ...media.data.attributes } : media.data) : media;
	const attrs = raw.attributes ? { id: raw.id, documentId: raw.documentId, ...raw.attributes } : raw;
	if (!attrs || typeof attrs !== 'object') return null;
	return {
		id: attrs.id,
		documentId: attrs.documentId || null,
		name: attrs.name || attrs.alternativeText || `Media #${attrs.id}`,
		url: attrs.url || '',
		mime: attrs.mime || '',
		width: attrs.width || null,
		height: attrs.height || null,
		size: attrs.size || null,
		alternativeText: attrs.alternativeText || ''
	};
}

/**
 * Normalizes a Strapi relation item for RelationField.
 * @param {any} rel
 * @param {string} [displayField='name']
 */
function normalizeRelationItem(rel, displayField = 'name') {
	if (!rel || typeof rel !== 'object') return rel;
	const raw = rel.attributes ? { id: rel.id, documentId: rel.documentId, ...rel.attributes } : rel;
	if (!raw || (!raw.id && !raw.documentId)) return null;
	const label =
		raw[displayField] ||
		raw.title ||
		raw.name ||
		raw.slug ||
		raw.username ||
		raw.email ||
		`ID: ${raw.id || raw.documentId}`;
	return {
		id: raw.id,
		documentId: raw.documentId || null,
		label: String(label)
	};
}

/**
 * Converts a fetched Strapi entry's attributes into clean editor form data matching SchemaForm.
 *
 * @param {any} attributes
 * @param {any} schema
 * @returns {Record<string, any>}
 */
export function normalizeEntryForEditor(attributes, schema) {
	const source = attributes || {};
	const schemaAttrs = schema?.attributes || {};
	/** @type {Record<string, any>} */
	const formData = {};

	for (const [key, attr] of Object.entries(schemaAttrs)) {
		const val = source[key];
		if (val === undefined || val === null) {
			if (attr.type === 'component') {
				formData[key] = attr.repeatable ? [] : {};
			} else if (attr.type === 'dynamiczone') {
				formData[key] = [];
			} else if (attr.type === 'media' && attr.multiple) {
				formData[key] = [];
			} else if (
				attr.type === 'relation' &&
				(attr.relation === 'oneToMany' || attr.relation === 'manyToMany' || attr.multiple)
			) {
				formData[key] = [];
			} else {
				formData[key] = attr.default !== null && attr.default !== undefined ? attr.default : null;
			}
			continue;
		}

		switch (attr.type) {
			case 'blocks':
				formData[key] = Array.isArray(val) ? strapiBlocksToHtml(val) : String(val);
				break;

			case 'media': {
				const rawList = val?.data !== undefined ? val.data : val;
				if (attr.multiple || Array.isArray(rawList)) {
					const items = Array.isArray(rawList) ? rawList : rawList ? [rawList] : [];
					formData[key] = items.map(normalizeMediaItem).filter(Boolean);
				} else {
					formData[key] = normalizeMediaItem(rawList);
				}
				break;
			}

			case 'relation': {
				const rawRel = val?.data !== undefined ? val.data : val;
				const isMulti =
					attr.relation === 'oneToMany' || attr.relation === 'manyToMany' || attr.multiple;
				if (isMulti || Array.isArray(rawRel)) {
					const items = Array.isArray(rawRel) ? rawRel : rawRel ? [rawRel] : [];
					formData[key] = items
						.map((r) => normalizeRelationItem(r, attr.displayField))
						.filter(Boolean);
				} else {
					formData[key] = normalizeRelationItem(rawRel, attr.displayField);
				}
				break;
			}

			case 'date': {
				const s = String(val);
				if (attr.dateType === 'date' && s.includes('T')) {
					formData[key] = s.slice(0, 10);
				} else if (attr.dateType === 'datetime' && s.length >= 16) {
					formData[key] = s.slice(0, 16);
				} else {
					formData[key] = s;
				}
				break;
			}

			case 'json':
				formData[key] = typeof val === 'string' ? val : JSON.stringify(val, null, 2);
				break;

			case 'component':
				if (attr.repeatable) {
					formData[key] = Array.isArray(val)
						? val.map((item) => normalizeEntryForEditor(item, attr.schema))
						: [];
				} else {
					formData[key] =
						typeof val === 'object' ? normalizeEntryForEditor(val, attr.schema) : {};
				}
				break;

			case 'dynamiczone':
				formData[key] = Array.isArray(val)
					? val.map((block) => {
						const compUid = block?.__component;
						const compSchema = compUid ? attr.schemas?.[compUid] : null;
						return compSchema
							? { __component: compUid, ...normalizeEntryForEditor(block, compSchema) }
							: block;
					})
					: [];
				break;

			default:
				formData[key] = val;
		}
	}

	return formData;
}

/**
 * Lists paginated entries for a Collection Type or fetches the Single Type entry.
 *
 * @param {any} schema
 * @param {object} [options]
 */
export async function listContentEntries(
	schema,
	{ page = 1, pageSize = 15, sort = 'updatedAt:desc', search = '', status = 'all' } = {}
) {
	const adapter = await getStrapiAdapter();
	const endpoint = schema.endpoint || (schema.kind === 'singleType' ? schema.singularName : schema.pluralName);
	const displayField = getPrimaryDisplayField(schema);

	if (schema.kind === 'singleType') {
		const targetStatus = status === 'published' ? 'published' : 'draft';
		const [entry, publishedEntry] = await Promise.all([
			fetchOneWithPopulateFallback(
				adapter,
				endpoint,
				null,
				{
					isSingleType: true,
					status: targetStatus,
					draftAndPublish: schema.draftAndPublish
				},
				schema
			),
			schema.draftAndPublish && targetStatus === 'draft'
				? adapter
					.getOne(endpoint, null, {
						isSingleType: true,
						status: 'published',
						draftAndPublish: true,
						populate: []
					})
					.catch(() => null)
				: Promise.resolve(null)
		]);

		const activeEntry = entry || publishedEntry;
		const resolvedPublishedAt =
			publishedEntry?.attributes?.publishedAt || activeEntry?.attributes?.publishedAt || null;

		const items = activeEntry
			? [
				{
					id: activeEntry.id,
					documentId: activeEntry.documentId,
					displayTitle: getEntryDisplayTitle(activeEntry, schema),
					status: schema.draftAndPublish
						? resolvedPublishedAt
							? 'published'
							: 'draft'
						: 'published',
					createdAt: activeEntry.attributes?.createdAt || null,
					updatedAt: activeEntry.attributes?.updatedAt || null,
					publishedAt: resolvedPublishedAt
				}
			]
			: [];

		return {
			entries: items,
			pagination: { page: 1, pageSize: 1, pageCount: items.length ? 1 : 0, total: items.length },
			displayField
		};
	}

	const searchFields = getSearchableFields(schema);
	const [{ entries, pagination }, publishedRes] = await Promise.all([
		adapter.listPaginated(endpoint, {
			page,
			pageSize,
			sort,
			search,
			searchFields,
			status,
			draftAndPublish: schema.draftAndPublish
		}),
		schema.draftAndPublish && status === 'all'
			? adapter
				.listPaginated(endpoint, {
					page,
					pageSize,
					sort,
					search,
					searchFields,
					status: 'published',
					draftAndPublish: true
				})
				.catch(() => ({ entries: [] }))
			: Promise.resolve({ entries: [] })
	]);

	const publishedMap = new Map();
	for (const pub of publishedRes?.entries || []) {
		const key = pub.documentId || pub.id;
		if (key) publishedMap.set(String(key), pub.attributes?.publishedAt || null);
	}

	return {
		entries: entries.map((entry) => {
			const key = String(entry.documentId || entry.id || '');
			const resolvedPublishedAt =
				entry.attributes?.publishedAt || (key ? publishedMap.get(key) : null) || null;
			return {
				id: entry.id,
				documentId: entry.documentId,
				displayTitle: getEntryDisplayTitle(entry, schema),
				status: schema.draftAndPublish
					? resolvedPublishedAt
						? 'published'
						: 'draft'
					: 'published',
				createdAt: entry.attributes?.createdAt || null,
				updatedAt: entry.attributes?.updatedAt || null,
				publishedAt: resolvedPublishedAt
			};
		}),
		pagination,
		displayField
	};
}

/**
 * Fetches full entry details + editor-normalized data for a single entry.
 *
 * @param {any} schema
 * @param {string|number|null} entryId
 * @param {{ status?: 'draft'|'published' }} [options]
 */
export async function getContentEntryDetail(schema, entryId, { status = 'draft' } = {}) {
	const adapter = await getStrapiAdapter();
	const isSingleType = schema.kind === 'singleType';
	const endpoint = schema.endpoint || (isSingleType ? schema.singularName : schema.pluralName);

	const [primaryEntry, publishedCheck] = await Promise.all([
		fetchOneWithPopulateFallback(
			adapter,
			endpoint,
			entryId,
			{
				isSingleType,
				status,
				draftAndPublish: schema.draftAndPublish
			},
			schema
		),
		schema.draftAndPublish && status === 'draft'
			? adapter
				.getOne(endpoint, entryId, {
					isSingleType,
					status: 'published',
					draftAndPublish: true,
					populate: []
				})
				.catch(() => null)
			: Promise.resolve(null)
	]);

	let entry = primaryEntry;

	if (!entry && publishedCheck) {
		entry = await fetchOneWithPopulateFallback(
			adapter,
			endpoint,
			entryId,
			{
				isSingleType,
				status: 'published',
				draftAndPublish: true
			},
			schema
		);
	}

	if (!entry) return null;

	const resolvedPublishedAt =
		publishedCheck?.attributes?.publishedAt || entry.attributes?.publishedAt || null;
	const formData = normalizeEntryForEditor(entry.attributes, schema);

	return {
		id: entry.id,
		documentId: entry.documentId,
		displayTitle: getEntryDisplayTitle(entry, schema),
		status: schema.draftAndPublish
			? resolvedPublishedAt
				? 'published'
				: 'draft'
			: 'published',
		createdAt: entry.attributes?.createdAt || null,
		updatedAt: entry.attributes?.updatedAt || null,
		publishedAt: resolvedPublishedAt,
		rawAttributes: entry.attributes,
		formData,
		adminUrl: adapter.adminLink(entry, schema.singularName, schema.kind, schema.uid)
	};
}

/**
 * Saves, creates (for Single Types), updates, or publishes an entry with concurrency & schema validation.
 *
 * @param {object} params
 * @param {any} params.schema
 * @param {string|number|null} params.entryId
 * @param {Record<string, any>} params.data
 * @param {'save'|'draft'|'publish'} [params.action='save']
 * @param {string|null} [params.expectedUpdatedAt=null]
 * @param {boolean} [params.force=false]
 * @param {boolean} [params.createSingle=false]
 */
export async function saveContentEntry({
	schema,
	entryId,
	data,
	action = 'save',
	expectedUpdatedAt = null,
	force = false,
	createSingle = false
}) {
	const adapter = await getStrapiAdapter();
	const isSingleType = schema.kind === 'singleType';
	const endpoint = schema.endpoint || (isSingleType ? schema.singularName : schema.pluralName);

	// 1. Concurrency check against latest Strapi record
	if (!createSingle && !force && expectedUpdatedAt) {
		const current = await adapter.getOne(endpoint, entryId, {
			isSingleType,
			status: 'draft',
			draftAndPublish: schema.draftAndPublish
		});
		if (
			current?.attributes?.updatedAt &&
			current.attributes.updatedAt !== expectedUpdatedAt
		) {
			const conflictErr = new Error(
				'This entry was modified in Strapi after you opened it. Reload the latest version or confirm overwrite.'
			);
			// @ts-ignore
			conflictErr.status = 409;
			// @ts-ignore
			conflictErr.errorCode = 'CONCURRENT_MODIFICATION';
			// @ts-ignore
			conflictErr.latestUpdatedAt = current.attributes.updatedAt;
			throw conflictErr;
		}
	}

	// 2. Sanitize HTML / rich-text fields
	const sanitized = sanitizePayloadBySchema(data || {}, schema);

	// 3. Validate against latest Strapi schema
	const validation = validateContentData(schema, sanitized);
	if (!validation.valid) {
		const valErr = new Error('Validation failed against the current Strapi schema.');
		// @ts-ignore
		valErr.status = 400;
		// @ts-ignore
		valErr.errorCode = 'SCHEMA_VALIDATION_FAILED';
		// @ts-ignore
		valErr.issues = validation.issues;
		throw valErr;
	}

	// 4. Build Strapi version-specific payload
	const { payload, warnings } = buildStrapiPayload(sanitized, schema, adapter, {
		isUpdate: !createSingle
	});

	const wantsPublish = action === 'publish' && schema.draftAndPublish;
	const saveAsDraft = schema.draftAndPublish ? !wantsPublish : false;

	let resultEntry;
	if (createSingle && isSingleType) {
		resultEntry = await adapter.create(endpoint, payload, {
			draft: saveAsDraft,
			isSingleType: true
		});
	} else {
		const targetId = adapter.version === '5' ? entryId : entryId;
		resultEntry = await adapter.update(endpoint, targetId, payload, {
			draft: saveAsDraft,
			isSingleType
		});
	}

	if (wantsPublish) {
		const publishId = resultEntry?.documentId || resultEntry?.id || entryId;
		resultEntry = await adapter.publish(endpoint, publishId, { isSingleType });
	}

	return {
		entry: resultEntry,
		warnings,
		adminUrl: adapter.adminLink(resultEntry, schema.singularName, schema.kind, schema.uid),
		updatedAt: resultEntry?.attributes?.updatedAt || new Date().toISOString(),
		publishedAt: resultEntry?.attributes?.publishedAt || null,
		status: schema.draftAndPublish
			? resultEntry?.attributes?.publishedAt || wantsPublish
				? 'published'
				: 'draft'
			: 'published'
	};
}

/**
 * Lists media assets from Strapi Media Library (/api/upload/files).
 *
 * @param {object} [options]
 * @param {number} [options.page=1]
 * @param {number} [options.pageSize=24]
 * @param {string} [options.search='']
 */
export async function listStrapiMedia({ page = 1, pageSize = 24, search = '' } = {}) {
	const params = new URLSearchParams();
	params.set('sort', 'createdAt:desc');
	params.set('pagination[page]', String(page));
	params.set('pagination[pageSize]', String(pageSize));
	if (search && search.trim()) {
		params.set('filters[name][$containsi]', search.trim());
	}

	const res = await strapiFetch(`/api/upload/files?${params.toString()}`);
	const rawList = Array.isArray(res) ? res : res?.results || res?.data || [];

	const files = rawList.map((f) => normalizeMediaItem(f)).filter(Boolean);
	const pagination = res?.pagination || {
		page,
		pageSize,
		total: files.length,
		pageCount: Math.max(1, Math.ceil(files.length / pageSize))
	};

	const conn = getActiveConnection();
	return {
		files,
		pagination,
		strapiBaseUrl: normalizeStrapiUrl(conn.strapiUrl)
	};
}
