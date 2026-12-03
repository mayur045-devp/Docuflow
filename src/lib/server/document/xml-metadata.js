/**
 * xml-metadata.js
 *
 * Extracts rich paragraph-level metadata from the raw DOCX XML files.
 * This supplements what Mammoth provides with:
 *   - Word paragraph style name (e.g. "Heading 1", "Normal", "Title")
 *   - Font sizes per paragraph (from w:sz or w:szCs)
 *   - Inline formatting flags: bold, italic, underline
 *   - Text alignment (left, center, right, justify)
 *   - Numbering references (outline level)
 *   - Relationship between paragraph position and heading hierarchy
 *
 * This module uses JSZip + a lightweight XML parser (no external XML library needed)
 * to avoid adding new dependencies.
 *
 * @module xml-metadata
 */

import JSZip from 'jszip';

// ---------------------------------------------------------------------------
// Minimal XML helpers
// ---------------------------------------------------------------------------

/**
 * Extracts all XML tag attribute values by name.
 * @param {string} xml  Partial XML string
 * @param {string} attr Attribute name (e.g. 'w:val')
 * @returns {string[]}
 */
function extractAttrValues(xml, attr) {
	const pattern = new RegExp(`${attr}="([^"]*)"`, 'g');
	/** @type {string[]} */
	const results = [];
	let m;
	while ((m = pattern.exec(xml)) !== null) {
		results.push(m[1]);
	}
	return results;
}

/**
 * Extracts the text content of a named XML element.
 * @param {string} xml
 * @param {string} tag  e.g. 'w:val'
 * @returns {string | null}
 */
function getTagValue(xml, tag) {
	const pattern = new RegExp(`<${tag}[^>]*>([^<]*)<\\/${tag}>`, 'i');
	const m = xml.match(pattern);
	return m ? m[1] : null;
}

/**
 * Splits a large XML string into individual paragraph (<w:p>) segments.
 * @param {string} docXml
 * @returns {string[]}
 */
function splitIntoParagraphs(docXml) {
	const paragraphs = [];
	let start = 0;
	while (true) {
		const pStart = docXml.indexOf('<w:p ', start);
		const pStart2 = docXml.indexOf('<w:p>', start);
		let actualStart = -1;
		if (pStart === -1 && pStart2 === -1) break;
		if (pStart === -1) actualStart = pStart2;
		else if (pStart2 === -1) actualStart = pStart;
		else actualStart = Math.min(pStart, pStart2);

		const pEnd = docXml.indexOf('</w:p>', actualStart);
		if (pEnd === -1) break;
		paragraphs.push(docXml.slice(actualStart, pEnd + 6));
		start = pEnd + 6;
	}
	return paragraphs;
}

// ---------------------------------------------------------------------------
// Style resolution
// ---------------------------------------------------------------------------

/**
 * Parses styles.xml into a map of styleId → { name, basedOn, type }.
 * @param {string} stylesXml
 * @returns {Map<string, { name: string, basedOn: string | null, type: string }>}
 */
function parseStylesXml(stylesXml) {
	/** @type {Map<string, { name: string, basedOn: string | null, type: string }>} */
	const styles = new Map();

	// Match each <w:style> block
	const styleBlockRegex = /<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g;
	let m;
	while ((m = styleBlockRegex.exec(stylesXml)) !== null) {
		const attrs = m[1];
		const body = m[2];

		const typeMatch = attrs.match(/w:type="([^"]*)"/);
		const idMatch = attrs.match(/w:styleId="([^"]*)"/);
		const nameMatch = body.match(/<w:name\s+w:val="([^"]*)"/);
		const basedOnMatch = body.match(/<w:basedOn\s+w:val="([^"]*)"/);

		if (idMatch && nameMatch) {
			styles.set(idMatch[1], {
				name: nameMatch[1],
				basedOn: basedOnMatch ? basedOnMatch[1] : null,
				type: typeMatch ? typeMatch[1] : 'paragraph'
			});
		}
	}
	return styles;
}

/**
 * Resolves the full style chain for a given styleId, detecting heading level.
 * @param {string} styleId
 * @param {Map<string, { name: string, basedOn: string | null, type: string }>} styles
 * @returns {{ resolvedName: string, headingLevel: number | null }}
 */
function resolveStyle(styleId, styles) {
	const visited = new Set();
	let current = styleId;
	let headingLevel = null;
	let resolvedName = styleId;

	while (current && !visited.has(current)) {
		visited.add(current);
		const style = styles.get(current);
		if (!style) break;
		if (visited.size === 1) {
			resolvedName = style.name;
		}

		// Check for heading levels (most specific style wins)
		if (headingLevel === null) {
			const hMatch = style.name.match(/^heading\s*(\d)/i);
			if (hMatch) {
				headingLevel = parseInt(hMatch[1], 10);
			} else if (style.name.toLowerCase() === 'title') {
				headingLevel = 1;
			}
		}

		current = style.basedOn || '';
	}

	return { resolvedName, headingLevel };
}

// ---------------------------------------------------------------------------
// Numbering resolution
// ---------------------------------------------------------------------------

/**
 * Parses numbering.xml to understand list/outline levels.
 * Returns map of numId → abstractNumId.
 * @param {string} numberingXml
 * @returns {Map<string, string>}
 */
function parseNumberingXml(numberingXml) {
	/** @type {Map<string, string>} */
	const numMap = new Map();
	const numRegex = /<w:num\s+w:numId="(\d+)">([\s\S]*?)<\/w:num>/g;
	let m;
	while ((m = numRegex.exec(numberingXml)) !== null) {
		const numId = m[1];
		const body = m[2];
		const abstractMatch = body.match(/<w:abstractNumId\s+w:val="(\d+)"/);
		if (abstractMatch) {
			numMap.set(numId, abstractMatch[1]);
		}
	}
	return numMap;
}

// ---------------------------------------------------------------------------
// Per-paragraph metadata extraction
// ---------------------------------------------------------------------------

/**
 * Extracts the full text content from a paragraph XML segment.
 * @param {string} pXml
 * @returns {string}
 */
function extractParagraphText(pXml) {
	// Extract all w:t values
	const textRegex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
	let result = '';
	let m;
	while ((m = textRegex.exec(pXml)) !== null) {
		result += m[1];
	}
	return result;
}

/**
 * Checks if a run property block indicates bold formatting.
 * @param {string} rPrXml
 * @returns {boolean}
 */
function isBoldRun(rPrXml) {
	// <w:b/> or <w:b w:val="true"/> or <w:b w:val="1"/>
	// Also check for explicit false: <w:b w:val="false"/> or <w:b w:val="0"/>
	const boldTag = rPrXml.match(/<w:b(\s[^/]*?)?\/?>/i);
	if (!boldTag) return false;
	const attr = boldTag[1] || '';
	const valMatch = attr.match(/w:val="([^"]*)"/i);
	if (valMatch) {
		return valMatch[1] !== 'false' && valMatch[1] !== '0';
	}
	return true; // bare <w:b/> means bold
}

/**
 * Checks if the entire paragraph text is bold (all runs are bold).
 * @param {string} pXml
 * @returns {boolean}
 */
function isParagraphEntirelyBold(pXml) {
	// Find all runs (w:r)
	const runRegex = /<w:r\b(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;
	let m;
	const runs = [];
	while ((m = runRegex.exec(pXml)) !== null) {
		runs.push(m[0]);
	}

	if (runs.length === 0) return false;

	for (const run of runs) {
		const rPrMatch = run.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/);
		const runText = extractParagraphText(run);
		if (!runText.trim()) continue; // skip blank runs

		if (!rPrMatch) return false; // run with no rPr = not bold
		if (!isBoldRun(rPrMatch[1])) return false;
	}
	return true;
}

/**
 * Checks if the entire paragraph has italic formatting.
 * @param {string} pXml
 * @returns {boolean}
 */
function isParagraphEntirelyItalic(pXml) {
	const runRegex = /<w:r\b(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;
	let m;
	const runs = [];
	while ((m = runRegex.exec(pXml)) !== null) {
		runs.push(m[0]);
	}
	if (runs.length === 0) return false;
	for (const run of runs) {
		const rPrMatch = run.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/);
		const runText = extractParagraphText(run);
		if (!runText.trim()) continue;
		if (!rPrMatch) return false;
		const italic = rPrMatch[1].match(/<w:i(\s[^/]*?)?\/?>/i);
		if (!italic) return false;
		const valMatch = (italic[1] || '').match(/w:val="([^"]*)"/i);
		if (valMatch && (valMatch[1] === 'false' || valMatch[1] === '0')) return false;
	}
	return true;
}

/**
 * Extracts the dominant font size (in half-points) from a paragraph.
 * Returns null if no size info found.
 * @param {string} pXml
 * @returns {number | null}
 */
function extractParagraphFontSize(pXml) {
	// First check pPr (paragraph-level rPr default)
	const pPrMatch = pXml.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/);
	if (pPrMatch) {
		const pPrRprMatch = pPrMatch[1].match(/<w:rPr>([\s\S]*?)<\/w:rPr>/);
		if (pPrRprMatch) {
			const szMatch = pPrRprMatch[1].match(/<w:sz\s+w:val="(\d+)"/);
			if (szMatch) return parseInt(szMatch[1], 10);
		}
	}

	// Then check individual runs
	const sizes = [];
	const runRegex = /<w:r\b(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;
	let m;
	while ((m = runRegex.exec(pXml)) !== null) {
		const runText = extractParagraphText(m[0]);
		if (!runText.trim()) continue;
		const rPrMatch = m[0].match(/<w:rPr>([\s\S]*?)<\/w:rPr>/);
		if (rPrMatch) {
			const szMatch = rPrMatch[1].match(/<w:sz\s+w:val="(\d+)"/);
			if (szMatch) sizes.push(parseInt(szMatch[1], 10));
		}
	}

	if (sizes.length === 0) return null;
	// Return the most common size (mode)
	const freq = /** @type {Map<number, number>} */ (new Map());
	for (const s of sizes) freq.set(s, (freq.get(s) || 0) + 1);
	let maxCount = 0;
	let dominant = sizes[0];
	for (const [size, count] of freq.entries()) {
		if (count > maxCount) {
			maxCount = count;
			dominant = size;
		}
	}
	return dominant;
}

/**
 * Extracts text alignment from a paragraph.
 * @param {string} pXml
 * @returns {'left' | 'center' | 'right' | 'justify' | null}
 */
function extractAlignment(pXml) {
	const pPrMatch = pXml.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/);
	if (!pPrMatch) return null;
	const jcMatch = pPrMatch[1].match(/<w:jc\s+w:val="([^"]*)"/);
	if (!jcMatch) return null;
	const val = jcMatch[1].toLowerCase();
	if (val === 'center') return 'center';
	if (val === 'right') return 'right';
	if (val === 'both' || val === 'distribute') return 'justify';
	if (val === 'left') return 'left';
	return null;
}

/**
 * Extracts outline level from paragraph properties.
 * @param {string} pXml
 * @returns {number | null}
 */
function extractOutlineLevel(pXml) {
	const pPrMatch = pXml.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/);
	if (!pPrMatch) return null;
	const olvlMatch = pPrMatch[1].match(/<w:outlineLvl\s+w:val="(\d+)"/);
	if (olvlMatch) return parseInt(olvlMatch[1], 10);
	return null;
}

/**
 * Checks if any run in the paragraph has underline.
 * @param {string} pXml
 * @returns {boolean}
 */
function hasParagraphUnderline(pXml) {
	const runRegex = /<w:r\b(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;
	let m;
	while ((m = runRegex.exec(pXml)) !== null) {
		const rPrMatch = m[0].match(/<w:rPr>([\s\S]*?)<\/w:rPr>/);
		if (rPrMatch && /<w:u\s/.test(rPrMatch[1])) {
			// Make sure it's not explicitly "none"
			const uMatch = rPrMatch[1].match(/<w:u\s+w:val="([^"]*)"/);
			if (uMatch && uMatch[1] !== 'none' && uMatch[1] !== 'false') return true;
		}
	}
	return false;
}

/**
 * Extracts the style ID from a paragraph's pPr.
 * @param {string} pXml
 * @returns {string | null}
 */
function extractParagraphStyleId(pXml) {
	const pPrMatch = pXml.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/);
	if (!pPrMatch) return null;
	const pStyleMatch = pPrMatch[1].match(/<w:pStyle\s+w:val="([^"]*)"/);
	return pStyleMatch ? pStyleMatch[1] : null;
}

/**
 * Extracts the numId from a paragraph (indicates it's a list item).
 * @param {string} pXml
 * @returns {{ numId: string, ilvl: number } | null}
 */
function extractListInfo(pXml) {
	const pPrMatch = pXml.match(/<w:pPr>([\s\S]*?)<\/w:pPr>/);
	if (!pPrMatch) return null;
	const numPrMatch = pPrMatch[1].match(/<w:numPr>([\s\S]*?)<\/w:numPr>/);
	if (!numPrMatch) return null;
	const numIdMatch = numPrMatch[1].match(/<w:numId\s+w:val="(\d+)"/);
	const ilvlMatch = numPrMatch[1].match(/<w:ilvl\s+w:val="(\d+)"/);
	if (!numIdMatch) return null;
	return {
		numId: numIdMatch[1],
		ilvl: ilvlMatch ? parseInt(ilvlMatch[1], 10) : 0
	};
}

// ---------------------------------------------------------------------------
// Combined heading+paragraph detection
// ---------------------------------------------------------------------------

/**
 * Attempts to split a combined "heading + paragraph" paragraph where the
 * heading portion is bold and the rest is normal text.
 * Returns null if no split is detected.
 *
 * Example: "One record that answers all 4 Put the 4 questions..."
 *   Bold runs: "One record that answers all 4 "
 *   Normal runs: "Put the 4 questions..."
 *
 * @param {string} pXml
 * @returns {{ headingText: string, contentText: string, headingHtml: string, contentHtml: string } | null}
 */
function detectCombinedHeadingParagraph(pXml) {
	const runRegex = /<w:r\b(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;
	let m;

	/** @type {Array<{ text: string, bold: boolean }>} */
	const runs = [];

	while ((m = runRegex.exec(pXml)) !== null) {
		const runXml = m[0];
		const runText = extractParagraphText(runXml);
		if (!runText) continue;

		const rPrMatch = runXml.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/);
		const bold = rPrMatch ? isBoldRun(rPrMatch[1]) : false;
		runs.push({ text: runText, bold });
	}

	if (runs.length < 2) return null;

	// Find the transition point: bold runs followed by non-bold runs
	let transitionIdx = -1;
	let seenBold = false;
	let seenNormal = false;

	for (let i = 0; i < runs.length; i++) {
		if (runs[i].bold) {
			if (seenNormal) break; // Bold after normal — complex, skip
			seenBold = true;
		} else {
			if (seenBold && runs[i].text.trim()) {
				// First non-bold run after bold runs
				transitionIdx = i;
				seenNormal = true;
				break;
			}
		}
	}

	if (!seenBold || transitionIdx === -1) return null;

	const headingPart = runs
		.slice(0, transitionIdx)
		.map((r) => r.text)
		.join('')
		.trim();
	const contentPart = runs
		.slice(transitionIdx)
		.map((r) => r.text)
		.join('')
		.trim();

	if (!headingPart || !contentPart) return null;

	// Both parts must have meaningful length
	if (headingPart.length < 3 || contentPart.length < 5) return null;

	return {
		headingText: headingPart,
		contentText: contentPart,
		headingHtml: `<strong>${headingPart}</strong>`,
		contentHtml: `<p>${contentPart}</p>`
	};
}

// ---------------------------------------------------------------------------
// Main exported function
// ---------------------------------------------------------------------------

/**
 * @typedef {object} ParagraphMetadata
 * @property {string} text          - Plain text of the paragraph
 * @property {string | null} styleId - Word style ID (e.g. "Heading1", "Normal")
 * @property {string | null} styleName - Resolved display name (e.g. "Heading 1")
 * @property {number | null} headingLevel - Heading level from style (1-6), or null
 * @property {number | null} fontSize - Font size in half-points (multiply by 0.5 for pt), or null
 * @property {boolean} isBold      - True if entire paragraph is bold
 * @property {boolean} isItalic    - True if entire paragraph is italic
 * @property {boolean} hasUnderline - True if any run has underline
 * @property {'left'|'center'|'right'|'justify'|null} alignment - Text alignment
 * @property {number | null} outlineLevel - Outline level (0-based), or null
 * @property {{ numId: string, ilvl: number } | null} listInfo - List numbering info
 * @property {{ headingText: string, contentText: string, headingHtml: string, contentHtml: string } | null} combinedSplit - Detected combined heading+para split
 * @property {number} position - 0-based position in document
 */

/**
 * @typedef {object} DocxXmlMetadata
 * @property {ParagraphMetadata[]} paragraphs - Ordered paragraph metadata
 * @property {string[]} warnings - Any warnings encountered
 * @property {boolean} hasStylesXml - Whether styles.xml was found
 * @property {boolean} hasNumberingXml - Whether numbering.xml was found
 * @property {number | null} dominantBodyFontSize - Most common body font size
 * @property {number | null} dominantHeadingFontSize - Largest heading font size
 */

/**
 * Extracts rich paragraph-level metadata from a DOCX buffer.
 *
 * Returns ordered paragraph metadata that can be correlated with Mammoth's
 * block output by matching paragraph text.
 *
 * @param {Buffer} docxBuffer
 * @returns {Promise<DocxXmlMetadata>}
 */
export async function extractDocxXmlMetadata(docxBuffer) {
	/** @type {string[]} */
	const warnings = [];

	let zip;
	try {
		zip = await JSZip.loadAsync(docxBuffer);
	} catch (err) {
		warnings.push(`Failed to open DOCX for XML metadata extraction: ${err instanceof Error ? err.message : String(err)}`);
		return {
			paragraphs: [],
			warnings,
			hasStylesXml: false,
			hasNumberingXml: false,
			dominantBodyFontSize: null,
			dominantHeadingFontSize: null
		};
	}

	// Load styles.xml
	let stylesMap = /** @type {Map<string, { name: string, basedOn: string | null, type: string }>} */ (new Map());
	const hasStylesXml = !!zip.file('word/styles.xml');
	if (hasStylesXml) {
		try {
			const stylesXml = await zip.file('word/styles.xml').async('string');
			stylesMap = parseStylesXml(stylesXml);
		} catch {
			warnings.push('Could not parse word/styles.xml');
		}
	}

	// Load numbering.xml
	let numMap = /** @type {Map<string, string>} */ (new Map());
	const hasNumberingXml = !!zip.file('word/numbering.xml');
	if (hasNumberingXml) {
		try {
			const numberingXml = await zip.file('word/numbering.xml').async('string');
			numMap = parseNumberingXml(numberingXml);
		} catch {
			warnings.push('Could not parse word/numbering.xml');
		}
	}

	// Load document.xml
	const docXmlFile = zip.file('word/document.xml');
	if (!docXmlFile) {
		warnings.push('word/document.xml not found in DOCX');
		return {
			paragraphs: [],
			warnings,
			hasStylesXml,
			hasNumberingXml,
			dominantBodyFontSize: null,
			dominantHeadingFontSize: null
		};
	}

	let docXml;
	try {
		docXml = await docXmlFile.async('string');
	} catch (err) {
		warnings.push(`Failed to read word/document.xml: ${err instanceof Error ? err.message : String(err)}`);
		return {
			paragraphs: [],
			warnings,
			hasStylesXml,
			hasNumberingXml,
			dominantBodyFontSize: null,
			dominantHeadingFontSize: null
		};
	}

	// Split into paragraph segments
	const rawParagraphs = splitIntoParagraphs(docXml);

	/** @type {ParagraphMetadata[]} */
	const paragraphs = [];

	for (let i = 0; i < rawParagraphs.length; i++) {
		const pXml = rawParagraphs[i];
		const text = extractParagraphText(pXml).trim();

		// Skip empty paragraphs (but preserve position)
		const styleId = extractParagraphStyleId(pXml);
		const { resolvedName: styleName, headingLevel: styleHeadingLevel } =
			styleId && stylesMap.size > 0
				? resolveStyle(styleId, stylesMap)
				: { resolvedName: styleId || 'Normal', headingLevel: null };

		const fontSize = extractParagraphFontSize(pXml);
		const bold = isParagraphEntirelyBold(pXml);
		const italic = isParagraphEntirelyItalic(pXml);
		const underline = hasParagraphUnderline(pXml);
		const alignment = extractAlignment(pXml);
		const outlineLevel = extractOutlineLevel(pXml);
		const listInfo = extractListInfo(pXml);

		// Detect combined heading+paragraph for non-empty paragraphs with mixed bold/normal runs
		// (even if a Word heading style was applied to the whole paragraph)
		let combinedSplit = null;
		if (text && bold === false) {
			combinedSplit = detectCombinedHeadingParagraph(pXml);
		}

		paragraphs.push({
			text,
			styleId,
			styleName,
			headingLevel: styleHeadingLevel,
			fontSize,
			isBold: bold,
			isItalic: italic,
			hasUnderline: underline,
			alignment,
			outlineLevel,
			listInfo,
			combinedSplit,
			position: i
		});
	}

	// Compute dominant font sizes (body vs heading)
	const bodySizes = paragraphs
		.filter((p) => p.fontSize && !p.headingLevel)
		.map((p) => /** @type {number} */ (p.fontSize));

	const headingSizes = paragraphs
		.filter((p) => p.fontSize && p.headingLevel)
		.map((p) => /** @type {number} */ (p.fontSize));

	/**
	 * @param {number[]} arr
	 * @returns {number | null}
	 */
	function mode(arr) {
		if (!arr.length) return null;
		const freq = new Map();
		for (const v of arr) freq.set(v, (freq.get(v) || 0) + 1);
		let best = arr[0];
		let bestCount = 0;
		for (const [v, c] of freq.entries()) {
			if (c > bestCount) {
				bestCount = c;
				best = v;
			}
		}
		return best;
	}

	const dominantBodyFontSize = mode(bodySizes);
	const dominantHeadingFontSize = headingSizes.length > 0 ? Math.max(...headingSizes) : null;

	return {
		paragraphs,
		warnings,
		hasStylesXml,
		hasNumberingXml,
		dominantBodyFontSize,
		dominantHeadingFontSize
	};
}

/**
 * Correlates XML paragraph metadata with block text to build a lookup
 * from normalized block text → ParagraphMetadata.
 *
 * Since Mammoth may merge or split some runs differently from the raw XML,
 * we use fuzzy text matching (normalized prefix match).
 *
 * @param {ParagraphMetadata[]} xmlParagraphs
 * @param {string} blockText
 * @returns {ParagraphMetadata | null}
 */
export function findMatchingXmlParagraph(xmlParagraphs, blockText) {
	if (!blockText || !xmlParagraphs.length) return null;

	const normalize = (s) =>
		s
			.trim()
			.toLowerCase()
			.replace(/\s+/g, ' ')
			.replace(/[^\w\s]/g, '')
			.slice(0, 120);

	const target = normalize(blockText);
	if (!target) return null;

	// Exact match first
	for (const p of xmlParagraphs) {
		if (normalize(p.text) === target) return p;
	}

	// Prefix match (block text starts with XML para text or vice versa)
	for (const p of xmlParagraphs) {
		if (!p.text) continue;
		const pNorm = normalize(p.text);
		if (!pNorm) continue;
		if (target.startsWith(pNorm) || pNorm.startsWith(target)) return p;
	}

	// Partial overlap — check if block text contains the first 40 chars of XML para
	for (const p of xmlParagraphs) {
		if (!p.text || p.text.length < 10) continue;
		const pNorm = normalize(p.text).slice(0, 40);
		if (target.includes(pNorm)) return p;
	}

	return null;
}
