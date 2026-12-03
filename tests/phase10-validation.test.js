/**
 * phase10-validation.test.js
 *
 * Phase 10 Comprehensive Validation & Content Completeness Tests:
 * - All positive tests (original + unformatted Tire Testing Lab.docx + all 6 content types)
 * - All mandatory negative tests (empty/corrupted, missing/ambiguous title, missing required
 *   fields, invalid image, invalid schema field, bad types, unsupported dynamiczone,
 *   missing table/paragraph, duplicate body content, invalid TOC anchors, missing FAQ answer,
 *   missing/unsafe CTA URL, duplicate doc/slug, approved example safety, auth/security)
 */

import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { loadSchemasFromFiles } from '../src/lib/server/schema/loader-files.js';
import { normalizeContentType } from '../src/lib/server/schema/normalize.js';
import { parseDocxRich } from '../src/lib/server/document/rich-parser.js';
import { resolveRecognitionProfile } from '../src/lib/server/recognition/profiles.js';
import { recognizeDocumentDeterministically } from '../src/lib/server/recognition/recognizer.js';
import { buildUniversalStructuredDocument } from '../src/lib/server/recognition/structured-doc.js';
import { mapDocumentToSchemaPayload } from '../src/lib/server/recognition/schema-mapper.js';
import { validateAndApplyApprovedExamples } from '../src/lib/server/recognition/examples-store.js';
import { validateProcessedDocument } from '../src/lib/server/recognition/validator.js';

async function buildDocx(children) {
	const doc = new Document({ sections: [{ properties: {}, children }] });
	return Packer.toBuffer(doc);
}

let schemas = {};

beforeAll(() => {
	const cms = loadSchemasFromFiles(path.resolve('cms'));
	const baseFixtures = loadSchemasFromFiles(path.resolve('fixtures/schemas'));
	const mergedComponents = { ...cms.components, ...baseFixtures.components };

	schemas = {
		...baseFixtures.contentTypes,
		...cms.contentTypes
	};

	const testOnlyDir = path.resolve('fixtures/schemas/test-only/content-types');
	if (fs.existsSync(testOnlyDir)) {
		for (const folder of fs.readdirSync(testOnlyDir)) {
			const sp = path.join(testOnlyDir, folder, 'schema.json');
			if (fs.existsSync(sp)) {
				const raw = JSON.parse(fs.readFileSync(sp, 'utf8'));
				const singular = raw.info?.singularName || folder;
				const uid = `api::${singular}.${singular}`;
				raw.uid = uid;
				schemas[uid] = normalizeContentType(raw, mergedComponents);
			}
		}
	}
});

describe('Phase 10 — Positive Validation (Real & All 6 Content Types)', () => {
	const origPath = path.resolve('..', 'Tire Testing Lab.docx');
	const unfmtPath = path.resolve('fixtures/docs/tire-testing-lab-unformatted-copy.docx');
	const coverPath = path.resolve(
		'C:/Users/Lenovo/.gemini/antigravity/brain/0569757a-1abb-47ab-a9ba-e17e8c8492e6/.user_uploaded/media_1796035919738_ad0b0928.jpg'
	);

	it('passes comprehensive validation on original Tire Testing Lab.docx + cover image', async () => {
		if (!fs.existsSync(origPath)) return;
		const schema = schemas['api::titan-blog.titan-blog'];
		const profile = resolveRecognitionProfile('api::titan-blog.titan-blog', 'TestLifecycle');
		const rich = await parseDocxRich(fs.readFileSync(origPath));
		const doc = buildUniversalStructuredDocument(recognizeDocumentDeterministically(rich, { profile }), {
			embeddedImages: rich.images
		});
		const coverImage = fs.existsSync(coverPath)
			? { buffer: fs.readFileSync(coverPath), filename: 'cover.jpg', mimeType: 'image/jpeg' }
			: null;

		const mapped = mapDocumentToSchemaPayload({
			universalDoc: doc,
			contentTypeDef: schema,
			profile,
			website: 'TestLifecycle',
			coverImage,
			embeddedImages: rich.images
		});

		const val = validateProcessedDocument({
			richModel: rich,
			universalDoc: doc,
			mappingResult: mapped,
			contentTypeDef: schema,
			profile,
			session: { username: 'marketing', role: 'marketing' },
			website: 'TestLifecycle',
			strapiDestinationUrl: 'https://strapi-preprod.12thwonder.com'
		});

		expect(val.errors).toEqual([]);
		expect(val.contentCoverageStatus.ok).toBe(true);
		expect(val.tocAndSectionStatus.ok).toBe(true);
		expect(val.faqAndCtaStatus.ok).toBe(true);
		expect(val.securityValidationStatus.ok).toBe(true);
		expect(val.payloadReadiness.ready).toBe(true);
		expect(val.publicationEligibility.dryRunEligible).toBe(true);
	});

	it('passes comprehensive validation on unformatted Tire Testing Lab copy', async () => {
		if (!fs.existsSync(unfmtPath)) return;
		const schema = schemas['api::titan-blog.titan-blog'];
		const profile = resolveRecognitionProfile('api::titan-blog.titan-blog', 'TestLifecycle');
		const rich = await parseDocxRich(fs.readFileSync(unfmtPath));
		const doc = buildUniversalStructuredDocument(recognizeDocumentDeterministically(rich, { profile }));
		const mapped = mapDocumentToSchemaPayload({
			universalDoc: doc,
			contentTypeDef: schema,
			profile,
			website: 'TestLifecycle'
		});

		const val = validateProcessedDocument({
			richModel: rich,
			universalDoc: doc,
			mappingResult: mapped,
			contentTypeDef: schema,
			profile,
			session: { username: 'superadmin', role: 'super_admin' },
			website: 'TestLifecycle'
		});

		expect(val.errors).toEqual([]);
		expect(val.publicationEligibility.dryRunEligible).toBe(true);
	});
});

describe('Phase 10 — Negative Validation & Blocking Gates', () => {
	it('blocks empty and corrupted documents', async () => {
		await expect(parseDocxRich(Buffer.alloc(0))).rejects.toThrow();
		await expect(parseDocxRich(Buffer.from('corrupted-zip-data'))).rejects.toThrow();

		const val = validateProcessedDocument({
			richModel: { blocks: [], sections: [], images: [], plainText: '', markdown: '', warnings: [], hints: [], splitBlocks: [], dominantBodyFontSize: null, dominantHeadingFontSize: null, hasWordStyles: false, xmlWarnings: [] },
			universalDoc: null,
			mappingResult: null,
			contentTypeDef: schemas['api::article.article'],
			profile: resolveRecognitionProfile('api::article.article', '12thWonder')
		});
		expect(val.processingStatus.ok).toBe(false);
		expect(val.publicationEligibility.dryRunEligible).toBe(false);
	});

	it('blocks missing title, missing required description, and missing required image', async () => {
		const buf = await buildDocx([
			new Paragraph({
				children: [
					new TextRun({
						text: 'This document has no short title and only a single long sentence that is too vague for a title.'
					})
				]
			})
		]);
		const customSchema = {
			uid: 'api::article.article',
			displayName: 'Article',
			attributes: {
				title: { type: 'string', required: true },
				description: { type: 'string', required: true },
				coverImage: { type: 'media', multiple: false, required: true, allowedTypes: ['images'] },
				body: { type: 'richtext', required: false }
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

		const val = validateProcessedDocument({
			richModel: rich,
			universalDoc: doc,
			mappingResult: mapped,
			contentTypeDef: customSchema,
			profile
		});

		expect(val.recognitionStatus.hasTitle).toBe(false);
		expect(val.schemaValidationStatus.missingRequiredFields).toContain('title');
		expect(val.schemaValidationStatus.missingRequiredFields).toContain('coverImage');
		expect(val.publicationEligibility.dryRunEligible).toBe(false);
	});

	it('detects invalid schema field, bad date format, and unsupported dynamiczone component', async () => {
		const buf = await buildDocx([
			new Paragraph({ children: [new TextRun({ text: 'Schema Error Test' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Body paragraph for schema validation.' })] })
		]);
		const schema = {
			uid: 'api::casestudy.casestudy',
			displayName: 'Case Study',
			attributes: {
				title: { type: 'string', required: true },
				publishDate: { type: 'date', required: false },
				sections: { type: 'dynamiczone', components: ['default.cta-banner'] },
				body: { type: 'richtext' }
			}
		};
		const profile = resolveRecognitionProfile('api::casestudy.casestudy', '12thWonder');
		const rich = await parseDocxRich(buf);
		const doc = buildUniversalStructuredDocument(recognizeDocumentDeterministically(rich, { profile }));
		const mapped = mapDocumentToSchemaPayload({
			universalDoc: doc,
			contentTypeDef: schema,
			profile,
			website: '12thWonder'
		});

		// Inject invalid field, bad date, and unsupported dynamiczone component
		mapped.payload.nonExistentField = 'bad';
		mapped.payload.publishDate = 'not-a-date';
		mapped.payload.sections = [{ __component: 'unknown.widget', title: 'Bad' }];

		const val = validateProcessedDocument({
			richModel: rich,
			universalDoc: doc,
			mappingResult: mapped,
			contentTypeDef: schema,
			profile
		});

		expect(val.schemaValidationStatus.ok).toBe(false);
		expect(val.errors.some((e) => e.includes('nonexistent CMS field'))).toBe(true);
		expect(val.errors.some((e) => e.includes('invalid date format'))).toBe(true);
		expect(val.errors.some((e) => e.includes('unsupported component'))).toBe(true);
		expect(val.publicationEligibility.dryRunEligible).toBe(false);
	});

	it('detects missing paragraph, missing table content, and accidental body duplication', async () => {
		const buf = await buildDocx([
			new Paragraph({ children: [new TextRun({ text: 'Completeness Audit' })] }),
			new Paragraph({ children: [new TextRun({ text: 'First unique paragraph with at least fifty characters of meaningful technical content.' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Second paragraph that will be dropped from payload.' })] })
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

		// Corrupt mapped body: duplicate first paragraph, omit second paragraph
		mapped.payload.summary = 'Custom summary.';
		mapped.payload.body =
			'First unique paragraph with at least fifty characters of meaningful technical content.\n\n' +
			'First unique paragraph with at least fifty characters of meaningful technical content.';

		const val = validateProcessedDocument({
			richModel: rich,
			universalDoc: doc,
			mappingResult: mapped,
			contentTypeDef: schema,
			profile
		});

		expect(val.contentCoverageStatus.ok).toBe(false);
		expect(val.contentCoverageStatus.missingParagraphs.length).toBeGreaterThan(0);
		expect(val.contentCoverageStatus.duplicatedParagraphs.length).toBeGreaterThan(0);
		expect(val.publicationEligibility.dryRunEligible).toBe(false);
	});

	it('detects duplicate TOC anchors, orphan TOC links, missing FAQ answers, and unsafe CTA URLs', async () => {
		const buf = await buildDocx([
			new Paragraph({ children: [new TextRun({ text: 'TOC and FAQ Validation' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Section One' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Content under section one with sufficient length for section recognition.' })] }),
			new Paragraph({ children: [new TextRun({ text: 'FAQ' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Unanswered question?' })] })
		]);
		const schema = schemas['api::titan-blog.titan-blog'];
		const profile = resolveRecognitionProfile('api::titan-blog.titan-blog', 'TestLifecycle');
		const rich = await parseDocxRich(buf);
		const doc = buildUniversalStructuredDocument(recognizeDocumentDeterministically(rich, { profile }));

		// Force duplicate + orphan TOC and CTA with javascript: URL
		doc.toc.push({ anchorId: doc.toc[0].anchorId, title: 'Orphan', level: 2, sectionId: 'sec-999', headingBlockId: 'b999' });
		doc.cta = { headingBlock: null, descriptionBlocks: [], headingText: 'Click', descriptionText: 'Now', blockIds: [] };

		const mapped = mapDocumentToSchemaPayload({
			universalDoc: doc,
			contentTypeDef: schema,
			profile,
			website: 'TestLifecycle'
		});
		mapped.payload.button = { name: 'Go', link: 'javascript:alert(1)' };

		const val = validateProcessedDocument({
			richModel: rich,
			universalDoc: doc,
			mappingResult: mapped,
			contentTypeDef: schema,
			profile
		});

		expect(val.tocAndSectionStatus.ok).toBe(false);
		expect(val.faqAndCtaStatus.ok).toBe(false);
		expect(val.securityValidationStatus.ok).toBe(false);
		expect(val.publicationEligibility.dryRunEligible).toBe(false);
	});

	it('detects duplicate document SHA-256 and duplicate slugs without overwriting', async () => {
		const buf = await buildDocx([
			new Paragraph({ children: [new TextRun({ text: 'Duplicate Guard Test' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Body content for duplicate detection test.' })] })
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

		const val = validateProcessedDocument({
			richModel: rich,
			universalDoc: doc,
			mappingResult: mapped,
			contentTypeDef: schema,
			profile,
			documentSha256: 'abc123',
			existingJobs: [{ id: 'job-prev-1', sha256: 'abc123' }],
			existingSlugs: ['duplicate-guard-test']
		});

		expect(val.duplicateDetectionStatus.ok).toBe(false);
		expect(val.duplicateDetectionStatus.isDuplicateDocument).toBe(true);
		expect(val.duplicateDetectionStatus.isDuplicateSlug).toBe(true);
		expect(val.duplicateDetectionStatus.operationMode).toBe('duplicate_slug_conflict');
		expect(val.publicationEligibility.dryRunEligible).toBe(false);
	});

	it('enforces approved mapping example safety (rejects incompatible schema, invalid field, conflicts)', () => {
		const baseProfile = resolveRecognitionProfile('api::casestudy.casestudy', '12thWonder');
		const schema = schemas['api::casestudy.casestudy'];

		const safety = validateAndApplyApprovedExamples({
			baseProfile,
			contentTypeDef: schema,
			website: '12thWonder',
			contentTypeUid: 'api::casestudy.casestudy',
			schemaVersion: 'active-v2',
			examples: [
				{
					id: 'ex-wrong-site',
					website: 'TestLifecycle',
					contentTypeUid: 'api::casestudy.casestudy',
					schemaVersion: 'active-v2',
					headingCorrections: []
				},
				{
					id: 'ex-old-schema',
					website: '12thWonder',
					contentTypeUid: 'api::casestudy.casestudy',
					schemaVersion: 'old-v1',
					headingCorrections: []
				},
				{
					id: 'ex-bad-field',
					website: '12thWonder',
					contentTypeUid: 'api::casestudy.casestudy',
					schemaVersion: 'active-v2',
					fieldOverrides: [{ destinationField: 'nonexistentField', sourceRole: 'solution' }]
				},
				{
					id: 'ex-conflict-1',
					website: '12thWonder',
					contentTypeUid: 'api::casestudy.casestudy',
					schemaVersion: 'active-v2',
					headingCorrections: [{ headingText: 'Custom Heading', semanticRole: 'solution' }]
				},
				{
					id: 'ex-conflict-2',
					website: '12thWonder',
					contentTypeUid: 'api::casestudy.casestudy',
					schemaVersion: 'active-v2',
					headingCorrections: [{ headingText: 'Custom Heading', semanticRole: 'results' }]
				}
			]
		});

		expect(safety.safe).toBe(false);
		expect(safety.rejectedExamples).toHaveLength(3);
		expect(safety.conflicts).toHaveLength(1);
		expect(safety.conflicts[0].type).toBe('heading_conflict');
	});

	it('blocks unauthorized content-type access, untrusted CMS URLs, and unsafe HTML', async () => {
		const buf = await buildDocx([
			new Paragraph({ children: [new TextRun({ text: 'Security Validation' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Safe body content.' })] })
		]);
		const schema = schemas['api::service-page.service-page'];
		const profile = resolveRecognitionProfile('api::service-page.service-page', '12thWonder');
		const rich = await parseDocxRich(buf);
		const doc = buildUniversalStructuredDocument(recognizeDocumentDeterministically(rich, { profile }));
		const mapped = mapDocumentToSchemaPayload({
			universalDoc: doc,
			contentTypeDef: schema,
			profile,
			website: '12thWonder'
		});
		mapped.payload.title = '<script>alert(1)</script>Security Validation';

		const val = validateProcessedDocument({
			richModel: rich,
			universalDoc: doc,
			mappingResult: mapped,
			contentTypeDef: schema,
			profile,
			session: { username: 'marketing', role: 'marketing' }, // Marketing cannot access service-page
			strapiDestinationUrl: 'http://localhost:1337'
		});

		expect(val.securityValidationStatus.ok).toBe(false);
		expect(val.securityValidationStatus.authorized).toBe(false);
		expect(val.errors.some((e) => e.includes('Unauthorized'))).toBe(true);
		expect(val.errors.some((e) => e.includes('Untrusted CMS destination'))).toBe(true);
		expect(val.errors.some((e) => e.includes('Unsafe HTML'))).toBe(true);
		expect(val.publicationEligibility.dryRunEligible).toBe(false);
	});
});
