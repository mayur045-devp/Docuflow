/**
 * metadata-generator.js
 *
 * Phase 6: Deterministic Metadata Extraction & Generation (Model-Free).
 *
 * Extracts existing metadata from UniversalStructuredDocument, generates
 * supported derived metadata (extractive summary, slug, SEO title/description,
 * reading time, keywords) without inventing unsupported claims, and applies
 * approved website-specific defaults only when configured.
 *
 * Explicitly tags every metadata field as:
 *   - 'extracted'
 *   - 'generated'
 *   - 'default'
 *   - 'unresolved'
 *
 * @module recognition/metadata-generator
 */

import { generateSlug } from '../../shared/slug.js';

const STOPWORDS = new Set([
	'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of',
	'with', 'by', 'from', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
	'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should',
	'may', 'might', 'can', 'this', 'that', 'these', 'those', 'it', 'its', 'they',
	'their', 'them', 'we', 'our', 'you', 'your', 'not', 'no', 'more', 'most',
	'each', 'every', 'all', 'both', 'few', 'many', 'some', 'such', 'than', 'too',
	'very', 'just', 'into', 'over', 'when', 'where', 'why', 'how', 'what', 'which',
	'who', 'whom', 'about', 'after', 'before', 'between', 'through', 'during'
]);

/**
 * Tokenizes text into normalized non-stopword terms.
 * @param {string} text
 * @returns {string[]}
 */
function tokenizeTerms(text) {
	return (text || '')
		.toLowerCase()
		.replace(/[^a-z0-9\s-]/g, ' ')
		.split(/\s+/)
		.filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

/**
 * Truncates text cleanly at a word boundary within maxLength.
 * @param {string} text
 * @param {number} maxLength
 * @returns {string}
 */
export function truncateAtWordBoundary(text, maxLength) {
	const clean = (text || '').replace(/\s+/g, ' ').trim();
	if (!maxLength || clean.length <= maxLength) return clean;
	const sliced = clean.slice(0, Math.max(1, maxLength - 3));
	const lastSpace = sliced.lastIndexOf(' ');
	const base = lastSpace > maxLength * 0.5 ? sliced.slice(0, lastSpace) : sliced;
	return `${base.replace(/[,;:\s]+$/, '')}...`;
}

/**
 * Generates an extractive summary from the document's introduction and early body
 * sentences using title-term overlap + position ranking (never rewriting facts).
 *
 * @param {ReturnType<import('./structured-doc.js').buildUniversalStructuredDocument>} universalDoc
 * @param {number} [maxLength=280]
 * @returns {{ text: string, sourceBlockIds: string[] }}
 */
export function generateExtractiveSummary(universalDoc, maxLength = 280) {
	const titleTerms = new Set(tokenizeTerms(universalDoc.metadata.title?.text || ''));
	const candidateBlocks = [
		...(universalDoc.introduction?.blocks || []),
		...((universalDoc.sections?.[0]?.contentBlocks) || [])
	].filter((b) => b.type === 'paragraph' && (b.text || '').trim().length >= 30);

	if (candidateBlocks.length === 0) {
		return { text: '', sourceBlockIds: [] };
	}

	/** @type {{ sentence: string, score: number, blockId: string, order: number }[]} */
	const ranked = [];
	let order = 0;

	for (const block of candidateBlocks.slice(0, 6)) {
		const sentences = (block.text || '')
			.split(/(?<=[.!?])\s+/)
			.map((s) => s.trim())
			.filter((s) => s.length >= 25);

		for (const sentence of sentences) {
			order += 1;
			const terms = tokenizeTerms(sentence);
			let overlap = 0;
			for (const t of terms) {
				if (titleTerms.has(t)) overlap += 1;
			}
			const posScore = Math.max(0, 10 - order);
			const lenScore = sentence.length >= 50 && sentence.length <= 220 ? 3 : 0;
			ranked.push({
				sentence,
				score: overlap * 4 + posScore + lenScore,
				blockId: block.id,
				order
			});
		}
	}

	if (ranked.length === 0) {
		const first = candidateBlocks[0];
		return {
			text: truncateAtWordBoundary(first.text, maxLength),
			sourceBlockIds: [first.id]
		};
	}

	ranked.sort((a, b) => b.score - a.score);
	const chosen = [ranked[0]];

	// Add second top sentence in original order if it fits cleanly
	if (ranked.length > 1 && chosen[0].sentence.length + ranked[1].sentence.length + 1 <= maxLength) {
		chosen.push(ranked[1]);
		chosen.sort((a, b) => a.order - b.order);
	}

	const combined = chosen.map((c) => c.sentence).join(' ');
	const text = combined.length <= maxLength ? combined : truncateAtWordBoundary(chosen[0].sentence, maxLength);
	const sourceBlockIds = [...new Set(chosen.map((c) => c.blockId))];
	return { text, sourceBlockIds };
}

/**
 * Extracts top relevant keywords from title and section headings using TF scoring.
 * @param {ReturnType<import('./structured-doc.js').buildUniversalStructuredDocument>} universalDoc
 * @param {number} [limit=6]
 * @returns {string[]}
 */
export function extractRelevantKeywords(universalDoc, limit = 6) {
	const counts = new Map();
	const addTerms = (text, weight) => {
		for (const term of tokenizeTerms(text)) {
			counts.set(term, (counts.get(term) || 0) + weight);
		}
	};

	addTerms(universalDoc.metadata.title?.text || '', 3);
	for (const sec of universalDoc.sections || []) {
		addTerms(sec.heading?.text || '', 2);
	}
	for (const block of (universalDoc.introduction?.blocks || []).slice(0, 3)) {
		addTerms(block.text || '', 1);
	}

	return [...counts.entries()]
		.sort((a, b) => b[1] - a[1])
		.slice(0, limit)
		.map(([term]) => term);
}

/**
 * Computes deterministic reading time in minutes from total body word count.
 * @param {ReturnType<import('./structured-doc.js').buildUniversalStructuredDocument>} universalDoc
 * @returns {{ minutes: number, label: string }}
 */
export function computeReadingTime(universalDoc) {
	const allBlocks = [
		...(universalDoc.introduction?.blocks || []),
		...(universalDoc.sections || []).flatMap((s) => [
			s.heading,
			...s.contentBlocks,
			...s.subsections.flatMap((sub) => [sub.heading, ...sub.contentBlocks])
		]),
		...(universalDoc.faq?.items || []).flatMap((f) => [f.questionBlock, ...f.answerBlocks]),
		...(universalDoc.conclusion?.contentBlocks || []),
		...(universalDoc.cta?.descriptionBlocks || [])
	].filter(Boolean);

	const totalWords = allBlocks.reduce((sum, b) => {
		const words = (b.text || '').trim().split(/\s+/).filter(Boolean).length;
		return sum + words;
	}, 0);

	const minutes = Math.max(1, Math.ceil(totalWords / 200));
	return { minutes, label: `${minutes} min read` };
}

/**
 * Generates a complete, provenance-tracked metadata report for a UniversalStructuredDocument.
 *
 * @param {ReturnType<import('./structured-doc.js').buildUniversalStructuredDocument>} universalDoc
 * @param {any} profile
 * @param {object} [constraints]
 * @param {number} [constraints.titleMaxLength=200]
 * @param {number} [constraints.slugMaxLength=120]
 * @param {number} [constraints.descriptionMaxLength=300]
 * @param {number} [constraints.seoTitleMaxLength=60]
 * @param {number} [constraints.seoDescriptionMaxLength=160]
 */
export function generateDeterministicMetadata(universalDoc, profile, constraints = {}) {
	const titleMax = constraints.titleMaxLength || 200;
	const slugMax = constraints.slugMaxLength || 120;
	const descMax = constraints.descriptionMaxLength || 300;
	const seoTitleMax = constraints.seoTitleMaxLength || 60;
	const seoDescMax = constraints.seoDescriptionMaxLength || 160;

	const defaults = profile?.defaults || {};

	// 1. Title
	const rawTitle = universalDoc.metadata.title?.text || '';
	const title = rawTitle
		? {
				value: truncateAtWordBoundary(rawTitle, titleMax),
				source: /** @type {'extracted'} */ ('extracted'),
				sourceBlockIds: universalDoc.metadata.title ? [universalDoc.metadata.title.blockId] : [],
				reason: 'Extracted from primary document title block.'
			}
		: {
				value: null,
				source: /** @type {'unresolved'} */ ('unresolved'),
				sourceBlockIds: [],
				reason: 'No explicit title found in document.'
			};

	// 2. Slug
	const slug = rawTitle
		? {
				value: generateSlug(rawTitle).slice(0, slugMax).replace(/-+$/, ''),
				source: /** @type {'generated'} */ ('generated'),
				sourceBlockIds: title.sourceBlockIds,
				reason: 'Generated deterministically from extracted title.'
			}
		: {
				value: null,
				source: /** @type {'unresolved'} */ ('unresolved'),
				sourceBlockIds: [],
				reason: 'Cannot generate slug without a title.'
			};

	// 3. Description / Excerpt
	const explicitDesc = universalDoc.metadata.description;
	let description;
	if (explicitDesc?.text) {
		const cleaned = explicitDesc.text.replace(/^(?:short\s+description|summary|excerpt|abstract)\s*:\s*/i, '').trim();
		description = {
			value: truncateAtWordBoundary(cleaned, descMax),
			source: /** @type {'extracted'} */ ('extracted'),
			sourceBlockIds: [explicitDesc.blockId],
			reason: 'Extracted from explicit description block.'
		};
	} else {
		const summary = generateExtractiveSummary(universalDoc, descMax);
		description = summary.text
			? {
					value: summary.text,
					source: /** @type {'generated'} */ ('generated'),
					sourceBlockIds: summary.sourceBlockIds,
					reason: 'Generated via extractive sentence ranking from document opening content.'
				}
			: {
					value: null,
					source: /** @type {'unresolved'} */ ('unresolved'),
					sourceBlockIds: [],
					reason: 'Insufficient body text for extractive summary.'
				};
	}

	// 4. SEO Title & Description
	const seoBlocks = universalDoc.metadata.seo || [];
	const explicitSeoTitle = seoBlocks.find((b) => /^seo\s+title\s*:/i.test(b.text));
	const explicitSeoDesc = seoBlocks.find((b) => /^seo\s+description\s*:/i.test(b.text));

	const seoTitle = explicitSeoTitle
		? {
				value: truncateAtWordBoundary(explicitSeoTitle.text.replace(/^seo\s+title\s*:\s*/i, ''), seoTitleMax),
				source: /** @type {'extracted'} */ ('extracted'),
				sourceBlockIds: [explicitSeoTitle.blockId],
				reason: 'Extracted from explicit SEO Title line.'
			}
		: title.value
			? {
					value: truncateAtWordBoundary(rawTitle, seoTitleMax),
					source: /** @type {'generated'} */ ('generated'),
					sourceBlockIds: title.sourceBlockIds,
					reason: 'Derived deterministically from extracted title within SEO title limit.'
				}
			: {
					value: null,
					source: /** @type {'unresolved'} */ ('unresolved'),
					sourceBlockIds: [],
					reason: 'Cannot derive SEO title without document title.'
				};

	const seoDescSummary = generateExtractiveSummary(universalDoc, seoDescMax);
	const seoDescription = explicitSeoDesc
		? {
				value: truncateAtWordBoundary(
					explicitSeoDesc.text.replace(/^seo\s+description\s*:\s*/i, ''),
					seoDescMax
				),
				source: /** @type {'extracted'} */ ('extracted'),
				sourceBlockIds: [explicitSeoDesc.blockId],
				reason: 'Extracted from explicit SEO Description line.'
			}
		: seoDescSummary.text
			? {
					value: seoDescSummary.text,
					source: /** @type {'generated'} */ ('generated'),
					sourceBlockIds: seoDescSummary.sourceBlockIds,
					reason: 'Generated via extractive summarization within SEO description limit.'
				}
			: {
					value: null,
					source: /** @type {'unresolved'} */ ('unresolved'),
					sourceBlockIds: [],
					reason: 'Insufficient content for SEO description.'
				};

	// 5. Reading Time
	const rt = computeReadingTime(universalDoc);
	const readingTime = {
		value: rt.label,
		minutes: rt.minutes,
		source: /** @type {'generated'} */ ('generated'),
		sourceBlockIds: [],
		reason: 'Calculated deterministically at 200 words/minute.'
	};

	// 6. Keywords
	const kw = extractRelevantKeywords(universalDoc);
	const keywords = {
		value: kw.join(', '),
		terms: kw,
		source: /** @type {'generated'} */ ('generated'),
		sourceBlockIds: title.sourceBlockIds,
		reason: 'Extracted top TF keywords from title and headings.'
	};

	// 7. Author (extracted -> configured default -> unresolved; never invented)
	const authorBlocks = universalDoc.metadata.author || [];
	const author =
		authorBlocks.length > 0
			? {
					value: authorBlocks[0].text.replace(/^(?:author|written\s+by|by)\s*[: ]\s*/i, '').trim(),
					source: /** @type {'extracted'} */ ('extracted'),
					sourceBlockIds: [authorBlocks[0].id],
					reason: 'Extracted from document author line.'
				}
			: defaults.authorName
				? {
						value: defaults.authorName,
						source: /** @type {'default'} */ ('default'),
						sourceBlockIds: [],
						reason: 'Resolved from approved website-specific default.'
					}
				: {
						value: null,
						source: /** @type {'unresolved'} */ ('unresolved'),
						sourceBlockIds: [],
						reason: 'No author present in document and no default configured.'
					};

	// 8. Date (extracted -> configured default -> unresolved; never invented)
	const dateBlocks = universalDoc.metadata.date || [];
	const date =
		dateBlocks.length > 0
			? {
					value: dateBlocks[0].text.replace(/^(?:date|published(?:\s+on)?|publish\s+date)\s*:\s*/i, '').trim(),
					source: /** @type {'extracted'} */ ('extracted'),
					sourceBlockIds: [dateBlocks[0].id],
					reason: 'Extracted from document date line.'
				}
			: defaults.date
				? {
						value: defaults.date,
						source: /** @type {'default'} */ ('default'),
						sourceBlockIds: [],
						reason: 'Resolved from approved default.'
					}
				: {
						value: null,
						source: /** @type {'unresolved'} */ ('unresolved'),
						sourceBlockIds: [],
						reason: 'No explicit publish date in document.'
					};

	// 9. Category (configured default only unless explicitly in document)
	const category = defaults.categoryName
		? {
				value: defaults.categoryName,
				source: /** @type {'default'} */ ('default'),
				sourceBlockIds: [],
				reason: 'Resolved from approved website-specific default category.'
			}
		: {
				value: null,
				source: /** @type {'unresolved'} */ ('unresolved'),
				sourceBlockIds: [],
				reason: 'No category resolved from document or defaults.'
			};

	return {
		title,
		slug,
		description,
		excerpt: description,
		seoTitle,
		seoDescription,
		readingTime,
		keywords,
		author,
		date,
		category
	};
}
