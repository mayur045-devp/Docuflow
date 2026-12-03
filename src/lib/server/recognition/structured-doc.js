/**
 * structured-doc.js
 *
 * Phase 3 (Generalized): Universal Structured Content Representation.
 *
 * Converts the output of recognizeDocumentDeterministically() into a CMS-agnostic
 * UniversalStructuredDocument supporting all authorized content types (Blogs,
 * Articles, Case Studies, News & Events, and dynamically discovered types).
 *
 * Enforces:
 *   - 100% source block coverage (no missing or duplicated blocks)
 *   - Unique anchor IDs and 1:1 TOC-to-section mapping (only when profile.tocEnabled)
 *   - Content-type-specific specializedSections grouping
 *   - Explicit ambiguity & media clarification reporting
 *
 * @module recognition/structured-doc
 */

import { generateSlug } from '../../shared/slug.js';

const SPECIALIZED_SECTION_ROLES = new Set([
	'client_overview',
	'business_challenges',
	'objectives',
	'solution',
	'implementation',
	'results',
	'benefits',
	'performance_metrics',
	'testimonials',
	'event_name',
	'announcement',
	'registration_details',
	'speakers',
	'event_highlights'
]);

/**
 * Generates a unique kebab-case anchor ID.
 * @param {string} title
 * @param {Set<string>} usedAnchors
 * @returns {string}
 */
function uniqueAnchor(title, usedAnchors) {
	const base = generateSlug(title) || 'section';
	let candidate = base;
	let suffix = 2;
	while (usedAnchors.has(candidate)) {
		candidate = `${base}-${suffix}`;
		suffix += 1;
	}
	usedAnchors.add(candidate);
	return candidate;
}

/**
 * Builds a UniversalStructuredDocument from a Phase 2 recognition result.
 *
 * @param {ReturnType<import('./recognizer.js').recognizeDocumentDeterministically>} recognitionResult
 * @param {object} [options]
 * @param {boolean} [options.hasCoverImage]
 * @param {string} [options.coverImageField]
 * @param {any[]} [options.embeddedImages]
 */
export function buildUniversalStructuredDocument(recognitionResult, options = {}) {
	const startTime = Date.now();
	const profile = recognitionResult.profile;
	const classified = recognitionResult.classifiedBlocks || [];

	const metadata = {
		/** @type {{ blockId: string, text: string, html: string } | null} */
		title: null,
		/** @type {{ blockId: string, text: string, html: string } | null} */
		subtitle: null,
		/** @type {{ blockId: string, text: string, html: string } | null} */
		description: null,
		/** @type {any[]} */
		author: [],
		/** @type {any[]} */
		date: [],
		/** @type {any[]} */
		eventDate: [],
		/** @type {any[]} */
		venue: [],
		/** @type {any[]} */
		location: [],
		/** @type {any[]} */
		references: [],
		/** @type {any[]} */
		seo: []
	};

	const introduction = {
		/** @type {string[]} */
		blockIds: [],
		/** @type {any[]} */
		blocks: []
	};

	/** @type {any[]} */
	const sections = [];
	/** @type {Record<string, any[]>} */
	const specializedSections = {};
	/** @type {any[]} */
	const toc = [];

	/** @type {any | null} */
	let faqHeadingBlock = null;
	/** @type {any[]} */
	const faqItems = [];
	/** @type {Map<string, any>} */
	const faqByGroupId = new Map();
	/** @type {any | null} */
	let lastFaqItem = null;

	/** @type {any | null} */
	let conclusionHeadingBlock = null;
	/** @type {any[]} */
	const conclusionContentBlocks = [];

	/** @type {any | null} */
	let ctaHeadingBlock = null;
	/** @type {any[]} */
	const ctaDescriptionBlocks = [];

	/** @type {any[]} */
	const tables = [];
	/** @type {any[]} */
	const lists = [];
	/** @type {any[]} */
	const ambiguousBlocks = [];
	/** @type {{ block: any, reason: string }[]} */
	const excludedBlocks = [];
	const ambiguities = [...(recognitionResult.documentSignals?.ambiguities || [])];

	const usedAnchors = new Set();
	let sectionCounter = 0;
	let subsectionCounter = 0;
	let faqCounter = 0;

	/** @type {any | null} */
	let currentSection = null;
	/** @type {any | null} */
	let currentSubsection = null;
	let inConclusion = false;
	let inFaq = false;

	/** @type {string[]} */
	const assignedBlockIds = [];
	const track = (id) => assignedBlockIds.push(id);

	for (const entry of classified) {
		const { block, role, headingLevel, isTocCandidate, faqGroupId, reason } = entry;

		// Track tables & lists with their parent section context
		if (block.type === 'table') {
			tables.push({
				blockId: block.id,
				sectionId: currentSection?.id || 'introduction',
				rows: block.rows || [],
				html: block.html || ''
			});
		} else if (block.type === 'list') {
			lists.push({
				blockId: block.id,
				sectionId: currentSection?.id || 'introduction',
				ordered: Boolean(block.ordered),
				items: block.items || []
			});
		}

		if (role === 'title') {
			if (!metadata.title) {
				metadata.title = { blockId: block.id, text: block.text, html: block.html };
			} else {
				ambiguousBlocks.push(block);
			}
			track(block.id);
			continue;
		}

		if (role === 'subtitle') {
			if (!metadata.subtitle) {
				metadata.subtitle = { blockId: block.id, text: block.text, html: block.html };
			} else {
				introduction.blocks.push(block);
				introduction.blockIds.push(block.id);
			}
			track(block.id);
			continue;
		}

		if (role === 'description') {
			if (!metadata.description) {
				metadata.description = { blockId: block.id, text: block.text, html: block.html };
			} else {
				introduction.blocks.push(block);
				introduction.blockIds.push(block.id);
			}
			track(block.id);
			continue;
		}

		if (role === 'author_info') {
			metadata.author.push(block);
			track(block.id);
			continue;
		}
		if (role === 'date_info') {
			metadata.date.push(block);
			track(block.id);
			continue;
		}
		if (role === 'event_date') {
			metadata.eventDate.push(block);
			track(block.id);
			continue;
		}
		if (role === 'venue') {
			metadata.venue.push(block);
			track(block.id);
			continue;
		}
		if (role === 'location') {
			metadata.location.push(block);
			track(block.id);
			continue;
		}
		if (role === 'references') {
			metadata.references.push(block);
			track(block.id);
			continue;
		}
		if (role === 'seo_metadata') {
			metadata.seo.push(block);
			track(block.id);
			continue;
		}

		if (role === 'introduction') {
			introduction.blocks.push(block);
			introduction.blockIds.push(block.id);
			track(block.id);
			continue;
		}

		if (role === 'section_heading' || SPECIALIZED_SECTION_ROLES.has(role)) {
			inConclusion = false;
			inFaq = false;
			currentSubsection = null;
			sectionCounter += 1;

			const sectionId = `sec-${sectionCounter}`;
			const anchorId = uniqueAnchor(block.text, usedAnchors);
			const level = headingLevel || block.level || 2;
			const includeInToc = Boolean(profile.tocEnabled && isTocCandidate !== false);

			currentSection = {
				id: sectionId,
				anchorId,
				semanticRole: role,
				heading: {
					blockId: block.id,
					text: block.text,
					html: block.html,
					level,
					isTocCandidate: includeInToc
				},
				contentBlocks: [],
				subsections: [],
				blockIds: [block.id]
			};
			sections.push(currentSection);

			if (SPECIALIZED_SECTION_ROLES.has(role)) {
				if (!specializedSections[role]) specializedSections[role] = [];
				specializedSections[role].push(currentSection);
			}

			if (includeInToc) {
				toc.push({
					anchorId,
					title: block.text,
					level,
					sectionId,
					headingBlockId: block.id
				});
			}
			track(block.id);
			continue;
		}

		if (role === 'subheading') {
			inConclusion = false;
			inFaq = false;
			if (!currentSection) {
				sectionCounter += 1;
				const sectionId = `sec-${sectionCounter}`;
				const anchorId = uniqueAnchor(block.text, usedAnchors);
				currentSection = {
					id: sectionId,
					anchorId,
					semanticRole: 'section_heading',
					heading: {
						blockId: block.id,
						text: block.text,
						html: block.html,
						level: headingLevel || 3,
						isTocCandidate: false
					},
					contentBlocks: [],
					subsections: [],
					blockIds: [block.id]
				};
				sections.push(currentSection);
				currentSubsection = null;
			} else {
				subsectionCounter += 1;
				const subId = `sub-${subsectionCounter}`;
				const subAnchor = uniqueAnchor(block.text, usedAnchors);
				currentSubsection = {
					id: subId,
					anchorId: subAnchor,
					heading: {
						blockId: block.id,
						text: block.text,
						html: block.html,
						level: headingLevel || 3
					},
					contentBlocks: [],
					blockIds: [block.id]
				};
				currentSection.subsections.push(currentSubsection);
				currentSection.blockIds.push(block.id);
			}
			track(block.id);
			continue;
		}

		if (role === 'section_content' || role === 'image_caption') {
			if (inConclusion) {
				conclusionContentBlocks.push(block);
			} else if (inFaq && lastFaqItem) {
				lastFaqItem.answerBlocks.push(block);
				lastFaqItem.blockIds.push(block.id);
			} else if (currentSubsection && currentSection) {
				currentSubsection.contentBlocks.push(block);
				currentSubsection.blockIds.push(block.id);
				currentSection.blockIds.push(block.id);
			} else if (currentSection) {
				currentSection.contentBlocks.push(block);
				currentSection.blockIds.push(block.id);
			} else {
				introduction.blocks.push(block);
				introduction.blockIds.push(block.id);
			}
			track(block.id);
			continue;
		}

		if (role === 'faq_heading') {
			inFaq = true;
			inConclusion = false;
			if (!faqHeadingBlock) faqHeadingBlock = block;
			else ambiguousBlocks.push(block);
			track(block.id);
			continue;
		}

		if (role === 'faq_question') {
			inFaq = true;
			inConclusion = false;
			faqCounter += 1;
			const item = {
				id: `faq-${faqCounter}`,
				question: block.text,
				questionBlock: block,
				answerBlocks: [],
				answerText: '',
				answerHtml: '',
				blockIds: [block.id]
			};
			faqItems.push(item);
			lastFaqItem = item;
			if (faqGroupId) faqByGroupId.set(faqGroupId, item);
			track(block.id);
			continue;
		}

		if (role === 'faq_answer') {
			inFaq = true;
			inConclusion = false;
			const target = (faqGroupId && faqByGroupId.get(faqGroupId)) || lastFaqItem;
			if (target) {
				target.answerBlocks.push(block);
				target.blockIds.push(block.id);
			} else {
				ambiguousBlocks.push(block);
			}
			track(block.id);
			continue;
		}

		if (role === 'conclusion_heading') {
			inConclusion = true;
			inFaq = false;
			if (!conclusionHeadingBlock) conclusionHeadingBlock = block;
			else conclusionContentBlocks.push(block);
			track(block.id);
			continue;
		}

		if (role === 'conclusion_content') {
			inConclusion = true;
			inFaq = false;
			conclusionContentBlocks.push(block);
			track(block.id);
			continue;
		}

		if (role === 'cta_heading') {
			inFaq = false;
			inConclusion = false;
			if (!ctaHeadingBlock) ctaHeadingBlock = block;
			else ctaDescriptionBlocks.push(block);
			track(block.id);
			continue;
		}

		if (role === 'cta_description') {
			inFaq = false;
			inConclusion = false;
			ctaDescriptionBlocks.push(block);
			track(block.id);
			continue;
		}

		if (role === 'excluded') {
			excludedBlocks.push({ block, reason: reason || 'Excluded by recognition engine' });
			track(block.id);
			continue;
		}

		ambiguousBlocks.push(block);
		track(block.id);
	}

	// Finalize FAQ answers
	for (const item of faqItems) {
		item.answerText = item.answerBlocks.map((b) => b.text).join('\n\n').trim();
		item.answerHtml = item.answerBlocks.map((b) => b.html || `<p>${b.text}</p>`).join('\n').trim();
	}

	const faq =
		profile.faqEnabled && (faqHeadingBlock || faqItems.length > 0)
			? {
					headingBlock: faqHeadingBlock,
					items: faqItems,
					blockIds: [
						...(faqHeadingBlock ? [faqHeadingBlock.id] : []),
						...faqItems.flatMap((it) => it.blockIds)
					]
				}
			: null;

	const conclusion =
		conclusionHeadingBlock || conclusionContentBlocks.length > 0
			? {
					headingBlock: conclusionHeadingBlock,
					contentBlocks: conclusionContentBlocks,
					blockIds: [
						...(conclusionHeadingBlock ? [conclusionHeadingBlock.id] : []),
						...conclusionContentBlocks.map((b) => b.id)
					]
				}
			: null;

	const cta =
		profile.ctaEnabled && (ctaHeadingBlock || ctaDescriptionBlocks.length > 0)
			? {
					headingBlock: ctaHeadingBlock,
					descriptionBlocks: ctaDescriptionBlocks,
					headingText: ctaHeadingBlock?.text || '',
					descriptionText: ctaDescriptionBlocks.map((b) => b.text).join('\n\n').trim(),
					blockIds: [
						...(ctaHeadingBlock ? [ctaHeadingBlock.id] : []),
						...ctaDescriptionBlocks.map((b) => b.id)
					]
				}
			: null;

	// Coverage check
	const sourceIds = classified.map((c) => c.block.id);
	const seen = new Set();
	/** @type {string[]} */
	const duplicateBlockIds = [];
	for (const id of assignedBlockIds) {
		if (seen.has(id)) duplicateBlockIds.push(id);
		seen.add(id);
	}
	const missingBlockIds = sourceIds.filter((id) => !seen.has(id));

	// Verify no orphan TOC links
	const sectionIds = new Set(sections.map((s) => s.id));
	const validToc = profile.tocEnabled ? toc.filter((t) => sectionIds.has(t.sectionId)) : [];

	const embeddedImages = options.embeddedImages || [];
	const mediaClarificationsNeeded =
		embeddedImages.length > 1 && !options.coverImageField
			? [
					{
						reason: 'Multiple embedded images detected; clarify destination media fields if schema has multiple media slots.',
						imageIds: embeddedImages.map((img) => img.id)
					}
				]
			: [];

	const reviewReasons = [];
	if (!metadata.title) {
		reviewReasons.push('Missing required title classification.');
	}
	if (ambiguities.length > 0) {
		reviewReasons.push(`${ambiguities.length} semantic ambiguity item(s) require review.`);
	}
	if (ambiguousBlocks.length > 0) {
		reviewReasons.push(`${ambiguousBlocks.length} block(s) classified as ambiguous.`);
	}
	if (mediaClarificationsNeeded.length > 0) {
		reviewReasons.push('Embedded media destination requires clarification.');
	}
	if (missingBlockIds.length > 0 || duplicateBlockIds.length > 0) {
		reviewReasons.push('Source block coverage is incomplete or has duplicates.');
	}

	return {
		contentType: {
			profileId: profile.id,
			website: profile.website,
			contentTypeUid: profile.contentTypeUid,
			displayName: profile.displayName
		},
		metadata,
		introduction,
		sections,
		specializedSections,
		toc: validToc,
		faq,
		conclusion,
		cta,
		tables,
		lists,
		media: {
			coverImageField: options.coverImageField || null,
			hasCoverImage: Boolean(options.hasCoverImage),
			embeddedImages,
			clarificationsNeeded: mediaClarificationsNeeded
		},
		ambiguousBlocks,
		excludedBlocks,
		ambiguities,
		validationStatus: {
			eligibleForAutoPublish: reviewReasons.length === 0,
			requiresReview: reviewReasons.length > 0,
			reviewReasons
		},
		coverage: {
			totalSourceBlocks: sourceIds.length,
			accountedBlocks: seen.size,
			missingBlockIds,
			duplicateBlockIds,
			isComplete: missingBlockIds.length === 0 && duplicateBlockIds.length === 0
		},
		processing: {
			mode: recognitionResult.mode,
			durationMs: recognitionResult.durationMs + (Date.now() - startTime),
			profileId: profile.id
		}
	};
}

/**
 * Adapter that converts a UniversalStructuredDocument into the blog-compatible
 * StructuredBlogDocument shape expected by Phase 2/3 blog callers.
 *
 * @param {ReturnType<typeof buildUniversalStructuredDocument>} universalDoc
 */
export function toBlogCompatibleView(universalDoc) {
	return {
		title: universalDoc.metadata.title,
		subtitle: universalDoc.metadata.subtitle,
		description: universalDoc.metadata.description,
		introduction: universalDoc.introduction,
		sections: universalDoc.sections,
		toc: universalDoc.toc,
		faq: universalDoc.faq || { headingBlock: null, items: [], blockIds: [] },
		conclusion: universalDoc.conclusion,
		cta: universalDoc.cta,
		metadata: {
			authorBlocks: universalDoc.metadata.author,
			referenceBlocks: universalDoc.metadata.references,
			seoBlocks: universalDoc.metadata.seo
		},
		ambiguousBlocks: universalDoc.ambiguousBlocks,
		excludedBlocks: universalDoc.excludedBlocks,
		ambiguities: universalDoc.ambiguities,
		coverage: universalDoc.coverage
	};
}
