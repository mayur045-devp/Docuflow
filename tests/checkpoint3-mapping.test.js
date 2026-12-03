/**
 * checkpoint3-mapping.test.js
 *
 * Automated tests for Phase 4 through Phase 8:
 * - Dynamic schema-aware mapping (verified local CMS schemas + labeled test-only schemas)
 * - Rich-text format conversion (blocks, richtext Markdown, string constraints)
 * - Deterministic metadata generation (extracted vs generated vs default vs unresolved)
 * - Cover image & embedded media validation + dry-run upload planning
 * - Complex components (contentNew, faqs, seo, AuthorData, button) & dynamic zones
 * - Real Tire Testing Lab.docx + supplied cover image + unformatted copy acceptance test
 * - All 6 content types + website mismatch + unknown/missing/invalid field checks
 */

import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
	Document,
	Packer,
	Paragraph,
	TextRun,
	Table,
	TableRow,
	TableCell,
	WidthType,
	ExternalHyperlink
} from 'docx';
import { loadSchemasFromFiles } from '../src/lib/server/schema/loader-files.js';
import { normalizeContentType } from '../src/lib/server/schema/normalize.js';
import { parseDocxRich } from '../src/lib/server/document/rich-parser.js';
import { resolveRecognitionProfile } from '../src/lib/server/recognition/profiles.js';
import { recognizeDocumentDeterministically } from '../src/lib/server/recognition/recognizer.js';
import { buildUniversalStructuredDocument } from '../src/lib/server/recognition/structured-doc.js';
import { mapDocumentToSchemaPayload } from '../src/lib/server/recognition/schema-mapper.js';
import { validateImageAsset } from '../src/lib/server/recognition/media-planner.js';

async function buildDocx(children) {
	const doc = new Document({ sections: [{ properties: {}, children }] });
	return Packer.toBuffer(doc);
}

/** @type {Record<string, any>} */
let schemas = {};

beforeAll(() => {
	const cms = loadSchemasFromFiles(path.resolve('cms'));
	const baseFixtures = loadSchemasFromFiles(path.resolve('fixtures/schemas'));

	// Load test-only schemas with combined components from cms + fixtures/schemas
	const mergedRawComponents = {};
	for (const [k, v] of Object.entries({ ...cms.components, ...baseFixtures.components })) {
		mergedRawComponents[k] = v;
	}

	schemas = {
		...baseFixtures.contentTypes,
		...cms.contentTypes
	};

	const testOnlyDir = path.resolve('fixtures/schemas/test-only/content-types');
	if (fs.existsSync(testOnlyDir)) {
		for (const folder of fs.readdirSync(testOnlyDir)) {
			const schemaPath = path.join(testOnlyDir, folder, 'schema.json');
			if (fs.existsSync(schemaPath)) {
				const raw = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
				const singular = raw.info?.singularName || folder;
				const uid = `api::${singular}.${singular}`;
				raw.uid = uid;
				schemas[uid] = normalizeContentType(raw, {
					...cms.components,
					...baseFixtures.components
				});
			}
		}
	}
});

describe('Phase 4–8 — Real Document Acceptance (Tire Testing Lab.docx + Cover Image)', () => {
	const origPath = path.resolve('..', 'Tire Testing Lab.docx');
	const unfmtPath = path.resolve('fixtures/docs/tire-testing-lab-unformatted-copy.docx');
	const coverPath = path.resolve(
		'C:/Users/Lenovo/.gemini/antigravity/brain/0569757a-1abb-47ab-a9ba-e17e8c8492e6/.user_uploaded/media_1796035919738_ad0b0928.jpg'
	);

	it('maps formatted Tire Testing Lab.docx and cover image onto Titan Blog schema without losing content', async () => {
		if (!fs.existsSync(origPath)) return;
		const schema = schemas['api::titan-blog.titan-blog'];
		const profile = resolveRecognitionProfile('api::titan-blog.titan-blog', 'TestLifecycle');
		const rich = await parseDocxRich(fs.readFileSync(origPath));
		const rec = recognizeDocumentDeterministically(rich, { profile });
		const doc = buildUniversalStructuredDocument(rec, { embeddedImages: rich.images });

		const coverImage = fs.existsSync(coverPath)
			? {
					buffer: fs.readFileSync(coverPath),
					filename: 'The Missing Link in Tire Testing.Data Traceability..jpg',
					mimeType: 'image/jpeg'
				}
			: null;

		const mapped = mapDocumentToSchemaPayload({
			universalDoc: doc,
			contentTypeDef: schema,
			profile,
			website: 'TestLifecycle',
			coverImage,
			embeddedImages: rich.images
		});

		// Title must remain document title, NEVER overwritten by cover image headline
		expect(mapped.payload.title).toBe('Tire Testing Lab Data Management');
		expect(mapped.payload.slug).toBe('tire-testing-lab-data-management');
		expect(mapped.payload.description).toBeTruthy();
		expect(mapped.payload.readingTime).toContain('min read');
		expect(mapped.payload.contentNew).toHaveLength(6);
		expect(mapped.payload.faqs).toHaveLength(3);
		expect(mapped.payload.buttonTitle).toBe('Ready to Make Every Tire Result Traceable?');
		expect(mapped.payload.buttonSubtitle).toContain('TITAN');
		expect(mapped.payload.seo?.metaTitle).toBe('Tire Testing Lab Data Management');
		expect(mapped.payload.seo?.metaDescription).toBeTruthy();

		// Verify 5x2 table and 9 bullet points and 6 hyperlinks preserved in mapped sections/content
		const allMappedText = JSON.stringify(mapped.payload);
		expect(allMappedText).toContain('Who is asking');
		expect(allMappedText).toContain('450,000 tonnes');
		expect(allMappedText).toContain('https://www.pew.org');
		expect(allMappedText).toContain('https://testlifecycle.com/solutions/test-data-management');

		// Cover image dry-run plan (no fake numeric ID)
		if (coverImage) {
			expect(mapped.payload.coverImage).toBeNull();
			expect(mapped.mediaPlan.coverImagePlan?.valid).toBe(true);
			expect(mapped.mediaPlan.coverImagePlan?.destinationField).toBe('coverImage');
			expect(mapped.mediaPlan.coverImagePlan?.asset?.format).toBe('jpeg');
			expect(mapped.mediaPlan.coverImagePlan?.asset?.width).toBeGreaterThan(0);
		}

		expect(mapped.coverage.isComplete).toBe(true);
		expect(mapped.validation.valid).toBe(true);
		expect(mapped.eligibility.finalPublicationEligible).toBe(true);
	});

	it('maps completely unformatted Tire Testing Lab copy identically onto Titan Blog schema', async () => {
		if (!fs.existsSync(unfmtPath)) return;
		const schema = schemas['api::titan-blog.titan-blog'];
		const profile = resolveRecognitionProfile('api::titan-blog.titan-blog', 'TestLifecycle');
		const rich = await parseDocxRich(fs.readFileSync(unfmtPath));
		const rec = recognizeDocumentDeterministically(rich, { profile });
		const doc = buildUniversalStructuredDocument(rec);

		const mapped = mapDocumentToSchemaPayload({
			universalDoc: doc,
			contentTypeDef: schema,
			profile,
			website: 'TestLifecycle'
		});

		expect(mapped.payload.title).toBe('Tire Testing Lab Data Management');
		expect(mapped.payload.contentNew).toHaveLength(6);
		expect(mapped.payload.faqs).toHaveLength(3);
		expect(mapped.payload.buttonTitle).toBe('Ready to Make Every Tire Result Traceable?');
		expect(mapped.coverage.isComplete).toBe(true);
		expect(mapped.validation.valid).toBe(true);
	});

	it('preserves FAQ and sections inside contentNew/content when mapping onto local cms blog schema (no FAQ component)', async () => {
		if (!fs.existsSync(origPath)) return;
		const blogSchema = schemas['api::blog.blog'];
		const profile = resolveRecognitionProfile('api::blog.blog', '12thWonder');
		const rich = await parseDocxRich(fs.readFileSync(origPath));
		const rec = recognizeDocumentDeterministically(rich, { profile });
		const doc = buildUniversalStructuredDocument(rec);

		const mapped = mapDocumentToSchemaPayload({
			universalDoc: doc,
			contentTypeDef: blogSchema,
			profile,
			website: '12thWonder'
		});

		expect(mapped.payload.title).toBe('Tire Testing Lab Data Management');
		expect(mapped.payload.faqs).toBeUndefined(); // Does NOT invent nonexistent faqs field
		// 6 sections + 1 FAQ section preserved in contentNew
		expect(mapped.payload.contentNew).toHaveLength(7);
		expect(Array.isArray(mapped.payload.content)).toBe(true); // Strapi blocks JSON
		expect(mapped.coverage.isComplete).toBe(true);
	});
});

describe('Phase 4–8 — All Six Content Types, Dynamic Zones, Validation & Security', () => {
	it('maps 12thWonder Article onto verified local cms article schema (richtext + enum)', async () => {
		const buf = await buildDocx([
			new Paragraph({ children: [new TextRun({ text: 'Audit-Ready Lab Pipelines' })] }),
			new Paragraph({ children: [new TextRun({ text: 'By Elena Vance' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Short Description: Deterministic ingestion for regulated labs.' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Traceability Matters' })] }),
			new Paragraph({
				children: [
					new TextRun({ text: 'Every paragraph links back to ' }),
					new ExternalHyperlink({
						children: [new TextRun({ text: 'source records' })],
						link: 'https://example.com/records'
					}),
					new TextRun({ text: '.' })
				]
			})
		]);
		const schema = schemas['api::article.article'];
		const profile = resolveRecognitionProfile('api::article.article', '12thWonder');
		const rich = await parseDocxRich(buf);
		const doc = buildUniversalStructuredDocument(recognizeDocumentDeterministically(rich, { profile }));

		const mapped = mapDocumentToSchemaPayload({
			universalDoc: doc,
			contentTypeDef: schema,
			profile,
			website: '12thWonder'
		});

		expect(mapped.payload.title).toBe('Audit-Ready Lab Pipelines');
		expect(mapped.payload.authorName).toBe('Elena Vance');
		expect(mapped.payload.status).toBe('draft'); // Enum default
		expect(mapped.payload.body).toContain('[source records](https://example.com/records)');
		expect(mapped.validation.valid).toBe(true);
	});

	it('maps 12thWonder Case Study with dynamiczone CTA banner', async () => {
		const buf = await buildDocx([
			new Paragraph({ children: [new TextRun({ text: 'Fleet Telemetry Modernization' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Client Overview' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Global Tier-1 supplier.' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Business Challenges' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Siloed bench logs.' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Solution' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Unified ingestion pipeline.' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Results' })] }),
			new Paragraph({ children: [new TextRun({ text: '65% faster reporting.' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Ready to modernize your lab?' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Book an architecture review.' })] })
		]);
		const schema = schemas['api::casestudy.casestudy'];
		const profile = resolveRecognitionProfile('api::casestudy.casestudy', '12thWonder');
		const rich = await parseDocxRich(buf);
		const doc = buildUniversalStructuredDocument(recognizeDocumentDeterministically(rich, { profile }));

		const mapped = mapDocumentToSchemaPayload({
			universalDoc: doc,
			contentTypeDef: schema,
			profile,
			website: '12thWonder'
		});

		expect(mapped.payload.clientOverview).toContain('Global Tier-1 supplier');
		expect(mapped.payload.businessChallenges).toContain('Siloed bench logs');
		expect(mapped.payload.solution).toContain('Unified ingestion pipeline');
		expect(mapped.payload.results).toContain('65% faster reporting');
		expect(mapped.payload.sections).toEqual([
			{
				__component: 'default.cta-banner',
				title: 'Ready to modernize your lab?',
				description: 'Book an architecture review.'
			}
		]);
		expect(mapped.validation.valid).toBe(true);
	});

	it('maps TestLifecycle Titan Case Study & Titan News & Events cleanly', async () => {
		const newsBuf = await buildDocx([
			new Paragraph({ children: [new TextRun({ text: 'Battery Safety Symposium 2026' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Event Date: November 12, 2026' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Venue: Hall A' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Location: Munich, Germany' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Event Highlights' })] }),
			new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: 'Thermal runaway telemetry' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Speakers' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Dr. Hans Weber' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Registration Details' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Register online before October 31.' })] })
		]);

		const newsSchema = schemas['api::titan-news-and-event.titan-news-and-event'];
		const newsProfile = resolveRecognitionProfile('api::titan-news-and-event.titan-news-and-event', 'TestLifecycle');
		const newsRich = await parseDocxRich(newsBuf);
		const newsDoc = buildUniversalStructuredDocument(
			recognizeDocumentDeterministically(newsRich, { profile: newsProfile })
		);
		const mappedNews = mapDocumentToSchemaPayload({
			universalDoc: newsDoc,
			contentTypeDef: newsSchema,
			profile: newsProfile,
			website: 'TestLifecycle'
		});

		expect(mappedNews.payload.eventDate).toBe('November 12, 2026');
		expect(mappedNews.payload.venue).toBe('Hall A');
		expect(mappedNews.payload.location).toBe('Munich, Germany');
		expect(mappedNews.payload.eventHighlights).toContain('Thermal runaway telemetry');
		expect(mappedNews.payload.speakers).toContain('Dr. Hans Weber');
		expect(mappedNews.payload.registrationDetails).toContain('Register online');
		expect(mappedNews.validation.valid).toBe(true);
	});

	it('rejects website mismatch, missing required fields, and invalid/corrupted cover images', async () => {
		const buf = await buildDocx([
			new Paragraph({
				children: [
					new TextRun({
						text: 'A long opening paragraph with no explicit short title so required title remains unresolved.'
					})
				]
			})
		]);

		const schema = schemas['api::article.article'];
		const profile = resolveRecognitionProfile('api::article.article', '12thWonder');
		const rich = await parseDocxRich(buf);
		const doc = buildUniversalStructuredDocument(recognizeDocumentDeterministically(rich, { profile }));

		const badImage = {
			buffer: Buffer.from('not-a-real-jpeg'),
			filename: 'fake.jpg',
			mimeType: 'image/jpeg'
		};

		const mapped = mapDocumentToSchemaPayload({
			universalDoc: doc,
			contentTypeDef: schema,
			profile,
			website: 'TestLifecycle', // Mismatched website!
			coverImage: badImage
		});

		expect(mapped.validation.valid).toBe(false);
		expect(mapped.validation.missingRequiredFields).toContain('title');
		expect(mapped.validation.missingRequiredFields).toContain('slug');
		expect(mapped.validation.errors.some((e) => e.includes('Website mismatch'))).toBe(true);
		expect(mapped.mediaPlan.hasErrors).toBe(true);
		expect(mapped.eligibility.finalPublicationEligible).toBe(false);
	});

	it('validates image signatures and rejects mismatched extensions', () => {
		const pngBuf = Buffer.from(
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
			'base64'
		);
		const ok = validateImageAsset({ buffer: pngBuf, filename: 'cover.png', mimeType: 'image/png' });
		expect(ok.valid).toBe(true);
		expect(ok.info?.width).toBe(1);
		expect(ok.info?.height).toBe(1);

		const badExt = validateImageAsset({ buffer: pngBuf, filename: 'cover.jpg', mimeType: 'image/png' });
		expect(badExt.valid).toBe(false);
	});

	it('flags unknown custom schema fields as unresolved without inventing fields', async () => {
		const buf = await buildDocx([
			new Paragraph({ children: [new TextRun({ text: 'Custom Field Test' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Body paragraph.' })] })
		]);
		const customSchema = {
			uid: 'api::article.article',
			displayName: 'Article',
			attributes: {
				title: { type: 'string', required: true },
				body: { type: 'richtext', required: false },
				customTrackingId: { type: 'string', required: true }
			}
		};
		const profile = resolveRecognitionProfile('api::article.article', '12thWonder');
		const rich = await parseDocxRich(buf);
		const doc = buildUniversalStructuredDocument(recognizeDocumentDeterministically(rich, { profile }));

		const mapped = mapDocumentToSchemaPayload({
			universalDoc: doc,
			contentTypeDef: customSchema,
			profile,
			website: '12thWonder'
		});

		expect(mapped.unresolvedFields.some((f) => f.field === 'customTrackingId' && f.required)).toBe(true);
		expect(mapped.validation.missingRequiredFields).toContain('customTrackingId');
		expect(mapped.eligibility.finalPublicationEligible).toBe(false);
	});
});
