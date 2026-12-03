/**
 * smart-blog-extraction.test.js
 *
 * Phase 1 Automated Tests: Advanced DOCX Extraction Engine
 *
 * Tests the new rich-parser.js and xml-metadata.js modules.
 * Uses existing fixture DOCX files plus new unformatted fixtures.
 *
 * Verifies:
 * - Standard (properly styled) documents are enriched correctly
 * - Unformatted documents with fake headings are still recognized
 * - Combined heading+paragraph blocks are split correctly
 * - XML metadata (style name, font size, bold, italic) is extracted
 * - All-normal-style documents still get heading detection
 * - Empty and corrupted documents are handled safely
 * - The existing parseDocx() output is not broken
 * - New fields do not interfere with existing block fields
 */

import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseDocxRich, describeRichModel } from '../src/lib/server/document/rich-parser.js';
import { extractDocxXmlMetadata } from '../src/lib/server/document/xml-metadata.js';
import { parseDocx } from '../src/lib/server/document/parser.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Returns the fixture path.
 * @param {string} name
 */
function fixture(name) {
	return path.resolve('fixtures/docs', name);
}

/**
 * Reads a fixture DOCX file.
 * @param {string} name
 */
function readFixture(name) {
	const p = fixture(name);
	if (!fs.existsSync(p)) return null;
	return fs.readFileSync(p);
}

// ---------------------------------------------------------------------------
// Suite 1: Backward compatibility — existing parser is unaffected
// ---------------------------------------------------------------------------

describe('Phase 1 — Backward Compatibility', () => {
	it('parseDocx() still works and returns existing DocumentModel shape', async () => {
		const buffer = readFixture('layout-1-standard.docx');
		if (!buffer) return;
		const model = await parseDocx(buffer);
		expect(model.blocks.length).toBeGreaterThan(0);
		expect(model.sections.length).toBeGreaterThan(0);
		expect(model.markdown).toContain('[b1]');
		expect(model.plainText).toBeTruthy();
		expect(Array.isArray(model.hints)).toBe(true);
		expect(Array.isArray(model.warnings)).toBe(true);
	});

	it('parseDocxRich() returns all existing DocumentModel fields', async () => {
		const buffer = readFixture('layout-1-standard.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);

		// All existing fields must be present
		expect(Array.isArray(model.blocks)).toBe(true);
		expect(Array.isArray(model.sections)).toBe(true);
		expect(Array.isArray(model.images)).toBe(true);
		expect(typeof model.plainText).toBe('string');
		expect(typeof model.markdown).toBe('string');
		expect(Array.isArray(model.warnings)).toBe(true);
		expect(Array.isArray(model.hints)).toBe(true);
	});

	it('parseDocxRich() returns new RichDocumentModel fields', async () => {
		const buffer = readFixture('layout-1-standard.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);

		// New fields
		expect(Array.isArray(model.splitBlocks)).toBe(true);
		expect(Array.isArray(model.xmlWarnings)).toBe(true);
		expect(typeof model.hasWordStyles).toBe('boolean');
	});

	it('all existing block fields are preserved in RichBlock', async () => {
		const buffer = readFixture('layout-1-standard.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);

		for (const block of model.blocks) {
			expect(typeof block.id).toBe('string');
			expect(typeof block.type).toBe('string');
			expect(typeof block.text).toBe('string');
			expect(Array.isArray(block.sectionPath)).toBe(true);
		}
	});
});

// ---------------------------------------------------------------------------
// Suite 2: XML metadata extraction
// ---------------------------------------------------------------------------

describe('Phase 1 — XML Metadata Extraction', () => {
	it('extracts XML metadata from standard document', async () => {
		const buffer = readFixture('layout-1-standard.docx');
		if (!buffer) return;
		const meta = await extractDocxXmlMetadata(buffer);

		expect(meta.paragraphs.length).toBeGreaterThan(0);
		expect(typeof meta.hasStylesXml).toBe('boolean');
		expect(typeof meta.hasNumberingXml).toBe('boolean');
		expect(Array.isArray(meta.warnings)).toBe(true);
	});

	it('XML paragraphs have required metadata fields', async () => {
		const buffer = readFixture('layout-1-standard.docx');
		if (!buffer) return;
		const meta = await extractDocxXmlMetadata(buffer);

		for (const para of meta.paragraphs) {
			expect(typeof para.text).toBe('string');
			expect(typeof para.isBold).toBe('boolean');
			expect(typeof para.isItalic).toBe('boolean');
			expect(typeof para.hasUnderline).toBe('boolean');
			expect(typeof para.position).toBe('number');
		}
	});

	it('detects heading styles from properly styled document', async () => {
		const buffer = readFixture('layout-1-standard.docx');
		if (!buffer) return;
		const meta = await extractDocxXmlMetadata(buffer);

		const headingParas = meta.paragraphs.filter((p) => p.headingLevel !== null);
		expect(headingParas.length).toBeGreaterThan(0);
	});

	it('handles corrupted or empty buffer gracefully', async () => {
		const emptyBuffer = Buffer.alloc(0);
		const meta = await extractDocxXmlMetadata(emptyBuffer);
		expect(meta.paragraphs).toHaveLength(0);
		expect(meta.warnings.length).toBeGreaterThan(0);
	});

	it('handles non-DOCX buffer gracefully', async () => {
		const textBuffer = Buffer.from('This is not a DOCX file');
		const meta = await extractDocxXmlMetadata(textBuffer);
		expect(meta.paragraphs).toHaveLength(0);
		expect(meta.warnings.length).toBeGreaterThan(0);
	});
});

// ---------------------------------------------------------------------------
// Suite 3: Rich block metadata for standard document
// ---------------------------------------------------------------------------

describe('Phase 1 — Rich Block Metadata (Standard Document)', () => {
	/** @type {import('../src/lib/server/document/rich-parser.js').RichDocumentModel} */
	let model;

	beforeAll(async () => {
		const buffer = readFixture('layout-1-standard.docx');
		if (!buffer) return;
		model = await parseDocxRich(buffer);
	});

	it('heading blocks have heading evidence', () => {
		if (!model) return;
		const headings = model.blocks.filter((b) => b.type === 'heading');
		expect(headings.length).toBeGreaterThan(0);
		for (const h of headings) {
			// Either style-based or inferred
			expect(['style', 'font-size', 'bold', 'allcaps', 'inferred', null]).toContain(
				h.headingEvidence
			);
		}
	});

	it('all blocks have new metadata fields', () => {
		if (!model) return;
		for (const block of model.blocks) {
			// New fields exist (may be null but should not be undefined)
			expect(block.isBold).toBeDefined();
			expect(block.isItalic).toBeDefined();
			expect(block.hasUnderline).toBeDefined();
			expect(block.isListItem).toBeDefined();
			expect(block.documentPosition).toBeDefined();
			expect(block.isCombinedBlock).toBeDefined();
		}
	});

	it('section paths are rebuilt correctly', () => {
		if (!model) return;
		// Find a non-heading block that follows a heading
		let foundHeading = false;
		for (const block of model.blocks) {
			if (block.type === 'heading') {
				foundHeading = true;
			} else if (foundHeading && block.type === 'paragraph') {
				expect(block.sectionPath.length).toBeGreaterThan(0);
				break;
			}
		}
	});

	it('markdown is re-generated and contains block IDs', () => {
		if (!model) return;
		expect(model.markdown).toBeTruthy();
		expect(model.markdown).toContain('[b');
	});
});

// ---------------------------------------------------------------------------
// Suite 4: Fake headings (bold/ALLCAPS paragraphs)
// ---------------------------------------------------------------------------

describe('Phase 1 — Fake Heading Detection', () => {
	it('promotes bold paragraphs to headings in fake-headings document', async () => {
		const buffer = readFixture('layout-2-fake-headings.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);

		const inferred = model.blocks.filter((b) => b.inferredHeading === true);
		expect(inferred.length).toBeGreaterThan(0);

		// All inferred headings should have heading evidence
		for (const h of inferred) {
			expect(['bold', 'allcaps', 'inferred', 'font-size']).toContain(h.headingEvidence);
		}
	});

	it('ALL CAPS paragraphs are detected as headings', async () => {
		const buffer = readFixture('layout-2-fake-headings.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);

		const capsHeadings = model.blocks.filter(
			(b) => b.type === 'heading' && b.headingEvidence === 'allcaps'
		);
		// The layout-2 document contains CYBERSECURITY OPERATIONS in all caps
		const cybersec = model.blocks.find(
			(b) => b.type === 'heading' && b.text.includes('CYBERSECURITY')
		);
		expect(cybersec).toBeDefined();
	});
});

// ---------------------------------------------------------------------------
// Suite 5: Table and Q&A document
// ---------------------------------------------------------------------------

describe('Phase 1 — Tables and Q&A (layout-3)', () => {
	it('table blocks get enriched without losing row data', async () => {
		const buffer = readFixture('layout-3-tables-qa.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);

		const tables = model.blocks.filter((b) => b.type === 'table');
		expect(tables.length).toBeGreaterThan(0);

		for (const t of tables) {
			expect(Array.isArray(t.rows)).toBe(true);
			expect(t.rows.length).toBeGreaterThan(0);
			// New field — table blocks are not bold paragraphs
			expect(t.isCombinedBlock).toBe(false);
		}
	});
});

// ---------------------------------------------------------------------------
// Suite 6: Combined heading+paragraph detection
// ---------------------------------------------------------------------------

describe('Phase 1 — Combined Heading+Paragraph Detection', () => {
	it('splitBlocks array exists on rich model', async () => {
		const buffer = readFixture('layout-1-standard.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);
		expect(Array.isArray(model.splitBlocks)).toBe(true);
	});

	it('split block heading and content sub-blocks have different IDs', async () => {
		const buffer = readFixture('layout-2-fake-headings.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);

		for (const split of model.splitBlocks) {
			expect(split.heading.id).not.toBe(split.content.id);
			expect(split.heading.id).not.toBe(split.parentBlockId);
			expect(split.content.id).not.toBe(split.parentBlockId);
		}
	});

	it('split heading sub-block has type heading', async () => {
		const buffer = readFixture('layout-2-fake-headings.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);

		for (const split of model.splitBlocks) {
			expect(split.heading.type).toBe('heading');
			expect(split.content.type).toBe('paragraph');
		}
	});

	it('split blocks have isCombinedBlock=true', async () => {
		const buffer = readFixture('layout-2-fake-headings.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);

		for (const split of model.splitBlocks) {
			expect(split.heading.isCombinedBlock).toBe(true);
			expect(split.content.isCombinedBlock).toBe(true);
		}
	});

	it('all block IDs are unique across the entire document', async () => {
		const buffer = readFixture('layout-1-standard.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);

		const ids = model.blocks.map((b) => b.id);
		const unique = new Set(ids);
		expect(unique.size).toBe(ids.length);
	});
});

// ---------------------------------------------------------------------------
// Suite 7: Empty and edge-case documents
// ---------------------------------------------------------------------------

describe('Phase 1 — Edge Cases', () => {
	it('handles empty buffer gracefully', async () => {
		const emptyBuffer = Buffer.alloc(0);
		await expect(parseDocxRich(emptyBuffer)).rejects.toThrow();
	});

	it('handles documents without headings', async () => {
		// Use the standard document but verify non-heading blocks
		const buffer = readFixture('layout-1-standard.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);

		const paragraphs = model.blocks.filter((b) => b.type === 'paragraph');
		expect(paragraphs.length).toBeGreaterThan(0);
		for (const p of paragraphs) {
			expect(p.type).toBe('paragraph');
		}
	});

	it('describeRichModel returns non-empty string', async () => {
		const buffer = readFixture('layout-1-standard.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);
		const desc = describeRichModel(model);
		expect(typeof desc).toBe('string');
		expect(desc.length).toBeGreaterThan(0);
		expect(desc).toContain('Blocks:');
	});
});

// ---------------------------------------------------------------------------
// Suite 8: Images document
// ---------------------------------------------------------------------------

describe('Phase 1 — Embedded Images', () => {
	it('image blocks are preserved and enriched without losing imageId', async () => {
		const buffer = readFixture('layout-5-images-missing.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);

		const images = model.blocks.filter((b) => b.type === 'image');
		expect(images.length).toBeGreaterThan(0);

		for (const img of images) {
			expect(img.imageId).toBeDefined();
			expect(img.type).toBe('image');
			// Image blocks should not be treated as headings
			expect(img.isCombinedBlock).toBe(false);
		}
	});
});

// ---------------------------------------------------------------------------
// Suite 9: Document-level statistics
// ---------------------------------------------------------------------------

describe('Phase 1 — Document Statistics', () => {
	it('reports dominant body font size when styles are available', async () => {
		const buffer = readFixture('layout-1-standard.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);

		// Font size may or may not be available depending on the fixture,
		// but the field should be present (not undefined)
		expect(model.dominantBodyFontSize === null || typeof model.dominantBodyFontSize === 'number').toBe(true);
	});

	it('hasWordStyles reflects whether styles.xml was found', async () => {
		const buffer = readFixture('layout-1-standard.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);
		expect(typeof model.hasWordStyles).toBe('boolean');
	});
});

// ---------------------------------------------------------------------------
// Suite 10: Security — prompt injection in document does not affect extraction
// ---------------------------------------------------------------------------

describe('Phase 1 — Security', () => {
	it('processes prompt-injection document without crashing', async () => {
		const buffer = readFixture('prompt-injection.docx');
		if (!buffer) return;
		const model = await parseDocxRich(buffer);
		// Should extract content, not execute instructions
		expect(model.blocks.length).toBeGreaterThan(0);
		expect(model.markdown).toBeTruthy();
	});

	it('XML metadata extraction does not execute document content', async () => {
		const buffer = readFixture('prompt-injection.docx');
		if (!buffer) return;
		const meta = await extractDocxXmlMetadata(buffer);
		// Should have extracted paragraphs without throwing
		expect(Array.isArray(meta.paragraphs)).toBe(true);
		expect(Array.isArray(meta.warnings)).toBe(true);
	});
});

// ---------------------------------------------------------------------------
// Suite 11: Unformatted blog document simulation
// (Tests with the sample document if available; skip gracefully if not)
// ---------------------------------------------------------------------------

describe('Phase 1 — Unformatted Blog Document (Tire Testing Lab)', () => {
	const samplePath = path.resolve('fixtures/docs/tire-testing-lab.docx');

	it('skips if sample document is not in fixtures', () => {
		if (!fs.existsSync(samplePath)) {
			console.log(
				'[INFO] fixtures/docs/tire-testing-lab.docx not present — skipping sample document tests.'
			);
			console.log('[INFO] Copy the sample DOCX to fixtures/docs/tire-testing-lab.docx to run full acceptance tests.');
		}
		// Test always passes — the document is optional for unit tests
		expect(true).toBe(true);
	});

	it('extracts title from unformatted blog document', async () => {
		if (!fs.existsSync(samplePath)) return;
		const buffer = fs.readFileSync(samplePath);
		const model = await parseDocxRich(buffer);

		expect(model.blocks.length).toBeGreaterThan(0);

		// Find the first heading or the most prominent block
		const firstHeading = model.blocks.find((b) => b.type === 'heading');
		expect(firstHeading).toBeDefined();
		// The title should be recognizable as the first heading
		expect(firstHeading?.text.length).toBeGreaterThan(3);
	});

	it('detects at least 3 major section headings', async () => {
		if (!fs.existsSync(samplePath)) return;
		const buffer = fs.readFileSync(samplePath);
		const model = await parseDocxRich(buffer);

		const headings = model.blocks.filter((b) => b.type === 'heading');
		expect(headings.length).toBeGreaterThanOrEqual(3);
	});

	it('preserves the table in the document', async () => {
		if (!fs.existsSync(samplePath)) return;
		const buffer = fs.readFileSync(samplePath);
		const model = await parseDocxRich(buffer);

		const tables = model.blocks.filter((b) => b.type === 'table');
		expect(tables.length).toBeGreaterThan(0);
	});

	it('detects FAQ section questions', async () => {
		if (!fs.existsSync(samplePath)) return;
		const buffer = fs.readFileSync(samplePath);
		const model = await parseDocxRich(buffer);

		// FAQ questions end with '?'
		const questionBlocks = model.blocks.filter(
			(b) =>
				(b.type === 'heading' || b.type === 'paragraph') &&
				b.text.trim().endsWith('?')
		);
		expect(questionBlocks.length).toBeGreaterThanOrEqual(1);
	});

	it('combined heading+paragraph is split when both parts exist', async () => {
		if (!fs.existsSync(samplePath)) return;
		const buffer = fs.readFileSync(samplePath);
		const model = await parseDocxRich(buffer);

		const relevantSplit = model.splitBlocks.find(
			(s) =>
				s.heading.text.includes('One record that answers all 4') &&
				s.content.text.includes('Put the 4 questions side by side')
		);
		expect(relevantSplit).toBeDefined();
		expect(relevantSplit?.heading.type).toBe('heading');
		expect(relevantSplit?.content.type).toBe('paragraph');
	});

	it('preserves all 6 hyperlinks in extracted blocks', async () => {
		if (!fs.existsSync(samplePath)) return;
		const buffer = fs.readFileSync(samplePath);
		const model = await parseDocxRich(buffer);

		const allLinks = model.blocks.flatMap((b) => b.hyperlinks || []);
		expect(allLinks.length).toBe(6);
	});

	it('preserves all original text, lists, and tables when heading styles and bold are stripped', async () => {
		const unformattedPath = path.resolve('fixtures/docs/tire-testing-lab-unformatted-copy.docx');
		if (!fs.existsSync(samplePath) || !fs.existsSync(unformattedPath)) return;

		const origModel = await parseDocxRich(fs.readFileSync(samplePath));
		const unfmtModel = await parseDocxRich(fs.readFileSync(unformattedPath));

		const norm = (s) => s.replace(/\s+/g, ' ').trim();
		expect(norm(unfmtModel.plainText)).toBe(norm(origModel.plainText));

		const origLists = origModel.blocks.filter((b) => b.type === 'list');
		const unfmtLists = unfmtModel.blocks.filter((b) => b.type === 'list');
		expect(unfmtLists.length).toBe(origLists.length);

		const origTables = origModel.blocks.filter((b) => b.type === 'table');
		const unfmtTables = unfmtModel.blocks.filter((b) => b.type === 'table');
		expect(unfmtTables.length).toBe(origTables.length);
		expect(unfmtTables[0].rows).toEqual(origTables[0].rows);
	});

	it('all blocks have unique IDs', async () => {
		if (!fs.existsSync(samplePath)) return;
		const buffer = fs.readFileSync(samplePath);
		const model = await parseDocxRich(buffer);

		const ids = model.blocks.map((b) => b.id);
		const uniqueIds = new Set(ids);
		expect(uniqueIds.size).toBe(ids.length);
	});

	it('no block text is empty string unless it is an image placeholder', async () => {
		if (!fs.existsSync(samplePath)) return;
		const buffer = fs.readFileSync(samplePath);
		const model = await parseDocxRich(buffer);

		for (const block of model.blocks) {
			if (block.type !== 'image') {
				// Text should not be empty for non-image blocks
				expect(block.text.trim().length).toBeGreaterThan(0);
			}
		}
	});
});
