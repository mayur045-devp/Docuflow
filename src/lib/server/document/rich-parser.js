/**
 * rich-parser.js
 *
 * Phase 1: Advanced DOCX Extraction Engine for Smart Blog Publishing.
 *
 * This module enhances the existing DOCX extraction pipeline so that it does
 * not depend on predefined field labels or correct Word heading styles.
 *
 * It builds on top of the existing parseDocx() function (Mammoth-based) and
 * enriches each block with:
 *   - Word paragraph style name and ID
 *   - Font size (from raw DOCX XML)
 *   - Explicit bold/italic/underline flags
 *   - Text alignment
 *   - Outline level
 *   - List numbering reference
 *   - Effective heading level (from style, font size, or bold heuristic)
 *   - Combined heading+paragraph detection and splitting
 *   - Unique block IDs compatible with the existing system
 *   - Parent-child relationships via sectionPath
 *
 * The existing parseDocx() output is preserved and returned unchanged.
 * The enriched model is returned as a separate `RichDocumentModel` that
 * is used by the Smart Blog Publishing pipeline.
 *
 * IMPORTANT: This module does NOT modify the existing parser.js.
 * It wraps and extends the output.
 *
 * @module rich-parser
 */

import * as cheerio from 'cheerio';
import { parseDocx } from './parser.js';
import { extractDocxXmlMetadata, findMatchingXmlParagraph } from './xml-metadata.js';
import { applyHeuristics } from './heuristics.js';
import { sanitizeHtmlFragment, splitRichHtmlAtPrefix } from './html-split.js';

/**
 * Extracts hyperlinks from an HTML fragment.
 * @param {string} [html]
 * @returns {{ text: string, href: string }[]}
 */
function extractHyperlinksFromHtml(html) {
	if (!html || !html.includes('<a ')) return [];
	const $ = cheerio.load(html, null, false);
	/** @type {{ text: string, href: string }[]} */
	const links = [];
	$('a[href]').each((_, el) => {
		const href = $(el).attr('href') || '';
		const text = $(el).text().trim();
		if (href) {
			links.push({ text, href });
		}
	});
	return links;
}

// ---------------------------------------------------------------------------
// Type definitions
// ---------------------------------------------------------------------------

/**
 * @typedef {object} RichBlock
 * Extends the existing Block type with additional metadata.
 *
 * All existing Block fields are preserved unchanged.
 * New fields are added as optional extras.
 *
 * @property {string}  id               - Unique block ID (matches existing Block.id)
 * @property {string}  type             - Block type: 'heading'|'paragraph'|'list'|'table'|'image'|'quote'
 * @property {string}  text             - Original plain text
 * @property {string}  html             - Original HTML
 * @property {number}  [level]          - Heading level (1-6)
 * @property {boolean} [inferredHeading] - True if heading was inferred by heuristics
 * @property {string[]} sectionPath     - Ancestor heading titles
 * @property {any[]}   [items]          - List items (for type=list)
 * @property {boolean} [ordered]        - Is ordered list (for type=list)
 * @property {string[][]} [rows]        - Table rows (for type=table)
 * @property {string[][]} [rowHtmls]    - Table row HTML (for type=table)
 * @property {boolean} [headerRow]      - Table has header row (for type=table)
 * @property {string}  [imageId]        - Image ID (for type=image)
 * @property {string}  [alt]            - Image alt text (for type=image)
 *
 * NEW metadata fields:
 * @property {string | null}  wordStyleId       - Word style ID from DOCX XML
 * @property {string | null}  wordStyleName     - Resolved Word style display name
 * @property {number | null}  xmlHeadingLevel   - Heading level from Word style (1-6 or null)
 * @property {number | null}  fontSize          - Font size in half-points, or null
 * @property {number | null}  fontSizePt        - Font size in points (fontSize / 2), or null
 * @property {boolean}        isBold            - Entire paragraph is bold
 * @property {boolean}        isItalic          - Entire paragraph is italic
 * @property {boolean}        hasUnderline      - Any run has underline
 * @property {'left'|'center'|'right'|'justify'|null} alignment - Text alignment
 * @property {number | null}  outlineLevel      - Word outline level (0-based), or null
 * @property {boolean}        isListItem        - Whether Word marks this as a list item
 * @property {number}         documentPosition  - 0-based position in XML paragraph sequence
 * @property {'style'|'font-size'|'bold'|'allcaps'|'inferred'|null} headingEvidence - What signals promoted this to a heading
 * @property {boolean}        isCombinedBlock   - True if this block was split from a combined heading+para
 * @property {string | null}  combinedHeadingText   - For split combined blocks: heading portion
 * @property {string | null}  combinedContentText   - For split combined blocks: content portion
 */

/**
 * @typedef {object} SplitBlock
 * A block that was split from a combined heading+paragraph paragraph.
 * @property {string} parentBlockId - The original block ID before splitting
 * @property {RichBlock} heading    - The heading sub-block
 * @property {RichBlock} content    - The content sub-block
 */

/**
 * @typedef {object} RichDocumentModel
 * @property {RichBlock[]}    blocks           - Enriched, ordered block list
 * @property {any[]}          sections         - Section tree (same as DocumentModel.sections)
 * @property {any[]}          images           - Document images (same as DocumentModel.images)
 * @property {string}         plainText        - Full plain text
 * @property {string}         markdown         - Markdown with [bID] tags
 * @property {string[]}       warnings         - Extraction warnings
 * @property {any[]}          hints            - Structural hints (from heuristics)
 * @property {SplitBlock[]}   splitBlocks      - Combined blocks that were split
 * @property {number | null}  dominantBodyFontSize    - Most common body font size (half-pts)
 * @property {number | null}  dominantHeadingFontSize - Largest heading font size (half-pts)
 * @property {boolean}        hasWordStyles    - Whether Word styles were available
 * @property {string[]}       xmlWarnings      - Warnings from XML metadata extraction
 */

// ---------------------------------------------------------------------------
// Heading evidence analysis
// ---------------------------------------------------------------------------

/**
 * Determines whether a block should be treated as a heading and what
 * evidence supports this, using multiple independent signals.
 *
 * Priority order:
 * 1. Word style directly indicates heading (most reliable)
 * 2. Outline level indicates heading
 * 3. Font size significantly larger than body text
 * 4. All-caps short text
 * 5. Entirely bold short text (least reliable, existing heuristic)
 *
 * @param {import('./model.js').Block} block
 * @param {import('./xml-metadata.js').ParagraphMetadata | null} xmlMeta
 * @param {number | null} dominantBodyFontSize
 * @returns {{ isHeading: boolean, level: number, evidence: 'style'|'font-size'|'bold'|'allcaps'|'inferred'|null }}
 */
function analyzeHeadingEvidence(block, xmlMeta, dominantBodyFontSize) {
	// Signal 1: Block is already a heading (from Mammoth/heuristics)
	if (block.type === 'heading') {
		// Determine best evidence for already-promoted headings
		let evidence = 'style';
		if (block.inferredHeading) {
			// Check if the text is ALL CAPS (more specific than generic 'inferred')
			const letters = block.text.replace(/[^a-zA-Z]/g, '');
			if (letters.length >= 3 && letters === letters.toUpperCase()) {
				evidence = 'allcaps';
			} else if (xmlMeta?.isBold) {
				evidence = 'bold';
			} else {
				evidence = 'inferred';
			}
		} else if (xmlMeta?.headingLevel) {
			evidence = 'style';
		}
		return { isHeading: true, level: block.level || 2, evidence };
	}

	if (block.type !== 'paragraph') {
		return { isHeading: false, level: 0, evidence: null };
	}

	const text = block.text.trim();
	if (!text) return { isHeading: false, level: 0, evidence: null };

	// Signal 2: XML heading level from Word style
	if (xmlMeta?.headingLevel) {
		return { isHeading: true, level: xmlMeta.headingLevel, evidence: 'style' };
	}

	// Signal 3: Outline level (0 = top-level heading, 1 = second level, etc.)
	if (xmlMeta?.outlineLevel !== null && xmlMeta?.outlineLevel !== undefined) {
		if (xmlMeta.outlineLevel <= 5) {
			return { isHeading: true, level: xmlMeta.outlineLevel + 1, evidence: 'style' };
		}
	}

	// Signal 4: Font size significantly larger than body text
	if (xmlMeta?.fontSize && dominantBodyFontSize) {
		const ratio = xmlMeta.fontSize / dominantBodyFontSize;
		if (ratio >= 1.25) {
			// Significantly larger than body text
			// Map ratio to heading level
			let level = 3;
			if (ratio >= 2.0) level = 1;
			else if (ratio >= 1.5) level = 2;
			return { isHeading: true, level, evidence: 'font-size' };
		}
	}

	// Signal 5: Short text, limit heading detection
	if (text.length > 100) return { isHeading: false, level: 0, evidence: null };

	// Signal 6: ALL CAPS
	const letters = text.replace(/[^a-zA-Z]/g, '');
	if (letters.length >= 3 && letters === letters.toUpperCase() && !text.endsWith('.')) {
		return { isHeading: true, level: 2, evidence: 'allcaps' };
	}

	// Signal 7: Entirely bold (from XML metadata, not just HTML)
	// Allow bold detection even for text ending with ? if it's short (CTA/question headings)
	if (xmlMeta?.isBold && !text.endsWith('.') && !text.endsWith('!')) {
		return { isHeading: true, level: 2, evidence: 'bold' };
	}

	return { isHeading: false, level: 0, evidence: null };
}

// ---------------------------------------------------------------------------
// Block ID generator for split blocks
// ---------------------------------------------------------------------------

let splitBlockCounter = 0;

/**
 * Generates a stable sub-block ID.
 * @param {string} parentId
 * @param {'h'|'c'} suffix
 * @returns {string}
 */
function splitBlockId(parentId, suffix) {
	splitBlockCounter += 1;
	return `${parentId}-${suffix}${splitBlockCounter}`;
}

// ---------------------------------------------------------------------------
// Main exported function
// ---------------------------------------------------------------------------

/**
 * Parses a DOCX buffer using the existing parser pipeline and enriches each
 * block with deep DOCX XML metadata for the Smart Blog Publishing module.
 *
 * The existing DocumentModel structure is fully preserved.
 * Additional metadata is merged into each block.
 *
 * @param {Buffer} docxBuffer
 * @param {object} [options]
 * @param {string[]} [options.customStyleMap] - Additional Mammoth style mappings
 * @returns {Promise<RichDocumentModel>}
 */
export async function parseDocxRich(docxBuffer, options = {}) {
	splitBlockCounter = 0;

	// Step 1: Run existing Mammoth-based parser (preserving all existing behaviour)
	// Preserve underline tags (u => u) for rich-text fidelity
	const mergedStyleMap = ['u => u', ...(options.customStyleMap || [])];
	const baseModel = await parseDocx(docxBuffer, {
		...options,
		customStyleMap: mergedStyleMap
	});

	// Step 2: Extract XML metadata in parallel
	const xmlMeta = await extractDocxXmlMetadata(docxBuffer);

	const {
		paragraphs: xmlParagraphs,
		dominantBodyFontSize,
		dominantHeadingFontSize,
		warnings: xmlWarnings,
		hasStylesXml: hasWordStyles
	} = xmlMeta;

	// Step 3: Enrich each block with XML metadata
	/** @type {RichBlock[]} */
	const enrichedBlocks = [];

	/** @type {SplitBlock[]} */
	const splitBlocks = [];

	for (const block of baseModel.blocks) {
		const isParagraphLike = block.type === 'paragraph' || block.type === 'heading';
		// Find matching XML paragraph by text correlation
		const xmlParaMeta = findMatchingXmlParagraph(xmlParagraphs, block.text);

		// Determine heading evidence
		const { isHeading, level, evidence } = analyzeHeadingEvidence(
			block,
			xmlParaMeta,
			dominantBodyFontSize
		);

		const hyperlinks = extractHyperlinksFromHtml(block.html);

		/** @type {RichBlock} */
		const richBlock = {
			// Preserve all existing block fields
			...block,
			// New XML metadata fields (only attach paragraph-level formatting to paragraph/heading blocks)
			wordStyleId: isParagraphLike ? (xmlParaMeta?.styleId ?? null) : null,
			wordStyleName: isParagraphLike ? (xmlParaMeta?.styleName ?? null) : null,
			xmlHeadingLevel: isParagraphLike ? (xmlParaMeta?.headingLevel ?? null) : null,
			fontSize: isParagraphLike ? (xmlParaMeta?.fontSize ?? null) : null,
			fontSizePt: isParagraphLike && xmlParaMeta?.fontSize ? xmlParaMeta.fontSize / 2 : null,
			isBold: isParagraphLike ? (xmlParaMeta?.isBold ?? false) : false,
			isItalic: isParagraphLike ? (xmlParaMeta?.isItalic ?? false) : false,
			hasUnderline: isParagraphLike ? (xmlParaMeta?.hasUnderline ?? false) : false,
			alignment: isParagraphLike ? (xmlParaMeta?.alignment ?? null) : null,
			outlineLevel: isParagraphLike ? (xmlParaMeta?.outlineLevel ?? null) : null,
			isListItem:
				block.type === 'list' ||
				(isParagraphLike && xmlParaMeta?.listInfo !== null && xmlParaMeta?.listInfo !== undefined),
			documentPosition: xmlParaMeta?.position ?? -1,
			headingEvidence: evidence,
			hyperlinks,
			isCombinedBlock: false,
			parentBlockId: null,
			needsSemanticSegmentation: false,
			combinedHeadingText: null,
			combinedContentText: null
		};

		// If the block was a paragraph but XML/font evidence shows it should be a heading,
		// promote it (but only if it was not already a heading)
		if (isHeading && richBlock.type === 'paragraph') {
			richBlock.type = /** @type {'heading'} */ ('heading');
			richBlock.level = level;
			richBlock.inferredHeading = evidence !== 'style';
		}

		// Step 4: Check for combined heading+paragraph splits
		// Applies to paragraphs AND headings that have mixed bold+normal runs in the XML.
		// Uses DOM-level rich HTML splitting (splitRichHtmlAtPrefix) so hyperlinks, bold,
		// italic, underline, and inline elements are preserved verbatim.
		if (xmlParaMeta?.combinedSplit && isParagraphLike) {
			const split = xmlParaMeta.combinedSplit;

			// Validate the split makes sense
			const headingText = split.headingText.trim();
			const contentText = split.contentText.trim();

			if (headingText && contentText && headingText.length >= 3 && contentText.length >= 5) {
				const richSplit = splitRichHtmlAtPrefix(block.html || '', headingText);

				if (richSplit) {
					const headingLevel = block.type === 'heading' ? block.level || 2 : 2;
					const headingEv = xmlParaMeta.headingLevel ? 'style' : 'bold';
					const safeHeadingHtml = sanitizeHtmlFragment(richSplit.headingHtml);
					const safeContentHtml = sanitizeHtmlFragment(richSplit.contentHtml);

					// Create a heading sub-block
					const headingSubBlock = /** @type {RichBlock} */ ({
						...richBlock,
						id: splitBlockId(richBlock.id, 'h'),
						type: 'heading',
						level: headingLevel,
						text: headingText,
						html: safeHeadingHtml,
						inferredHeading: headingEv !== 'style',
						headingEvidence: headingEv,
						isBold: true,
						hyperlinks: extractHyperlinksFromHtml(safeHeadingHtml),
						isCombinedBlock: true,
						parentBlockId: richBlock.id,
						needsSemanticSegmentation: false,
						combinedHeadingText: headingText,
						combinedContentText: contentText
					});

					// Create a content sub-block
					const contentSubBlock = /** @type {RichBlock} */ ({
						...richBlock,
						id: splitBlockId(richBlock.id, 'c'),
						type: 'paragraph',
						level: undefined,
						text: contentText,
						html: safeContentHtml,
						inferredHeading: false,
						headingEvidence: null,
						isBold: false,
						hyperlinks: extractHyperlinksFromHtml(safeContentHtml),
						isCombinedBlock: true,
						parentBlockId: richBlock.id,
						needsSemanticSegmentation: false,
						combinedHeadingText: headingText,
						combinedContentText: contentText
					});

					splitBlocks.push({
						parentBlockId: richBlock.id,
						heading: headingSubBlock,
						content: contentSubBlock
					});

					// Add both sub-blocks instead of the original
					enrichedBlocks.push(headingSubBlock, contentSubBlock);
					continue;
				} else {
					// Safe rich-text split could not be performed; preserve original block
					// and flag it for semantic segmentation in Phase 2.
					richBlock.needsSemanticSegmentation = true;
					baseModel.warnings.push(
						`Block ${richBlock.id} appears to be a combined heading+content paragraph but could not be split safely without risking rich-text loss; flagged for Phase 2 semantic segmentation.`
					);
				}
			}
		}

		enrichedBlocks.push(richBlock);
	}

	// Step 5: Re-build section paths for the enriched blocks
	// (re-run section path assignment since we may have promoted new headings or split blocks)
	const currentPath = /** @type {string[]} */ ([]);
	for (const block of enrichedBlocks) {
		if (block.type === 'heading') {
			const level = block.level || 2;
			while (currentPath.length >= level) currentPath.pop();
			currentPath.push(block.text);
			block.sectionPath = [...currentPath];
		} else {
			block.sectionPath = [...currentPath];
		}
	}

	// Step 6: Re-generate markdown with enriched blocks
	// Use the existing blocksToMarkdown approach (block IDs are preserved)
	const { blocksToMarkdown } = await import('./to-markdown.js');
	const enrichedMarkdown = blocksToMarkdown(enrichedBlocks);
	const enrichedPlainText = enrichedBlocks.map((b) => b.text).join('\n\n');

	return {
		blocks: enrichedBlocks,
		sections: baseModel.sections,
		images: baseModel.images,
		plainText: enrichedPlainText,
		markdown: enrichedMarkdown,
		warnings: baseModel.warnings,
		hints: baseModel.hints,
		splitBlocks,
		dominantBodyFontSize,
		dominantHeadingFontSize,
		hasWordStyles,
		xmlWarnings
	};
}

/**
 * Returns a human-readable summary of a RichDocumentModel for debugging.
 * @param {RichDocumentModel} model
 * @returns {string}
 */
export function describeRichModel(model) {
	const lines = [
		`Blocks: ${model.blocks.length}`,
		`Images: ${model.images.length}`,
		`Split blocks: ${model.splitBlocks.length}`,
		`Has Word styles: ${model.hasWordStyles}`,
		`Dominant body font: ${model.dominantBodyFontSize ? model.dominantBodyFontSize / 2 + 'pt' : 'unknown'}`,
		`Dominant heading font: ${model.dominantHeadingFontSize ? model.dominantHeadingFontSize / 2 + 'pt' : 'unknown'}`,
		''
	];

	for (const block of model.blocks) {
		const style = block.wordStyleName ? `[${block.wordStyleName}]` : '';
		const size = block.fontSizePt ? `${block.fontSizePt}pt` : '';
		const bold = block.isBold ? 'B' : '';
		const italic = block.isItalic ? 'I' : '';
		const evidence = block.headingEvidence ? `(${block.headingEvidence})` : '';
		const combined = block.isCombinedBlock ? '⚡split' : '';
		const level = block.type === 'heading' ? ` H${block.level}` : '';

		lines.push(
			`[${block.id}] ${block.type}${level} ${style} ${size} ${bold}${italic} ${evidence} ${combined}`.replace(
				/\s+/g,
				' '
			) +
				'\n  ' +
				block.text.slice(0, 80)
		);
	}

	if (model.warnings.length > 0) {
		lines.push('\nWarnings:');
		for (const w of model.warnings) lines.push('  ' + w);
	}
	if (model.xmlWarnings.length > 0) {
		lines.push('\nXML Warnings:');
		for (const w of model.xmlWarnings) lines.push('  ' + w);
	}

	return lines.join('\n');
}
