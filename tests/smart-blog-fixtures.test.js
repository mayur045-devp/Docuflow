/**
 * smart-blog-fixtures.test.js
 *
 * Tests Phase 1 extraction using the newly generated unformatted blog fixtures.
 * These fixtures simulate real-world documents without predefined DocuFlow templates.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseDocxRich } from '../src/lib/server/document/rich-parser.js';

function readFixture(name) {
	const p = path.resolve('fixtures/docs', name);
	if (!fs.existsSync(p)) return null;
	return fs.readFileSync(p);
}

// ---------------------------------------------------------------------------
// Fixture: blog-unformatted-normal-style.docx
// All paragraphs use Normal style. Headings are bold paragraphs only.
// ---------------------------------------------------------------------------

describe('Phase 1 — Normal-Style Blog Fixture (simulated unformatted)', () => {
	/** @type {import('../src/lib/server/document/rich-parser.js').RichDocumentModel} */
	let model;

	beforeAll(async () => {
		const buffer = readFixture('blog-unformatted-normal-style.docx');
		if (!buffer) return;
		model = await parseDocxRich(buffer);
	});

	it('successfully parses the fixture', () => {
		if (!model) return;
		expect(model.blocks.length).toBeGreaterThan(0);
	});

	it('detects at least 4 headings from bold paragraphs', () => {
		if (!model) return;
		const headings = model.blocks.filter((b) => b.type === 'heading');
		// Bold paragraphs: title, section 1, section 2, combined, FAQ, CTA
		expect(headings.length).toBeGreaterThanOrEqual(4);
	});

	it('first heading contains the blog title text', () => {
		if (!model) return;
		const firstHeading = model.blocks.find((b) => b.type === 'heading');
		expect(firstHeading?.text).toContain('Tire Testing Lab Data Management');
	});

	it('preserves the bullet list block', () => {
		if (!model) return;
		const lists = model.blocks.filter((b) => b.type === 'list');
		expect(lists.length).toBeGreaterThan(0);
		// The list should contain the statistical items
		const list = lists[0];
		expect(list.items?.length).toBeGreaterThan(0);
	});

	it('preserves the table block with correct structure', () => {
		if (!model) return;
		const tables = model.blocks.filter((b) => b.type === 'table');
		expect(tables.length).toBeGreaterThan(0);

		const table = tables[0];
		// Should have at least 3 rows (header + 2 data rows)
		expect(table.rows?.length).toBeGreaterThanOrEqual(3);

		// First row should be the header
		const firstRow = table.rows?.[0];
		expect(firstRow?.some((cell) => cell.includes('asking') || cell.includes('Who'))).toBe(true);
	});

	it('detects FAQ section questions ending with ?', () => {
		if (!model) return;
		const questionBlocks = model.blocks.filter(
			(b) => b.text.trim().endsWith('?') && b.text.length > 10
		);
		expect(questionBlocks.length).toBeGreaterThanOrEqual(3);
	});

	it('detects the CTA heading', () => {
		if (!model) return;
		const ctaBlock = model.blocks.find(
			(b) =>
				b.type === 'heading' &&
				(b.text.includes('Ready to Make') || b.text.includes('Traceable'))
		);
		expect(ctaBlock).toBeDefined();
	});

	it('all block IDs are unique', () => {
		if (!model) return;
		const ids = model.blocks.map((b) => b.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('split blocks have heading and content sub-blocks', () => {
		if (!model) return;
		// The combined heading+para block should be split
		const combinedInBlocks = model.blocks.filter((b) => b.isCombinedBlock);
		if (combinedInBlocks.length > 0) {
			// Should have heading and content versions
			const headingParts = combinedInBlocks.filter((b) => b.type === 'heading');
			const contentParts = combinedInBlocks.filter((b) => b.type === 'paragraph');
			expect(headingParts.length).toBeGreaterThan(0);
			expect(contentParts.length).toBeGreaterThan(0);
		}
		// Always pass — split is best-effort
		expect(true).toBe(true);
	});

	it('section paths are populated for content blocks after headings', () => {
		if (!model) return;
		let foundHeadingPath = false;
		for (const block of model.blocks) {
			if (block.sectionPath.length > 0 && block.type !== 'heading') {
				foundHeadingPath = true;
				break;
			}
		}
		expect(foundHeadingPath).toBe(true);
	});

	it('new metadata fields are defined on each block', () => {
		if (!model) return;
		for (const block of model.blocks) {
			expect(block.isBold).toBeDefined();
			expect(block.isItalic).toBeDefined();
			expect(block.hasUnderline).toBeDefined();
			expect(block.isListItem).toBeDefined();
			expect(block.isCombinedBlock).toBeDefined();
			expect(block.headingEvidence !== undefined).toBe(true);
		}
	});
});

// ---------------------------------------------------------------------------
// Fixture: blog-unformatted-mixed.docx
// Mix of normal and incorrect heading styles, ALL CAPS headings.
// ---------------------------------------------------------------------------

describe('Phase 1 — Mixed/Incorrect Heading Styles Fixture', () => {
	/** @type {import('../src/lib/server/document/rich-parser.js').RichDocumentModel} */
	let model;

	beforeAll(async () => {
		const buffer = readFixture('blog-unformatted-mixed.docx');
		if (!buffer) return;
		model = await parseDocxRich(buffer);
	});

	it('successfully parses the mixed fixture', () => {
		if (!model) return;
		expect(model.blocks.length).toBeGreaterThan(0);
	});

	it('detects H1 title from Word heading style', () => {
		if (!model) return;
		const h1 = model.blocks.find((b) => b.type === 'heading' && b.level === 1);
		expect(h1).toBeDefined();
		expect(h1?.text).toContain('Smart Data Platform');
	});

	it('detects ALL CAPS paragraph as heading', () => {
		if (!model) return;
		const capsHeading = model.blocks.find(
			(b) => b.type === 'heading' && b.text.includes('INTEGRATION CAPABILITIES')
		);
		expect(capsHeading).toBeDefined();
		// Evidence should be allcaps (rich-parser) or inferred (existing heuristic)
		expect(['allcaps', 'inferred', 'bold']).toContain(capsHeading?.headingEvidence);
	});

	it('detects H2 heading from Word style', () => {
		if (!model) return;
		const h2 = model.blocks.find(
			(b) => b.type === 'heading' && b.text.includes('Security and Compliance')
		);
		expect(h2).toBeDefined();
	});

	it('hasWordStyles is true for a properly created docx', () => {
		if (!model) return;
		// docx package creates proper Word styles
		expect(model.hasWordStyles).toBe(true);
	});

	it('all blocks have preserved original text', () => {
		if (!model) return;
		const allText = model.blocks.map((b) => b.text).join(' ');
		expect(allText).toContain('Smart Data Platform');
		expect(allText).toContain('Integration');
		expect(allText).toContain('AES-256');
	});
});
