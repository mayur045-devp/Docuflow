/**
 * smart-blog-rich-split.test.js
 *
 * Automated tests for rich-text preservation during combined heading+paragraph
 * block splitting, HTML sanitization, source reference preservation, and safe fallback.
 */

import { describe, it, expect } from 'vitest';
import {
	Document,
	Packer,
	Paragraph,
	TextRun,
	ExternalHyperlink,
	UnderlineType,
	HeadingLevel
} from 'docx';
import { parseDocxRich } from '../src/lib/server/document/rich-parser.js';
import {
	splitRichHtmlAtPrefix,
	sanitizeHtmlFragment
} from '../src/lib/server/document/html-split.js';

/**
 * Helper to build a real DOCX buffer from an array of Paragraph children.
 * @param {Paragraph[]} children
 * @returns {Promise<Buffer>}
 */
async function buildDocxBuffer(children) {
	const doc = new Document({
		sections: [{ properties: {}, children }]
	});
	return Packer.toBuffer(doc);
}

describe('Phase 1 — Rich-Text Combined Block Splitting', () => {
	it('preserves hyperlinks and destination URLs inside combined block content', async () => {
		const buf = await buildDocxBuffer([
			new Paragraph({
				children: [
					new TextRun({ text: 'Integration Overview ', bold: true }),
					new TextRun({ text: 'Read our ' }),
					new ExternalHyperlink({
						children: [new TextRun({ text: 'API documentation' })],
						link: 'https://example.com/docs/api?v=2&mode=full'
					}),
					new TextRun({ text: ' for details.' })
				]
			})
		]);

		const model = await parseDocxRich(buf);
		expect(model.splitBlocks).toHaveLength(1);

		const { heading, content, parentBlockId } = model.splitBlocks[0];
		expect(heading.type).toBe('heading');
		expect(heading.text).toBe('Integration Overview');
		expect(content.type).toBe('paragraph');
		expect(content.text).toBe('Read our API documentation for details.');
		expect(content.html).toContain('href="https://example.com/docs/api?v=2&amp;mode=full"');
		expect(content.hyperlinks).toEqual([
			{
				text: 'API documentation',
				href: 'https://example.com/docs/api?v=2&mode=full'
			}
		]);
		expect(heading.parentBlockId).toBe(parentBlockId);
		expect(content.parentBlockId).toBe(parentBlockId);
	});

	it('preserves italic formatting inside combined block content', async () => {
		const buf = await buildDocxBuffer([
			new Paragraph({
				children: [
					new TextRun({ text: 'Key Observation ', bold: true }),
					new TextRun({ text: 'This metric is ' }),
					new TextRun({ text: 'critically important', italics: true }),
					new TextRun({ text: ' during cold starts.' })
				]
			})
		]);

		const model = await parseDocxRich(buf);
		expect(model.splitBlocks).toHaveLength(1);

		const { content } = model.splitBlocks[0];
		expect(content.html).toContain('<em>critically important</em>');
		expect(content.text).toBe('This metric is critically important during cold starts.');
	});

	it('preserves bold formatting inside combined block content', async () => {
		const buf = await buildDocxBuffer([
			new Paragraph({
				children: [
					new TextRun({ text: 'Compliance Summary ', bold: true }),
					new TextRun({ text: 'All facilities must meet ' }),
					new TextRun({ text: 'ISO 17025', bold: true }),
					new TextRun({ text: ' requirements before audit.' })
				]
			})
		]);

		const model = await parseDocxRich(buf);
		expect(model.splitBlocks).toHaveLength(1);

		const { heading, content } = model.splitBlocks[0];
		expect(heading.text).toBe('Compliance Summary');
		expect(content.html).toContain('<strong>ISO 17025</strong>');
		expect(content.text).toBe('All facilities must meet ISO 17025 requirements before audit.');
	});

	it('preserves underlined formatting inside combined block content', async () => {
		const buf = await buildDocxBuffer([
			new Paragraph({
				children: [
					new TextRun({ text: 'Retention Policy ', bold: true }),
					new TextRun({ text: 'Records must be kept for ' }),
					new TextRun({
						text: 'seven years',
						underline: { type: UnderlineType.SINGLE }
					}),
					new TextRun({ text: ' without alteration.' })
				]
			})
		]);

		const model = await parseDocxRich(buf);
		expect(model.splitBlocks).toHaveLength(1);

		const { content } = model.splitBlocks[0];
		expect(content.html).toContain('<u>seven years</u>');
		expect(content.text).toBe('Records must be kept for seven years without alteration.');
	});

	it('preserves multiple mixed formatting runs and hyperlinks in a heading-styled combined block', async () => {
		const buf = await buildDocxBuffer([
			new Paragraph({
				heading: HeadingLevel.HEADING_3,
				children: [
					new TextRun({ text: 'Unified Telemetry ', bold: true }),
					new TextRun({ text: 'Combine ' }),
					new TextRun({ text: 'real-time', italics: true }),
					new TextRun({ text: ', ' }),
					new TextRun({ text: 'validated', bold: true }),
					new TextRun({ text: ', and ' }),
					new TextRun({
						text: 'traceable',
						underline: { type: UnderlineType.SINGLE }
					}),
					new TextRun({ text: ' logs via ' }),
					new ExternalHyperlink({
						children: [new TextRun({ text: 'our platform' })],
						link: 'https://example.com/platform'
					}),
					new TextRun({ text: '.' })
				]
			})
		]);

		const model = await parseDocxRich(buf);
		expect(model.splitBlocks).toHaveLength(1);

		const { heading, content } = model.splitBlocks[0];
		expect(heading.type).toBe('heading');
		expect(heading.level).toBe(3);
		expect(heading.text).toBe('Unified Telemetry');
		expect(content.type).toBe('paragraph');
		expect(content.html).toContain('<em>real-time</em>');
		expect(content.html).toContain('<strong>validated</strong>');
		expect(content.html).toContain('<u>traceable</u>');
		expect(content.html).toContain('<a href="https://example.com/platform">our platform</a>');
		expect(content.text).toBe(
			'Combine real-time, validated, and traceable logs via our platform.'
		);
	});

	it('handles inline images alongside combined heading and text without losing text or image', async () => {
		// 1x1 transparent PNG
		const pngBase64 =
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
		const { ImageRun } = await import('docx');

		const buf = await buildDocxBuffer([
			new Paragraph({
				children: [
					new TextRun({ text: 'Visual Inspection ', bold: true }),
					new TextRun({ text: 'Refer to the diagram ' }),
					new ImageRun({
						data: Buffer.from(pngBase64, 'base64'),
						transformation: { width: 10, height: 10 },
						type: 'png'
					}),
					new TextRun({ text: ' for calibration points.' })
				]
			})
		]);

		const model = await parseDocxRich(buf);
		expect(model.images).toHaveLength(1);
		const imgBlock = model.blocks.find((b) => b.type === 'image');
		expect(imgBlock).toBeDefined();
		expect(model.splitBlocks).toHaveLength(1);
		expect(model.splitBlocks[0].heading.text).toBe('Visual Inspection');
		expect(model.splitBlocks[0].content.text.replace(/\s+/g, ' ')).toBe(
			'Refer to the diagram for calibration points.'
		);
	});

	it('preserves unique block IDs, document order, and zero duplicated or missing text', async () => {
		const buf = await buildDocxBuffer([
			new Paragraph({ children: [new TextRun({ text: 'Intro paragraph before split.' })] }),
			new Paragraph({
				children: [
					new TextRun({ text: 'Section Heading ', bold: true }),
					new TextRun({ text: 'First body sentence with ' }),
					new TextRun({ text: 'emphasis', italics: true }),
					new TextRun({ text: '.' })
				]
			}),
			new Paragraph({ children: [new TextRun({ text: 'Following paragraph after split.' })] })
		]);

		const model = await parseDocxRich(buf);
		expect(model.blocks.map((b) => b.text)).toEqual([
			'Intro paragraph before split.',
			'Section Heading',
			'First body sentence with emphasis.',
			'Following paragraph after split.'
		]);

		const ids = model.blocks.map((b) => b.id);
		expect(new Set(ids).size).toBe(ids.length);

		const splitHeading = model.blocks[1];
		const splitContent = model.blocks[2];
		expect(splitHeading.parentBlockId).toBe(splitContent.parentBlockId);
		expect(splitHeading.parentBlockId).toBeTruthy();
		expect(model.splitBlocks[0].parentBlockId).toBe(splitHeading.parentBlockId);
	});
});

describe('Phase 1 — HTML Split & Sanitization Safety', () => {
	it('escapes HTML characters and strips XSS vectors during split', () => {
		const rawHtml =
			'<strong>Heading &amp; Title</strong> <script>alert(1)</script><a href="javascript:alert(2)" onclick="evil()">bad</a> <a href="https://safe.example.com">good</a>';
		const res = splitRichHtmlAtPrefix(rawHtml, 'Heading & Title');
		expect(res).not.toBeNull();
		expect(res?.headingHtml).toBe('<strong>Heading &amp; Title</strong>');
		expect(res?.contentHtml).not.toContain('<script');
		expect(res?.contentHtml).not.toContain('onclick');
		expect(res?.contentHtml).not.toContain('javascript:');
		expect(res?.contentHtml).toContain('<a href="https://safe.example.com">good</a>');
	});

	it('returns null instead of corrupting text when prefix does not match safely', () => {
		const res = splitRichHtmlAtPrefix(
			'<strong>Completely Different</strong> Body text here.',
			'Mismatched Prefix'
		);
		expect(res).toBeNull();
	});

	it('sanitizeHtmlFragment removes unsafe tags and attributes', () => {
		const clean = sanitizeHtmlFragment(
			'<p onclick="hack()">Hello</p><iframe src="https://evil.test"></iframe>'
		);
		expect(clean).toBe('<p>Hello</p>');
	});
});
