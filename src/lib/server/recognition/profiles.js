/**
 * profiles.js
 *
 * Configurable, website- and content-type-aware recognition profiles for the
 * model-free Universal Intelligent Document Processing Engine.
 *
 * Supports all authorized 12thWonder and TestLifecycle content types as well as
 * dynamically discovered future Strapi content types via resolveProfile().
 *
 * @module recognition/profiles
 */

/**
 * Common semantic roles supported across all content types.
 */
export const COMMON_SEMANTIC_ROLES = [
	'title',
	'subtitle',
	'description',
	'introduction',
	'section_heading',
	'subheading',
	'section_content',
	'image_caption',
	'faq_heading',
	'faq_question',
	'faq_answer',
	'conclusion_heading',
	'conclusion_content',
	'cta_heading',
	'cta_description',
	'author_info',
	'date_info',
	'references',
	'seo_metadata',
	'ambiguous',
	'excluded'
];

/**
 * Shared base recognition rules reused across all profiles.
 */
const BASE_PROFILE = {
	tocEnabled: true,
	tocRules: {
		includeFaqHeading: false,
		includeConclusionHeading: false,
		includeCtaHeading: false,
		maxDepth: 2
	},
	faqEnabled: true,
	ctaEnabled: true,
	requiredRoles: ['title'],
	optionalRoles: [
		'subtitle',
		'description',
		'introduction',
		'section_heading',
		'subheading',
		'section_content',
		'faq_heading',
		'faq_question',
		'faq_answer',
		'conclusion_heading',
		'conclusion_content',
		'cta_heading',
		'cta_description',
		'author_info',
		'date_info',
		'references',
		'seo_metadata'
	],
	faqHeadingPatterns: [
		/^frequently\s+asked\s+questions$/i,
		/^faqs?$/i,
		/^common\s+questions$/i,
		/^questions\s+(&|and)\s+answers$/i
	],
	conclusionHeadingPatterns: [
		/^conclusion$/i,
		/^summary$/i,
		/^final\s+thoughts$/i,
		/^key\s+takeaways$/i,
		/^wrapping\s+up$/i
	],
	ctaActionPatterns: [
		/^ready\s+to\b/i,
		/^get\s+started\b/i,
		/^book\s+(a|your)\b/i,
		/^schedule\s+(a|your)\b/i,
		/^request\s+(a|your)\b/i,
		/^contact\s+(us|our)\b/i,
		/^talk\s+to\b/i,
		/^start\s+(your|building|automating)\b/i,
		/^learn\s+how\b/i,
		/^discover\s+how\b/i
	],
	metadataPatterns: {
		author: [/^(?:author|written\s+by|by)\s*:\s*(.+)$/i, /^[Bb]y\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3})$/],
		date: [/^(?:date|published(?:\s+on)?|publish\s+date)\s*:\s*(.+)$/i],
		description: [/^(?:short\s+description|summary|excerpt|abstract)\s*:\s*(.+)$/i],
		references: [/^(?:references|sources|citations|bibliography)\s*:?$/i],
		seo: [/^seo\s+(?:title|description|keywords)\s*:\s*(.+)$/i]
	},
	mediaRequirements: {
		coverImageRequired: false,
		allowEmbeddedImages: true
	},
	rolePatterns: /** @type {Record<string, RegExp[]>} */ ({}),
	defaults: /** @type {Record<string, any>} */ ({})
};

/**
 * Case-study specific role patterns (shared by 12thWonder & TestLifecycle case studies).
 */
const CASE_STUDY_ROLE_PATTERNS = {
	client_overview: [
		/\bclient\s+overview\b/i,
		/\babout\s+the\s+client\b/i,
		/\bcustomer\s+profile\b/i,
		/\bcompany\s+background\b/i,
		/\bclient\s+background\b/i
	],
	business_challenges: [
		/\bbusiness\s+challenges?\b/i,
		/\bthe\s+challenge\b/i,
		/\bchallenges?\b/i,
		/\bproblem\s+statement\b/i,
		/\bpain\s+points?\b/i
	],
	objectives: [/\bobjectives?\b/i, /\bgoals?\b/i, /\bproject\s+scope\b/i],
	solution: [
		/^solutions?$/i,
		/\bthe\s+solution\b/i,
		/\bsolution\s+overview\b/i,
		/\bour\s+approach\b/i,
		/\bproposed\s+solution\b/i,
		/\barchitecture\b/i
	],
	implementation: [
		/\bimplementation\b/i,
		/\bdeployment\b/i,
		/\bexecution\b/i,
		/\bhow\s+it\s+works\b/i
	],
	results: [
		/\bresults?\b/i,
		/\boutcomes?\b/i,
		/\bbusiness\s+impact\b/i,
		/\bimpact\b/i
	],
	benefits: [/\bbenefits?\b/i, /\bvalue\s+delivered\b/i, /\badvantages?\b/i],
	performance_metrics: [
		/\bperformance\s+metrics?\b/i,
		/\bkey\s+metrics?\b/i,
		/\bmeasurable\s+results?\b/i,
		/\bkpis?\b/i
	],
	testimonials: [/\btestimonials?\b/i, /\bclient\s+quote\b/i, /\bcustomer\s+feedback\b/i]
};

/**
 * News & Events specific role patterns.
 */
const NEWS_EVENT_ROLE_PATTERNS = {
	event_name: [/\bevent\s+name\b/i, /\bwebinar\b/i, /\bconference\b/i, /\bsummit\b/i],
	announcement: [/\bannouncement\b/i, /\bpress\s+release\b/i, /\bnews\s+update\b/i],
	event_date: [
		/^(?:event\s+date|date\s*(?:&|and)\s*time|when)\s*:\s*(.+)$/i,
		/\bevent\s+schedule\b/i
	],
	venue: [/^(?:venue|hall|facility)\s*:\s*(.+)$/i],
	location: [/^(?:location|city|where|address)\s*:\s*(.+)$/i],
	registration_details: [
		/\bregistration\b/i,
		/\bhow\s+to\s+(?:register|attend|join)\b/i,
		/\brsvp\b/i
	],
	speakers: [/\bspeakers?\b/i, /\bpresenters?\b/i, /\bpanelists?\b/i],
	event_highlights: [
		/\bevent\s+highlights?\b/i,
		/\bkey\s+highlights?\b/i,
		/\bagenda\b/i,
		/\bwhat\s+to\s+expect\b/i
	]
};

/**
 * Built-in configurable profiles for authorized 12thWonder & TestLifecycle content types.
 */
export const CONTENT_TYPE_PROFILES = [
	{
		...BASE_PROFILE,
		id: '12thwonder-blog',
		website: '12thWonder',
		contentTypeUid: 'api::blog.blog',
		displayName: '12thWonder Blog',
		tocEnabled: true,
		faqEnabled: true,
		ctaEnabled: true
	},
	{
		...BASE_PROFILE,
		id: '12thwonder-article',
		website: '12thWonder',
		contentTypeUid: 'api::article.article',
		displayName: '12thWonder Article',
		tocEnabled: true,
		faqEnabled: true,
		ctaEnabled: true
	},
	{
		...BASE_PROFILE,
		id: '12thwonder-casestudy',
		website: '12thWonder',
		contentTypeUid: 'api::casestudy.casestudy',
		displayName: '12thWonder Case Study',
		tocEnabled: false,
		faqEnabled: false,
		ctaEnabled: true,
		optionalRoles: [...BASE_PROFILE.optionalRoles, ...Object.keys(CASE_STUDY_ROLE_PATTERNS)],
		rolePatterns: CASE_STUDY_ROLE_PATTERNS
	},
	{
		...BASE_PROFILE,
		id: 'testlifecycle-titan-blog',
		website: 'TestLifecycle',
		contentTypeUid: 'api::titan-blog.titan-blog',
		displayName: 'TestLifecycle Titan Blog',
		tocEnabled: true,
		faqEnabled: true,
		ctaEnabled: true
	},
	{
		...BASE_PROFILE,
		id: 'testlifecycle-titan-case-study',
		website: 'TestLifecycle',
		contentTypeUid: 'api::titan-case-study.titan-case-study',
		displayName: 'TestLifecycle Titan Case Study',
		tocEnabled: false,
		faqEnabled: false,
		ctaEnabled: true,
		optionalRoles: [...BASE_PROFILE.optionalRoles, ...Object.keys(CASE_STUDY_ROLE_PATTERNS)],
		rolePatterns: CASE_STUDY_ROLE_PATTERNS
	},
	{
		...BASE_PROFILE,
		id: 'testlifecycle-titan-news-and-event',
		website: 'TestLifecycle',
		contentTypeUid: 'api::titan-news-and-event.titan-news-and-event',
		displayName: 'TestLifecycle Titan News & Events',
		tocEnabled: false,
		faqEnabled: false,
		ctaEnabled: true,
		optionalRoles: [...BASE_PROFILE.optionalRoles, ...Object.keys(NEWS_EVENT_ROLE_PATTERNS)],
		rolePatterns: NEWS_EVENT_ROLE_PATTERNS
	}
];

/**
 * Resolves the recognition profile for a given Strapi contentTypeUid and optional website.
 * Falls back to a generic dynamically constructed profile for newly discovered Strapi schemas.
 *
 * @param {string} [contentTypeUid]
 * @param {string} [website]
 * @param {any} [discoveredSchema]
 */
export function resolveRecognitionProfile(contentTypeUid = '', website = '', discoveredSchema = null) {
	const normUid = (contentTypeUid || '').trim().toLowerCase();
	const normSite = (website || '').trim().toLowerCase();

	if (normUid) {
		const exact = CONTENT_TYPE_PROFILES.find(
			(p) =>
				p.contentTypeUid.toLowerCase() === normUid &&
				(!normSite || p.website.toLowerCase() === normSite)
		);
		if (exact) return exact;

		const byUid = CONTENT_TYPE_PROFILES.find((p) => p.contentTypeUid.toLowerCase() === normUid);
		if (byUid) return byUid;
	}

	// Dynamic fallback for newly discovered Strapi content types
	const attrs = discoveredSchema?.attributes || {};
	const attrNames = Object.keys(attrs).map((k) => k.toLowerCase());
	const hasTocField = attrNames.some((n) => n.includes('toc') || n.includes('tableofcontents'));
	const hasFaqField = attrNames.some((n) => n.includes('faq'));
	const isCaseStudy = normUid.includes('case-study') || normUid.includes('casestudy');
	const isNewsEvent = normUid.includes('news') || normUid.includes('event');

	return {
		...BASE_PROFILE,
		id: normUid || 'generic-document',
		website: website || 'Generic',
		contentTypeUid: contentTypeUid || 'generic',
		displayName: discoveredSchema?.displayName || contentTypeUid || 'Generic Document',
		tocEnabled: hasTocField || (!isCaseStudy && !isNewsEvent),
		faqEnabled: hasFaqField || (!isCaseStudy && !isNewsEvent),
		ctaEnabled: true,
		rolePatterns: isCaseStudy
			? CASE_STUDY_ROLE_PATTERNS
			: isNewsEvent
				? NEWS_EVENT_ROLE_PATTERNS
				: {},
		isDynamicFallback: true
	};
}

/**
 * Inspects a discovered Strapi schema against a recognition profile and flags
 * any custom CMS fields whose semantic purpose is not yet mapped/configured.
 *
 * @param {any} discoveredSchema
 * @param {ReturnType<typeof resolveRecognitionProfile>} profile
 * @returns {{ mappedFields: string[], unconfiguredFields: { field: string, type: string, required: boolean, reason: string }[] }}
 */
export function auditSchemaAgainstProfile(discoveredSchema, profile) {
	const attrs = discoveredSchema?.attributes || {};
	const knownKeywords = [
		'title',
		'name',
		'heading',
		'subtitle',
		'description',
		'summary',
		'excerpt',
		'intro',
		'content',
		'body',
		'toc',
		'faq',
		'cta',
		'slug',
		'seo',
		'author',
		'date',
		'image',
		'cover',
		'banner',
		'thumbnail',
		'reference',
		...Object.keys(profile.rolePatterns || {}).map((r) => r.replace(/_/g, ''))
	];

	/** @type {string[]} */
	const mappedFields = [];
	/** @type {{ field: string, type: string, required: boolean, reason: string }[]} */
	const unconfiguredFields = [];

	for (const [field, attr] of Object.entries(attrs)) {
		if (attr?.manualOnly) continue;
		const norm = field.toLowerCase().replace(/[^a-z0-9]/g, '');
		const isRecognized = knownKeywords.some((kw) => norm.includes(kw));
		if (isRecognized) {
			mappedFields.push(field);
		} else {
			unconfiguredFields.push({
				field,
				type: attr?.type || 'unknown',
				required: Boolean(attr?.required),
				reason: `Custom field "${field}" (${attr?.type || 'unknown'}) has no semantic definition in profile "${profile.id}". Flagged for administrator configuration.`
			});
		}
	}

	return { mappedFields, unconfiguredFields };
}
