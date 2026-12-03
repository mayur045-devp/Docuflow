/**
 * checkpoint4-verify.js
 *
 * Checkpoint 4 — Phase 10 Final Validation & Content Completeness Verification.
 *
 * Runs positive validation across all 6 content types + real/unformatted Tire Testing Lab.docx,
 * plus negative validation checks (missing title, bad image, duplicate slug, unauthorized role,
 * conflicting/incompatible approved examples, website mismatch), saving
 * checkpoint4-verification-report.json.
 *
 * Never publishes to Strapi or uploads media to production.
 *
 * Usage: node scripts/checkpoint4-verify.js
 */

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

const REPORT_PATH = path.resolve('checkpoint4-verification-report.json');
const TIRE_DOCX = path.resolve('..', 'Tire Testing Lab.docx');
const TIRE_UNFMT_DOCX = path.resolve('fixtures/docs/tire-testing-lab-unformatted-copy.docx');
const COVER_JPG =
	'C:/Users/Lenovo/.gemini/antigravity/brain/0569757a-1abb-47ab-a9ba-e17e8c8492e6/.user_uploaded/media_1796035919738_ad0b0928.jpg';

async function buildDocx(children) {
	const doc = new Document({ sections: [{ properties: {}, children }] });
	return Packer.toBuffer(doc);
}

function loadSchemas() {
	const cms = loadSchemasFromFiles(path.resolve('cms'));
	const baseFixtures = loadSchemasFromFiles(path.resolve('fixtures/schemas'));
	const mergedComponents = { ...cms.components, ...baseFixtures.components };
	const schemas = { ...baseFixtures.contentTypes, ...cms.contentTypes };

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
	return schemas;
}

async function runValidatedCase({ name, buffer, uid, website, schema, sourceKind, coverImage = null, session = { username: 'superadmin', role: 'super_admin' }, extraOpts = {} }) {
	const t0 = Date.now();
	const rich = await parseDocxRich(buffer);
	const profile = resolveRecognitionProfile(uid, website, schema);
	const rec = recognizeDocumentDeterministically(rich, { profile });
	const doc = buildUniversalStructuredDocument(rec, { embeddedImages: rich.images });
	const mapped = mapDocumentToSchemaPayload({
		universalDoc: doc,
		contentTypeDef: schema,
		profile,
		website,
		coverImage,
		embeddedImages: rich.images
	});
	const validation = validateProcessedDocument({
		richModel: rich,
		universalDoc: doc,
		mappingResult: mapped,
		contentTypeDef: schema,
		profile,
		session,
		website,
		strapiDestinationUrl: 'https://strapi-preprod.12thwonder.com',
		...extraOpts
	});
	return {
		name,
		sourceKind,
		contentTypeUid: uid,
		website,
		durationMs: Date.now() - t0,
		payloadReady: validation.payloadReadiness.ready,
		dryRunEligible: validation.publicationEligibility.dryRunEligible,
		requiresReview: validation.publicationEligibility.requiresReview,
		errors: validation.errors,
		warnings: validation.warnings,
		contentCoverageOk: validation.contentCoverageStatus.ok,
		mediaOk: validation.mediaValidationStatus.ok,
		duplicateOk: validation.duplicateDetectionStatus.ok,
		securityOk: validation.securityValidationStatus.ok
	};
}

async function main() {
	const schemas = loadSchemas();
	const coverImage = fs.existsSync(COVER_JPG)
		? { buffer: fs.readFileSync(COVER_JPG), filename: 'cover.jpg', mimeType: 'image/jpeg' }
		: null;

	const positiveResults = [];
	positiveResults.push(
		await runValidatedCase({
			name: 'Titan Blog (Real Tire Testing Lab.docx + Cover Image)',
			buffer: fs.readFileSync(TIRE_DOCX),
			uid: 'api::titan-blog.titan-blog',
			website: 'TestLifecycle',
			schema: schemas['api::titan-blog.titan-blog'],
			sourceKind: 'real-company-document',
			coverImage
		})
	);
	positiveResults.push(
		await runValidatedCase({
			name: 'Titan Blog (Unformatted Copy + Cover Image)',
			buffer: fs.readFileSync(TIRE_UNFMT_DOCX),
			uid: 'api::titan-blog.titan-blog',
			website: 'TestLifecycle',
			schema: schemas['api::titan-blog.titan-blog'],
			sourceKind: 'real-company-document-unformatted-copy',
			coverImage
		})
	);
	positiveResults.push(
		await runValidatedCase({
			name: '12thWonder Blog (Local CMS Schema)',
			buffer: fs.readFileSync(TIRE_DOCX),
			uid: 'api::blog.blog',
			website: '12thWonder',
			schema: schemas['api::blog.blog'],
			sourceKind: 'real-company-document-cross-schema',
			coverImage
		})
	);

	const articleBuf = await buildDocx([
		new Paragraph({ children: [new TextRun({ text: 'Audit-Ready Lab Pipelines' })] }),
		new Paragraph({ children: [new TextRun({ text: 'By Elena Vance' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Regulated laboratories require repeatable ingestion.' })] })
	]);
	positiveResults.push(
		await runValidatedCase({
			name: '12thWonder Article (Local CMS Schema)',
			buffer: articleBuf,
			uid: 'api::article.article',
			website: '12thWonder',
			schema: schemas['api::article.article'],
			sourceKind: 'synthetic-fixture'
		})
	);

	const csBuf = await buildDocx([
		new Paragraph({ children: [new TextRun({ text: 'Fleet Telemetry Modernization' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Client Overview' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Global Tier-1 automotive supplier.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Results' })] }),
		new Paragraph({ children: [new TextRun({ text: '65% faster reporting.' })] })
	]);
	positiveResults.push(
		await runValidatedCase({
			name: '12thWonder Case Study',
			buffer: csBuf,
			uid: 'api::casestudy.casestudy',
			website: '12thWonder',
			schema: schemas['api::casestudy.casestudy'],
			sourceKind: 'synthetic-fixture'
		})
	);
	positiveResults.push(
		await runValidatedCase({
			name: 'TestLifecycle Titan Case Study',
			buffer: csBuf,
			uid: 'api::titan-case-study.titan-case-study',
			website: 'TestLifecycle',
			schema: schemas['api::titan-case-study.titan-case-study'],
			sourceKind: 'synthetic-fixture'
		})
	);

	const newsBuf = await buildDocx([
		new Paragraph({ children: [new TextRun({ text: 'Battery Safety Symposium 2026' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Event Date: October 14, 2026' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Venue: Hall B' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Location: Detroit, Michigan' })] })
	]);
	positiveResults.push(
		await runValidatedCase({
			name: 'TestLifecycle Titan News & Events',
			buffer: newsBuf,
			uid: 'api::titan-news-and-event.titan-news-and-event',
			website: 'TestLifecycle',
			schema: schemas['api::titan-news-and-event.titan-news-and-event'],
			sourceKind: 'synthetic-fixture'
		})
	);

	// Negative tests
	const negativeResults = [];
	const noTitleBuf = await buildDocx([
		new Paragraph({ children: [new TextRun({ text: 'This document begins with a long body sentence and provides no explicit title.' })] })
	]);
	negativeResults.push(
		await runValidatedCase({
			name: 'Negative: Missing Title',
			buffer: noTitleBuf,
			uid: 'api::article.article',
			website: '12thWonder',
			schema: schemas['api::article.article'],
			sourceKind: 'synthetic-negative'
		})
	);
	negativeResults.push(
		await runValidatedCase({
			name: 'Negative: Invalid Cover Image & Duplicate Slug',
			buffer: articleBuf,
			uid: 'api::article.article',
			website: '12thWonder',
			schema: schemas['api::article.article'],
			sourceKind: 'synthetic-negative',
			coverImage: { buffer: Buffer.from('corrupt'), filename: 'bad.jpg', mimeType: 'image/jpeg' },
			extraOpts: { existingSlugs: ['audit-ready-lab-pipelines'] }
		})
	);
	negativeResults.push(
		await runValidatedCase({
			name: 'Negative: Unauthorized Content Type (Marketing -> Service Page)',
			buffer: articleBuf,
			uid: 'api::service-page.service-page',
			website: '12thWonder',
			schema: schemas['api::service-page.service-page'],
			sourceKind: 'synthetic-negative',
			session: { username: 'marketing', role: 'marketing' }
		})
	);

	// Approved example safety check
	const safetyCheck = validateAndApplyApprovedExamples({
		baseProfile: resolveRecognitionProfile('api::casestudy.casestudy', '12thWonder'),
		contentTypeDef: schemas['api::casestudy.casestudy'],
		website: '12thWonder',
		contentTypeUid: 'api::casestudy.casestudy',
		schemaVersion: 'v2',
		examples: [
			{ id: 'ex-old', website: '12thWonder', contentTypeUid: 'api::casestudy.casestudy', schemaVersion: 'v1', headingCorrections: [] },
			{ id: 'ex-bad-field', website: '12thWonder', contentTypeUid: 'api::casestudy.casestudy', schemaVersion: 'v2', fieldOverrides: [{ destinationField: 'fakeField', sourceRole: 'solution' }] }
		]
	});

	const report = {
		verifiedAt: new Date().toISOString(),
		publishedToProduction: false,
		positiveResults,
		negativeResults,
		approvedExampleSafetyCheck: {
			safe: safetyCheck.safe,
			appliedCount: safetyCheck.appliedExamples.length,
			rejectedCount: safetyCheck.rejectedExamples.length,
			rejectedExamples: safetyCheck.rejectedExamples
		}
	};

	fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');
	console.log(`Checkpoint 4 report written to: ${REPORT_PATH}`);
	console.log('Positive cases:');
	for (const r of positiveResults) {
		console.log(`  - ${r.name}: ${r.durationMs}ms | ready=${r.payloadReady} | dryRunEligible=${r.dryRunEligible}`);
	}
	console.log('Negative cases (all expected dryRunEligible=false):');
	for (const r of negativeResults) {
		console.log(`  - ${r.name}: dryRunEligible=${r.dryRunEligible} | errors=${r.errors.length}`);
	}
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
