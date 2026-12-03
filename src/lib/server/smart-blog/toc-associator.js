/**
 * toc-associator.js
 *
 * Phase 3: Intelligent TOC and Content Association Engine.
 *
 * Transforms the validated Phase 2 SemanticDocumentResult into a clean,
 * CMS-agnostic StructuredBlogDocument with:
 *   - Title, subtitle, description, introduction
 *   - Main sections with nested subsections and associated paragraphs, lists, tables, images
 *   - Deduplicated, URL-safe TOC elements mapped 1:1 to valid sections (no orphan links)
 *   - Paired FAQ questions & answers (never in main TOC)
 *   - Conclusion & CTA sections (CTA never misclassified as FAQ)
 *   - 100% source block coverage verification (no missing or duplicated blocks)
 *
 * @module smart-blog/toc-associator
 */

import { generateSlug } from '../../shared/slug.js';

/**
 * Generates a unique kebab-case anchor ID from a heading title.
 * @param {string} title
 * @param {Set<string>} usedAnchors
 * @returns {string}
 */
function generateUniqueAnchorId(title, usedAnchors) {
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
 * Builds a CMS-agnostic StructuredBlogDocument from a Phase 2 SemanticDocumentResult.
 *
 * @param {Awaited<ReturnType<import('./semantic-classifier.js').classifyDocumentSemantics>>} semanticResult
 * @returns {{
 *   title: { blockId: string, text: string, html: string } | null,
 *   subtitle: { blockId: string, text: string, html: string } | null,
 *   description: { blockId: string, text: string, html: string } | null,
 *   introduction: { blockIds: string[], blocks: any[] },
 *   sections: {
 *     id: string,
 *     anchorId: string,
 *     heading: { blockId: string, text: string, html: string, level: number, isTocCandidate: boolean },
 *     contentBlocks: any[],
 *     subsections: {
 *       id: string,
 *       anchorId: string,
 *       heading: { blockId: string, text: string, html: string, level: number },
 *       contentBlocks: any[],
 *       blockIds: string[]
 *     }[],
 *     blockIds: string[]
 *   }[],
 *   toc: {
 *     anchorId: string,
 *     title: string,
 *     level: number,
 *     sectionId: string,
 *     headingBlockId: string
 *   }[],
 *   faq: {
 *     headingBlock: any | null,
 *     items: {
 *       id: string,
 *       question: string,
 *       questionBlock: any,
 *       answerBlocks: any[],
 *       answerText: string,
 *       answerHtml: string,
 *       blockIds: string[]
 *     }[],
 *     blockIds: string[]
 *   },
 *   conclusion: {
 *     headingBlock: any | null,
 *     contentBlocks: any[],
 *     blockIds: string[]
 *   } | null,
 *   cta: {
 *     headingBlock: any | null,
 *     descriptionBlocks: any[],
 *     headingText: string,
 *     descriptionText: string,
 *     blockIds: string[]
 *   } | null,
 *   metadata: {
 *     authorBlocks: any[],
 *     referenceBlocks: any[],
 *     seoBlocks: any[]
 *   },
 *   ambiguousBlocks: any[],
 *   excludedBlocks: { block: any, reason: string }[],
 *   ambiguities: any[],
 *   coverage: {
 *     totalSourceBlocks: number,
 *     accountedBlocks: number,
 *     missingBlockIds: string[],
 *     duplicateBlockIds: string[],
 *     isComplete: boolean
 *   }
 * }}
 */
export function buildStructuredBlog(semanticResult) {
	const classified = semanticResult?.classifiedBlocks || [];

	/** @type {{ blockId: string, text: string, html: string } | null} */
	let title = null;
	/** @type {{ blockId: string, text: string, html: string } | null} */
	let subtitle = null;
	/** @type {{ blockId: string, text: string, html: string } | null} */
	let description = null;

	const introduction = {
		/** @type {string[]} */
		blockIds: [],
		/** @type {any[]} */
		blocks: []
	};

	/** @type {any[]} */
	const sections = [];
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

	const metadata = {
		/** @type {any[]} */
		authorBlocks: [],
		/** @type {any[]} */
		referenceBlocks: [],
		/** @type {any[]} */
		seoBlocks: []
	};

	/** @type {any[]} */
	const ambiguousBlocks = [];
	/** @type {{ block: any, reason: string }[]} */
	const excludedBlocks = [];
	const ambiguities = [...(semanticResult?.documentSignals?.ambiguities || [])];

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
	function trackAssigned(blockId) {
		assignedBlockIds.push(blockId);
	}

	for (const entry of classified) {
		const { block, role, headingLevel, isTocCandidate, faqGroupId, reason } = entry;

		switch (role) {
			case 'title': {
				if (!title) {
					title = { blockId: block.id, text: block.text, html: block.html };
					trackAssigned(block.id);
				} else {
					// Duplicate title candidate -> flag as ambiguous rather than silently discarding
					ambiguousBlocks.push(block);
					ambiguities.push({
						blockIds: [title.blockId, block.id],
						question: 'Multiple title candidates detected.',
						candidates: [title.text, block.text]
					});
					trackAssigned(block.id);
				}
				break;
			}

			case 'subtitle': {
				if (!subtitle) {
					subtitle = { blockId: block.id, text: block.text, html: block.html };
				} else {
					introduction.blocks.push(block);
					introduction.blockIds.push(block.id);
				}
				trackAssigned(block.id);
				break;
			}

			case 'description': {
				if (!description) {
					description = { blockId: block.id, text: block.text, html: block.html };
				} else {
					introduction.blocks.push(block);
					introduction.blockIds.push(block.id);
				}
				trackAssigned(block.id);
				break;
			}

			case 'introduction': {
				introduction.blocks.push(block);
				introduction.blockIds.push(block.id);
				trackAssigned(block.id);
				break;
			}

			case 'section_heading': {
				inConclusion = false;
				inFaq = false;
				currentSubsection = null;
				sectionCounter += 1;

				const sectionId = `sec-${sectionCounter}`;
				const anchorId = generateUniqueAnchorId(block.text, usedAnchors);
				const level = headingLevel || block.level || 2;
				const includeInToc = isTocCandidate !== false;

				currentSection = {
					id: sectionId,
					anchorId,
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

				if (includeInToc) {
					toc.push({
						anchorId,
						title: block.text,
						level,
						sectionId,
						headingBlockId: block.id
					});
				}
				trackAssigned(block.id);
				break;
			}

			case 'subheading': {
				inConclusion = false;
				inFaq = false;
				if (!currentSection) {
					// Subheading before any main section: create an implicit section container
					sectionCounter += 1;
					const sectionId = `sec-${sectionCounter}`;
					const anchorId = generateUniqueAnchorId(block.text, usedAnchors);
					const level = headingLevel || block.level || 3;
					currentSection = {
						id: sectionId,
						anchorId,
						heading: {
							blockId: block.id,
							text: block.text,
							html: block.html,
							level,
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
					const subAnchor = generateUniqueAnchorId(block.text, usedAnchors);
					const level = headingLevel || block.level || 3;
					currentSubsection = {
						id: subId,
						anchorId: subAnchor,
						heading: {
							blockId: block.id,
							text: block.text,
							html: block.html,
							level
						},
						contentBlocks: [],
						blockIds: [block.id]
					};
					currentSection.subsections.push(currentSubsection);
					currentSection.blockIds.push(block.id);
				}
				trackAssigned(block.id);
				break;
			}

			case 'section_content':
			case 'image_caption': {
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
				trackAssigned(block.id);
				break;
			}

			case 'faq_heading': {
				inFaq = true;
				inConclusion = false;
				if (!faqHeadingBlock) {
					faqHeadingBlock = block;
				} else {
					ambiguousBlocks.push(block);
				}
				trackAssigned(block.id);
				break;
			}

			case 'faq_question': {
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
				if (faqGroupId) {
					faqByGroupId.set(faqGroupId, item);
				}
				trackAssigned(block.id);
				break;
			}

			case 'faq_answer': {
				inFaq = true;
				inConclusion = false;
				const targetItem =
					(faqGroupId && faqByGroupId.get(faqGroupId)) || lastFaqItem;
				if (targetItem) {
					targetItem.answerBlocks.push(block);
					targetItem.blockIds.push(block.id);
				} else {
					ambiguousBlocks.push(block);
				}
				trackAssigned(block.id);
				break;
			}

			case 'conclusion_heading': {
				inConclusion = true;
				inFaq = false;
				if (!conclusionHeadingBlock) {
					conclusionHeadingBlock = block;
				} else {
					conclusionContentBlocks.push(block);
				}
				trackAssigned(block.id);
				break;
			}

			case 'conclusion_content': {
				inConclusion = true;
				inFaq = false;
				conclusionContentBlocks.push(block);
				trackAssigned(block.id);
				break;
			}

			case 'cta_heading': {
				inFaq = false;
				inConclusion = false;
				if (!ctaHeadingBlock) {
					ctaHeadingBlock = block;
				} else {
					ctaDescriptionBlocks.push(block);
				}
				trackAssigned(block.id);
				break;
			}

			case 'cta_description': {
				inFaq = false;
				inConclusion = false;
				ctaDescriptionBlocks.push(block);
				trackAssigned(block.id);
				break;
			}

			case 'author_info': {
				metadata.authorBlocks.push(block);
				trackAssigned(block.id);
				break;
			}

			case 'references': {
				metadata.referenceBlocks.push(block);
				trackAssigned(block.id);
				break;
			}

			case 'seo_metadata': {
				metadata.seoBlocks.push(block);
				trackAssigned(block.id);
				break;
			}

			case 'excluded': {
				excludedBlocks.push({ block, reason: reason || 'Excluded by semantic classifier' });
				trackAssigned(block.id);
				break;
			}

			case 'ambiguous':
			default: {
				ambiguousBlocks.push(block);
				trackAssigned(block.id);
				break;
			}
		}
	}

	// Finalize FAQ answerText / answerHtml
	for (const item of faqItems) {
		item.answerText = item.answerBlocks.map((b) => b.text).join('\n\n').trim();
		item.answerHtml = item.answerBlocks.map((b) => b.html || `<p>${b.text}</p>`).join('\n').trim();
	}

	const faqBlockIds = [
		...(faqHeadingBlock ? [faqHeadingBlock.id] : []),
		...faqItems.flatMap((it) => it.blockIds)
	];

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
		ctaHeadingBlock || ctaDescriptionBlocks.length > 0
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

	// Verify 100% source block coverage with zero duplicates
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
	const validToc = toc.filter((t) => sectionIds.has(t.sectionId));

	return {
		title,
		subtitle,
		description,
		introduction,
		sections,
		toc: validToc,
		faq: {
			headingBlock: faqHeadingBlock,
			items: faqItems,
			blockIds: faqBlockIds
		},
		conclusion,
		cta,
		metadata,
		ambiguousBlocks,
		excludedBlocks,
		ambiguities,
		coverage: {
			totalSourceBlocks: sourceIds.length,
			accountedBlocks: seen.size,
			missingBlockIds,
			duplicateBlockIds,
			isComplete: missingBlockIds.length === 0 && duplicateBlockIds.length === 0
		}
	};
}
