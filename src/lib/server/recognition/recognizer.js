/**
 * recognizer.js
 *
 * Phase 2 (Generalized, Model-Free): Deterministic Content-Type-Aware Recognition Engine.
 *
 * Uses traditional algorithms, structural analysis, weighted scoring, pattern
 * recognition, and lightweight NLP — zero AI models, zero API keys, zero network calls.
 *
 * Works across all supported content types (Blogs, Articles, Case Studies,
 * News & Events, and dynamically discovered Strapi types) on both formatted and
 * completely unformatted DOCX documents.
 *
 * @module recognition/recognizer
 */

import { splitRichHtmlAtPrefix, sanitizeHtmlFragment } from '../document/html-split.js';
import { resolveRecognitionProfile } from './profiles.js';

/**
 * Counts words in a string.
 * @param {string} text
 * @returns {number}
 */
function wordCount(text) {
	return (text || '').trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Checks if a text matches any regex in a list.
 * @param {string} text
 * @param {RegExp[]} patterns
 * @returns {boolean}
 */
function matchesAny(text, patterns = []) {
	return patterns.some((re) => re.test(text));
}

/**
 * Checks if a block matches any explicit metadata pattern from the profile.
 * @param {string} text
 * @param {ReturnType<typeof resolveRecognitionProfile>} profile
 * @returns {string | null}
 */
function detectExplicitMetadataRole(text, profile) {
	const t = text.trim();
	if (!t || t.length > 260) return null;

	if (matchesAny(t, profile.metadataPatterns?.author)) return 'author_info';
	if (matchesAny(t, profile.metadataPatterns?.date)) return 'date_info';
	if (matchesAny(t, profile.metadataPatterns?.description)) return 'description';
	if (matchesAny(t, profile.metadataPatterns?.references)) return 'references';
	if (matchesAny(t, profile.metadataPatterns?.seo)) return 'seo_metadata';

	// Profile-specific metadata patterns (e.g. event_date, venue, location)
	for (const [role, patterns] of Object.entries(profile.rolePatterns || {})) {
		if (
			['event_date', 'venue', 'location'].includes(role) &&
			matchesAny(t, patterns)
		) {
			return role;
		}
	}

	return null;
}

/**
 * Computes a weighted heading-likelihood score for a paragraph/heading block.
 *
 * @param {import('../document/rich-parser.js').RichBlock} block
 * @param {import('../document/rich-parser.js').RichBlock | null} nextBlock
 * @param {number | null} dominantBodyFontSizePt
 * @param {ReturnType<typeof resolveRecognitionProfile>} profile
 * @returns {number}
 */
function scoreHeadingCandidate(block, nextBlock, dominantBodyFontSizePt, profile) {
	if (block.type !== 'heading' && block.type !== 'paragraph') return -100;
	const text = (block.text || '').trim();
	if (!text) return -100;

	const wc = wordCount(text);
	let score = 0;

	// 1. Structural / formatting signals (treated as weighted hints, not absolute truth)
	if (block.type === 'heading') score += 45;
	if (block.headingEvidence === 'style' || block.headingEvidence === 'font-size') score += 15;
	if (block.isBold && !block.isCombinedBlock) score += 25;
	if (block.fontSizePt && dominantBodyFontSizePt && block.fontSizePt > dominantBodyFontSizePt) {
		score += 25;
	}

	// 2. Length & shape signals (works even with zero formatting!)
	if (text.length >= 3 && text.length <= 95 && wc <= 15) {
		score += 20;
	} else if (text.length > 130 || wc > 20) {
		score -= 45;
	}

	// 3. Punctuation signals
	if (text.endsWith('.')) {
		score -= 45;
	} else if (text.endsWith('!')) {
		score -= 15;
	} else if (text.endsWith(':')) {
		// Lead-in sentence before a list or table is NOT a section heading
		if (nextBlock && (nextBlock.type === 'list' || nextBlock.type === 'table')) {
			score -= 40;
		} else {
			score -= 10;
		}
	} else if (!text.endsWith('?')) {
		score += 15;
	}

	// 4. Surrounding context: followed by body content
	if (nextBlock) {
		if (
			(nextBlock.type === 'paragraph' && (nextBlock.text || '').length >= 30) ||
			nextBlock.type === 'list' ||
			nextBlock.type === 'table'
		) {
			score += 15;
			if (wc <= 10 && !/[.!?:]$/.test(text)) {
				score += 10;
			}
		}
	}

	// 5. Known structural / profile heading patterns
	if (
		matchesAny(text, profile.faqHeadingPatterns) ||
		matchesAny(text, profile.conclusionHeadingPatterns) ||
		matchesAny(text, profile.ctaActionPatterns)
	) {
		score += 35;
	}
	for (const patterns of Object.values(profile.rolePatterns || {})) {
		if (matchesAny(text, patterns)) {
			score += 35;
			break;
		}
	}

	return score;
}

/**
 * Computes a weighted title-likelihood score for early document blocks.
 *
 * @param {import('../document/rich-parser.js').RichBlock} block
 * @param {number} index
 * @param {import('../document/rich-parser.js').RichBlock | null} nextBlock
 * @param {number | null} dominantBodyFontSizePt
 * @param {ReturnType<typeof resolveRecognitionProfile>} profile
 * @returns {number}
 */
function scoreTitleCandidate(block, index, nextBlock, dominantBodyFontSizePt, profile) {
	if (index > 2) return -100;
	if (block.type !== 'heading' && block.type !== 'paragraph') return -100;

	const text = (block.text || '').trim();
	if (!text) return -100;
	if (detectExplicitMetadataRole(text, profile)) return -60;

	const wc = wordCount(text);
	let score = 0;

	if (index === 0) score += 40;
	else if (index === 1) score += 15;

	if (block.type === 'heading') score += 25;
	if (block.wordStyleName && /^(title|heading\s*1)$/i.test(block.wordStyleName)) score += 30;
	else if (block.wordStyleName && /^heading\s*2$/i.test(block.wordStyleName)) score += 20;

	if (block.fontSizePt && dominantBodyFontSizePt && block.fontSizePt > dominantBodyFontSizePt) {
		score += 25;
	}
	if (block.isBold) score += 15;

	if (text.length >= 3 && text.length <= 120 && wc <= 16) {
		score += 20;
	} else if (wc > 18) {
		score -= 50;
	}

	if (text.endsWith('.') || text.endsWith(':')) {
		score -= 45;
	}

	if (nextBlock && (nextBlock.type === 'paragraph' || nextBlock.type === 'list')) {
		score += 10;
	}

	return score;
}

const SENTENCE_STARTERS = new Set([
	'the', 'a', 'an', 'this', 'that', 'these', 'those', 'in', 'on', 'when', 'while',
	'if', 'for', 'with', 'by', 'put', 'use', 'keep', 'make', 'build', 'start',
	'implement', 'configure', 'every', 'each', 'most', 'many', 'some', 'all', 'here',
	'there', 'it', 'they', 'we', 'you', 'our', 'your', 'modern', 'today', 'because',
	'although', 'however', 'once', 'after', 'before', 'unlike', 'without', 'through',
	'during', 'deploy', 'ensure', 'verify', 'track', 'connect', 'combine', 'centralize'
]);

const TRAILING_FUNCTION_WORDS = new Set([
	'of', 'the', 'a', 'an', 'in', 'on', 'at', 'to', 'for', 'with', 'and', 'or',
	'by', 'from', 'as', 'is', 'are', 'was', 'were', 'into', 'onto', 'via', 'per',
	'about', 'between', 'among', 'under', 'over', 'their', 'our', 'your', 'its'
]);

/**
 * Detects a generic, unformatted combined heading + paragraph boundary using
 * capitalization transitions, linguistic sentence-starter signals, prefix shape,
 * and surrounding structural context (tables/lists/paragraphs).
 *
 * Returns:
 * - { action: 'split', headingText, contentText, score, signals } when confidence >= 60
 * - { action: 'ambiguous', headingText, contentText, score, signals } when 35 <= score < 60
 * - null when it is ordinary prose (score < 35)
 *
 * @param {import('../document/rich-parser.js').RichBlock} block
 * @param {import('../document/rich-parser.js').RichBlock | null} nextBlock
 * @returns {{ action: 'split' | 'ambiguous', headingText: string, contentText: string, score: number, signals: string[] } | null}
 */
function detectUnformattedCombinedHeadingBoundary(block, nextBlock) {
	if (block.type !== 'paragraph' || block.isCombinedBlock) return null;
	const text = (block.text || '').trim();
	if (!text || text.length < 30 || !/^[A-Z]/.test(text)) return null;

	// Scan for transitions: (<lowercase word or digit>) + whitespace + (<Capitalized word>)
	const transRe = /(?:[a-z]{2,}|\d)\s+([A-Z][a-z]{1,})/g;
	let best = null;
	let m;

	while ((m = transRe.exec(text)) !== null) {
		const capWord = m[1];
		const splitAt = m.index + m[0].length - capWord.length;
		const prefix = text.slice(0, splitAt).trim();
		const rest = text.slice(splitAt).trim();

		// Prefix constraints: 3-10 words, 12-75 chars, no internal terminal punctuation
		if (prefix.length < 12 || prefix.length > 75) continue;
		if (/[.?!:;]/.test(prefix)) continue;
		const prefixWords = prefix.split(/\s+/).filter(Boolean);
		if (prefixWords.length < 3 || prefixWords.length > 10) continue;

		const lastPrefixWord = prefixWords[prefixWords.length - 1].toLowerCase();
		if (TRAILING_FUNCTION_WORDS.has(lastPrefixWord)) continue;

		// Remainder must be a complete sentence (>= 5 words, ends with sentence punctuation)
		const restWords = rest.split(/\s+/).filter(Boolean);
		if (restWords.length < 5 || !/[.?!]$/.test(rest)) continue;

		let score = 20;
		const signals = ['unpunctuated-prefix-before-capitalized-sentence'];

		// Digit-to-Capitalized-word transition without punctuation
		if (/\d$/.test(prefix)) {
			score += 25;
			signals.push('digit-to-capitalized-transition');
		}

		// Linguistic sentence starter
		if (SENTENCE_STARTERS.has(capWord.toLowerCase())) {
			score += 25;
			signals.push(`sentence-starter:${capWord}`);
		}

		// Multi-word Proper Noun guard (two consecutive Capitalized words)
		const secondRestWord = restWords[1] || '';
		if (/^[A-Z][a-z]+/.test(secondRestWord)) {
			score -= 45;
			signals.push('proper-noun-sequence-penalty');
		}

		// Surrounding structural context
		if (nextBlock?.type === 'table' || nextBlock?.type === 'list') {
			score += 25;
			signals.push(`followed-by-${nextBlock.type}`);
		} else if (nextBlock?.type === 'paragraph' && (nextBlock.text || '').length >= 40) {
			score += 15;
			signals.push('followed-by-paragraph');
		}

		if (!best || score > best.score) {
			best = { prefix, rest, score, signals };
		}
	}

	if (!best) return null;
	if (best.score >= 60) {
		return {
			action: 'split',
			headingText: best.prefix,
			contentText: best.rest,
			score: best.score,
			signals: best.signals
		};
	}
	if (best.score >= 35) {
		return {
			action: 'ambiguous',
			headingText: best.prefix,
			contentText: best.rest,
			score: best.score,
			signals: best.signals
		};
	}
	return null;
}

/**
 * Pre-splits unformatted paragraphs that combine an explicit question + full-sentence answer
 * (inside FAQ or CTA zones) or a high-confidence unformatted heading+paragraph boundary,
 * using rich-text DOM splitting. Medium-confidence boundaries are preserved and flagged as ambiguous.
 *
 * @param {import('../document/rich-parser.js').RichBlock[]} blocks
 * @param {ReturnType<typeof resolveRecognitionProfile>} profile
 * @returns {{ blocks: import('../document/rich-parser.js').RichBlock[], splitRecords: any[], ambiguousBoundaryIds: Map<string, any>, warnings: string[] }}
 */
function splitUnformattedCombinedQuestions(blocks, profile) {
	/** @type {import('../document/rich-parser.js').RichBlock[]} */
	const result = [];
	/** @type {any[]} */
	const splitRecords = [];
	/** @type {Map<string, any>} */
	const ambiguousBoundaryIds = new Map();
	/** @type {string[]} */
	const warnings = [];
	let splitCounter = 0;
	let seenFaqHeading = false;

	for (let i = 0; i < blocks.length; i++) {
		const block = blocks[i];
		const text = (block.text || '').trim();
		const nextBlock = blocks[i + 1] || null;

		if (matchesAny(text, profile.faqHeadingPatterns)) {
			seenFaqHeading = true;
			result.push(block);
			continue;
		}

		const isCtaLike = matchesAny(text, profile.ctaActionPatterns);

		// 1. Unformatted Question + Answer inside FAQ zone or CTA action phrase
		if (
			block.type === 'paragraph' &&
			!block.isCombinedBlock &&
			(seenFaqHeading || isCtaLike)
		) {
			const qMatch = text.match(/^([^?\n]{8,150}\?)\s+([A-Z0-9"“].{15,})$/);
			if (qMatch) {
				const qPart = qMatch[1].trim();
				const aPart = qMatch[2].trim();
				const richSplit = splitRichHtmlAtPrefix(block.html || text, qPart);

				if (richSplit) {
					splitCounter += 1;
					const hId = `${block.id}-qh${splitCounter}`;
					const cId = `${block.id}-qc${splitCounter}`;
					const safeH = sanitizeHtmlFragment(richSplit.headingHtml);
					const safeC = sanitizeHtmlFragment(richSplit.contentHtml);

					const qBlock = /** @type {import('../document/rich-parser.js').RichBlock} */ ({
						...block,
						id: hId,
						type: 'heading',
						level: 3,
						text: qPart,
						html: safeH,
						isCombinedBlock: true,
						parentBlockId: block.id,
						combinedHeadingText: qPart,
						combinedContentText: aPart
					});
					const aBlock = /** @type {import('../document/rich-parser.js').RichBlock} */ ({
						...block,
						id: cId,
						type: 'paragraph',
						level: undefined,
						text: aPart,
						html: safeC,
						isCombinedBlock: true,
						parentBlockId: block.id,
						combinedHeadingText: qPart,
						combinedContentText: aPart
					});

					splitRecords.push({
						parentBlockId: block.id,
						headingBlockId: hId,
						contentBlockId: cId
					});
					result.push(qBlock, aBlock);
					continue;
				} else {
					warnings.push(
						`Block ${block.id} matched a combined question+answer pattern but could not be split safely.`
					);
				}
			}
		}

		// 2. Generic unformatted heading + paragraph boundary detection (outside FAQ/CTA)
		if (i > 0 && !seenFaqHeading && !isCtaLike) {
			const boundary = detectUnformattedCombinedHeadingBoundary(block, nextBlock);
			if (boundary?.action === 'split') {
				const richSplit = splitRichHtmlAtPrefix(block.html || text, boundary.headingText);
				if (richSplit) {
					splitCounter += 1;
					const hId = `${block.id}-uh${splitCounter}`;
					const cId = `${block.id}-uc${splitCounter}`;
					const safeH = sanitizeHtmlFragment(richSplit.headingHtml);
					const safeC = sanitizeHtmlFragment(richSplit.contentHtml);

					const hBlock = /** @type {import('../document/rich-parser.js').RichBlock} */ ({
						...block,
						id: hId,
						type: 'heading',
						level: 2,
						inferredHeading: true,
						headingEvidence: 'boundary-heuristic',
						text: boundary.headingText,
						html: safeH,
						isCombinedBlock: true,
						parentBlockId: block.id,
						combinedHeadingText: boundary.headingText,
						combinedContentText: boundary.contentText
					});
					const cBlock = /** @type {import('../document/rich-parser.js').RichBlock} */ ({
						...block,
						id: cId,
						type: 'paragraph',
						level: undefined,
						text: boundary.contentText,
						html: safeC,
						isCombinedBlock: true,
						parentBlockId: block.id,
						combinedHeadingText: boundary.headingText,
						combinedContentText: boundary.contentText
					});

					splitRecords.push({
						parentBlockId: block.id,
						headingBlockId: hId,
						contentBlockId: cId,
						signals: boundary.signals,
						score: boundary.score
					});
					result.push(hBlock, cBlock);
					continue;
				}
			} else if (boundary?.action === 'ambiguous') {
				ambiguousBoundaryIds.set(block.id, boundary);
				result.push({
					...block,
					needsSemanticSegmentation: true
				});
				continue;
			}
		}

		result.push(block);
	}

	return { blocks: result, splitRecords, ambiguousBoundaryIds, warnings };
}

/**
 * Matches a heading against profile-specific semantic roles (e.g. business_challenges, solution, event_highlights).
 *
 * @param {string} text
 * @param {ReturnType<typeof resolveRecognitionProfile>} profile
 * @returns {string | null}
 */
function matchProfileSectionRole(text, profile) {
	for (const [role, patterns] of Object.entries(profile.rolePatterns || {})) {
		if (['event_date', 'venue', 'location'].includes(role)) continue;
		if (matchesAny(text, patterns)) {
			return role;
		}
	}
	return null;
}

/**
 * Runs the model-free deterministic recognition engine on a RichDocumentModel.
 *
 * @param {import('../document/rich-parser.js').RichDocumentModel} richModel
 * @param {object} [options]
 * @param {string} [options.contentTypeUid]
 * @param {string} [options.website]
 * @param {any} [options.discoveredSchema]
 * @param {ReturnType<typeof resolveRecognitionProfile>} [options.profile]
 * @returns {{
 *   mode: 'deterministic-model-free',
 *   durationMs: number,
 *   profile: ReturnType<typeof resolveRecognitionProfile>,
 *   documentSignals: {
 *     hasExplicitTitle: boolean,
 *     hasFaq: boolean,
 *     hasCta: boolean,
 *     ambiguities: { blockIds: string[], question: string, candidates: string[] }[]
 *   },
 *   classifiedBlocks: {
 *     block: import('../document/rich-parser.js').RichBlock,
 *     role: string,
 *     headingLevel: number | null,
 *     isTocCandidate: boolean,
 *     faqGroupId: string | null,
 *     confidence: number,
 *     reason: string
 *   }[],
 *   splitRecords: any[],
 *   warnings: string[]
 * }}
 */
export function recognizeDocumentDeterministically(richModel, options = {}) {
	const startTime = Date.now();
	const profile =
		options.profile ||
		resolveRecognitionProfile(
			options.contentTypeUid,
			options.website,
			options.discoveredSchema
		);

	const rawBlocks = richModel?.blocks || [];
	const dominantBodyFontSizePt = richModel?.dominantBodyFontSize
		? richModel.dominantBodyFontSize / 2
		: null;

	const {
		blocks,
		splitRecords,
		ambiguousBoundaryIds,
		warnings: splitWarnings
	} = splitUnformattedCombinedQuestions(rawBlocks, profile);

	const warnings = [...(richModel?.warnings || []), ...splitWarnings];
	/** @type {{ blockIds: string[], question: string, candidates: string[], conflictingSignals?: string[], reason?: string }[]} */
	const ambiguities = [];

	for (const [bid, info] of ambiguousBoundaryIds.entries()) {
		ambiguities.push({
			blockIds: [bid],
			question: 'Possible unformatted combined heading and paragraph boundary; manual review required.',
			candidates: [info.headingText, info.contentText],
			conflictingSignals: info.signals,
			reason: `Boundary score ${info.score} fell in ambiguous range (35-59); preserved original block without auto-splitting.`
		});
	}

	// Step 1: Identify title candidate
	let titleIdx = -1;
	let bestTitleScore = -Infinity;
	let secondTitleIdx = -1;
	let secondTitleScore = -Infinity;

	for (let i = 0; i < Math.min(3, blocks.length); i++) {
		const s = scoreTitleCandidate(
			blocks[i],
			i,
			blocks[i + 1] || null,
			dominantBodyFontSizePt,
			profile
		);
		if (s > bestTitleScore) {
			secondTitleScore = bestTitleScore;
			secondTitleIdx = titleIdx;
			bestTitleScore = s;
			titleIdx = i;
		} else if (s > secondTitleScore) {
			secondTitleScore = s;
			secondTitleIdx = i;
		}
	}

	const hasExplicitTitle = bestTitleScore >= 30 && titleIdx >= 0;
	if (!hasExplicitTitle) {
		titleIdx = -1;
		ambiguities.push({
			blockIds: blocks[0] ? [blocks[0].id] : [],
			question: 'No explicit document title was detected with sufficient confidence.',
			candidates: blocks.slice(0, 2).map((b) => b.text.slice(0, 80))
		});
	} else if (
		secondTitleIdx >= 0 &&
		secondTitleScore >= 55 &&
		bestTitleScore - secondTitleScore <= 10
	) {
		ambiguities.push({
			blockIds: [blocks[titleIdx].id, blocks[secondTitleIdx].id],
			question: 'Multiple competing title candidates detected.',
			candidates: [blocks[titleIdx].text, blocks[secondTitleIdx].text]
		});
	}

	// Step 2: Score heading candidates among remaining blocks & determine dominant body heading font size
	const headingScores = blocks.map((b, idx) => {
		if (idx === titleIdx) return -100;
		return scoreHeadingCandidate(b, blocks[idx + 1] || null, dominantBodyFontSizePt, profile);
	});

	const bodyHeadingSizes = blocks
		.filter((b, idx) => headingScores[idx] >= 45 && b.fontSizePt)
		.map((b) => /** @type {number} */ (b.fontSizePt));
	const maxBodyHeadingFontSizePt =
		bodyHeadingSizes.length > 0 ? Math.max(...bodyHeadingSizes) : null;

	// Step 3: Classify each block in document order
	/** @type {any[]} */
	const classifiedBlocks = [];
	let seenFirstSection = false;
	let inFaqZone = false;
	let inConclusionZone = false;
	let inCtaZone = false;
	let faqCounter = 0;
	let currentFaqGroupId = /** @type {string | null} */ (null);
	let hasFaq = false;
	let hasCta = false;
	let lastMainSectionXmlLevel = /** @type {number | null} */ (null);

	for (let i = 0; i < blocks.length; i++) {
		const block = blocks[i];
		const text = (block.text || '').trim();
		const nextBlock = blocks[i + 1] || null;

		// Title
		if (i === titleIdx) {
			classifiedBlocks.push({
				block,
				role: 'title',
				headingLevel: 1,
				isTocCandidate: false,
				faqGroupId: null,
				confidence: Math.min(0.99, Math.max(0.6, bestTitleScore / 100)),
				reason: `Selected as primary document title (score=${bestTitleScore}).`
			});
			continue;
		}

		// Uncertain combined heading+paragraph boundary -> explicitly ambiguous
		if (ambiguousBoundaryIds.has(block.id)) {
			const info = ambiguousBoundaryIds.get(block.id);
			classifiedBlocks.push({
				block,
				role: 'ambiguous',
				headingLevel: null,
				isTocCandidate: false,
				faqGroupId: null,
				confidence: info.score / 100,
				reason: `Ambiguous combined heading+paragraph boundary (score=${info.score}, signals=${info.signals.join(', ')}).`
			});
			continue;
		}

		// Subtitle right after title (short italic or Subtitle style)
		if (
			titleIdx >= 0 &&
			i === titleIdx + 1 &&
			block.type === 'paragraph' &&
			text.length <= 140 &&
			(block.isItalic || /subtitle/i.test(block.wordStyleName || ''))
		) {
			classifiedBlocks.push({
				block,
				role: 'subtitle',
				headingLevel: null,
				isTocCandidate: false,
				faqGroupId: null,
				confidence: 0.85,
				reason: 'Short subtitle immediately following title.'
			});
			continue;
		}

		// Explicit metadata patterns (author, date, description, references, event_date, venue, location)
		const metaRole = detectExplicitMetadataRole(text, profile);
		if (metaRole) {
			classifiedBlocks.push({
				block,
				role: metaRole,
				headingLevel: null,
				isTocCandidate: false,
				faqGroupId: null,
				confidence: 0.9,
				reason: `Matched explicit metadata pattern for "${metaRole}".`
			});
			continue;
		}

		// Image caption immediately following an image
		const prevBlock = i > 0 ? blocks[i - 1] : null;
		if (
			prevBlock?.type === 'image' &&
			block.type === 'paragraph' &&
			text.length <= 130 &&
			(block.isItalic || /^(?:fig(?:ure)?|image|caption)\b/i.test(text))
		) {
			classifiedBlocks.push({
				block,
				role: 'image_caption',
				headingLevel: null,
				isTocCandidate: false,
				faqGroupId: null,
				confidence: 0.85,
				reason: 'Caption text immediately following an embedded image.'
			});
			continue;
		}

		// CTA detection (checked BEFORE FAQ so CTA questions near the end aren't misclassified as FAQ)
		const isNearEnd = i >= Math.max(0, blocks.length - 4);
		if (
			profile.ctaEnabled &&
			isNearEnd &&
			matchesAny(text, profile.ctaActionPatterns) &&
			(block.type === 'heading' || block.type === 'paragraph') &&
			text.length <= 140
		) {
			inCtaZone = true;
			inFaqZone = false;
			inConclusionZone = false;
			hasCta = true;
			classifiedBlocks.push({
				block,
				role: 'cta_heading',
				headingLevel: null,
				isTocCandidate: false,
				faqGroupId: null,
				confidence: 0.92,
				reason: 'Action-oriented CTA heading near end of document.'
			});
			continue;
		}

		if (inCtaZone && (block.type === 'paragraph' || block.type === 'list')) {
			classifiedBlocks.push({
				block,
				role: 'cta_description',
				headingLevel: null,
				isTocCandidate: false,
				faqGroupId: null,
				confidence: 0.9,
				reason: 'CTA description following CTA heading.'
			});
			continue;
		}

		// FAQ Heading
		if (profile.faqEnabled && matchesAny(text, profile.faqHeadingPatterns) && text.length <= 90) {
			inFaqZone = true;
			inConclusionZone = false;
			inCtaZone = false;
			hasFaq = true;
			currentFaqGroupId = null;
			classifiedBlocks.push({
				block,
				role: 'faq_heading',
				headingLevel: 2,
				isTocCandidate: Boolean(profile.tocRules?.includeFaqHeading),
				faqGroupId: null,
				confidence: 0.96,
				reason: 'Matched FAQ section heading pattern.'
			});
			continue;
		}

		// FAQ Question & Answer inside FAQ zone (or explicit Q:/A: pattern anywhere)
		const isExplicitQ = /^q(?:uestion)?[:.-]\s+/i.test(text);
		const isExplicitA = /^a(?:nswer)?[:.-]\s+/i.test(text);

		if (profile.faqEnabled && (inFaqZone || isExplicitQ)) {
			if (
				(text.endsWith('?') && text.length <= 180) ||
				isExplicitQ ||
				(block.type === 'heading' && nextBlock?.type === 'paragraph')
			) {
				faqCounter += 1;
				currentFaqGroupId = `faq-${faqCounter}`;
				hasFaq = true;
				classifiedBlocks.push({
					block,
					role: 'faq_question',
					headingLevel: null,
					isTocCandidate: false,
					faqGroupId: currentFaqGroupId,
					confidence: 0.93,
					reason: 'FAQ question paired with subsequent answer.'
				});
				continue;
			}

			if (currentFaqGroupId && (block.type === 'paragraph' || block.type === 'list' || isExplicitA)) {
				classifiedBlocks.push({
					block,
					role: 'faq_answer',
					headingLevel: null,
					isTocCandidate: false,
					faqGroupId: currentFaqGroupId,
					confidence: 0.92,
					reason: `Answer for ${currentFaqGroupId}.`
				});
				continue;
			}
		}

		// Conclusion Heading
		if (
			matchesAny(text, profile.conclusionHeadingPatterns) &&
			headingScores[i] >= 35 &&
			text.length <= 90
		) {
			inConclusionZone = true;
			inFaqZone = false;
			inCtaZone = false;
			classifiedBlocks.push({
				block,
				role: 'conclusion_heading',
				headingLevel: 2,
				isTocCandidate: Boolean(profile.tocRules?.includeConclusionHeading),
				faqGroupId: null,
				confidence: 0.9,
				reason: 'Matched conclusion heading pattern.'
			});
			continue;
		}

		// Heading candidate (main section heading, profile-specific section, or subheading)
		if (headingScores[i] >= 45) {
			inFaqZone = false;
			inConclusionZone = false;
			inCtaZone = false;
			seenFirstSection = true;

			const profileRole = matchProfileSectionRole(text, profile);
			const isStrictlySmallerThanMain =
				maxBodyHeadingFontSizePt &&
				block.fontSizePt &&
				block.fontSizePt < maxBodyHeadingFontSizePt;
			const isDeeperXmlLevel =
				lastMainSectionXmlLevel !== null &&
				block.xmlHeadingLevel !== null &&
				block.xmlHeadingLevel > lastMainSectionXmlLevel;

			const isSubheading =
				!profileRole && (isStrictlySmallerThanMain || isDeeperXmlLevel);

			if (isSubheading) {
				classifiedBlocks.push({
					block,
					role: 'subheading',
					headingLevel: 3,
					isTocCandidate: false,
					faqGroupId: null,
					confidence: Math.min(0.95, headingScores[i] / 100),
					reason: `Subheading under current section (score=${headingScores[i]}).`
				});
			} else {
				if (block.xmlHeadingLevel) {
					lastMainSectionXmlLevel = block.xmlHeadingLevel;
				}
				const role = profileRole || 'section_heading';
				classifiedBlocks.push({
					block,
					role,
					headingLevel: 2,
					isTocCandidate: Boolean(profile.tocEnabled),
					faqGroupId: null,
					confidence: Math.min(0.96, headingScores[i] / 100),
					reason: profileRole
						? `Matched content-type profile role "${profileRole}" (score=${headingScores[i]}).`
						: `Main section heading candidate (score=${headingScores[i]}).`
				});
			}
			continue;
		}

		// Body content blocks (introduction vs conclusion_content vs section_content)
		if (inConclusionZone) {
			classifiedBlocks.push({
				block,
				role: 'conclusion_content',
				headingLevel: null,
				isTocCandidate: false,
				faqGroupId: null,
				confidence: 0.88,
				reason: 'Content following conclusion heading.'
			});
		} else if (!seenFirstSection) {
			classifiedBlocks.push({
				block,
				role: 'introduction',
				headingLevel: null,
				isTocCandidate: false,
				faqGroupId: null,
				confidence: 0.9,
				reason: 'Opening content before first main section heading.'
			});
		} else {
			classifiedBlocks.push({
				block,
				role: 'section_content',
				headingLevel: null,
				isTocCandidate: false,
				faqGroupId: null,
				confidence: 0.9,
				reason: 'Section body content.'
			});
		}
	}

	return {
		mode: 'deterministic-model-free',
		durationMs: Date.now() - startTime,
		profile,
		documentSignals: {
			hasExplicitTitle,
			hasFaq,
			hasCta,
			ambiguities
		},
		classifiedBlocks,
		splitRecords,
		warnings
	};
}
