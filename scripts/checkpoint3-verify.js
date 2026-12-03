/**
 * checkpoint3-verify.js
 *
 * Checkpoint 3 — Phase 4 through Phase 8 Verification Script.
 *
 * Generates inspectable payload previews, field mapping reports, metadata provenance,
 * dry-run media upload plans, validation results, and source coverage reports for
 * all 6 authorized content types + formatted/unformatted Tire Testing Lab.docx.
 *
 * Never publishes to Strapi or uploads media to production.
 *
 * Usage: node scripts/checkpoint3-verify.js
 */

import fs from 'node:fs';
import path from 'node:path';
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType } from 'docx';
import { loadSchemasFromFiles } from '../src/lib/server/schema/loader-files.js';
import { normalizeContentType } from '../src/lib/server/schema/normalize.js';
import { parseDocxRich } from '../src/lib/server/document/rich-parser.js';
import { resolveRecognitionProfile } from '../src/lib/server/recognition/profiles.js';
import { recognizeDocumentDeterministically } from '../src/lib/server/recognition/recognizer.js';
import { buildUniversalStructuredDocument } from '../src/lib/server/recognition/structured-doc.js';
import { mapDocumentToSchemaPayload } from '../src/lib/server/recognition/schema-mapper.js';

const OUT_DIR = path.resolve('checkpoint3-outputs');
const REPORT_PATH = path.resolve('checkpoint3-verification-report.json');
const TIRE_DOCX = path.resolve('..', 'Tire Testing Lab.docx');
const TIRE_UNFMT_DOCX = path.resolve('fixtures/docs/tire-testing-lab-unformatted-copy.docx');
const COVER_JPG =
	'C:/Users/Lenovo/.gemini/antigravity/brain/0569757a-1abb-47ab-a9ba-e17e8c8492e6/.user_uploaded/media_1796035919738_ad0b0928.jpg';

async function buildDocx(children) {
	const doc = new Document({ sections: [{ properties: {}, children }] });
	return Packer.toBuffer(doc);
}

function loadAllCheckpointSchemas() {
	const cms = loadSchemasFromFiles(path.resolve('cms'));
	const baseFixtures = loadSchemasFromFiles(path.resolve('fixtures/schemas'));
	const mergedComponents = { ...cms.components, ...baseFixtures.components };

	const schemas = {
		...baseFixtures.contentTypes,
		...cms.contentTypes
	};

	const schemaSources = {
		'api::blog.blog': 'verified-local-cms (cms/src/api/blog/content-types/blog/schema.json)',
		'api::article.article': 'verified-local-cms (cms/src/api/article/content-types/article/schema.json)'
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
				schemaSources[uid] = `test-only-fixture (fixtures/schemas/test-only/content-types/${folder}/schema.json) — pre-prod Strapi unreachable`;
			}
		}
	}

	return { schemas, schemaSources };
}

async function runCase({ name, outputFile, buffer, contentTypeUid, website, schema, schemaSource, sourceKind, coverImage = null }) {
	const t0 = Date.now();
	const rich = await parseDocxRich(buffer);
	const profile = resolveRecognitionProfile(contentTypeUid, website, schema);
	const rec = recognizeDocumentDeterministically(rich, { profile });
	const universalDoc = buildUniversalStructuredDocument(rec, { embeddedImages: rich.images });
	const mapped = mapDocumentToSchemaPayload({
		universalDoc,
		contentTypeDef: schema,
		profile,
		website,
		coverImage,
		embeddedImages: rich.images
	});
	const durationMs = Date.now() - t0;

	const artifact = {
		caseName: name,
		sourceKind,
		schemaSource,
		durationMs,
		...mapped
	};

	fs.writeFileSync(path.join(OUT_DIR, outputFile), JSON.stringify(artifact, null, 2), 'utf8');

	return {
		caseName: name,
		outputFile: `checkpoint3-outputs/${outputFile}`,
		sourceKind,
		schemaSource,
		durationMs,
		payloadFieldsMapped: Object.keys(mapped.payload).filter((k) => mapped.payload[k] !== null && (!Array.isArray(mapped.payload[k]) || mapped.payload[k].length > 0)).length,
		unresolvedFieldsCount: mapped.unresolvedFields.length,
		unresolvedRequiredFields: mapped.validation.missingRequiredFields,
		mediaPlanValid: mapped.mediaPlan.coverImagePlan ? mapped.mediaPlan.coverImagePlan.valid : null,
		coverageComplete: mapped.coverage.isComplete,
		eligibility: mapped.eligibility
	};
}

async function main() {
	fs.mkdirSync(OUT_DIR, { recursive: true });
	const { schemas, schemaSources } = loadAllCheckpointSchemas();

	const coverImage = fs.existsSync(COVER_JPG)
		? {
				buffer: fs.readFileSync(COVER_JPG),
				filename: 'The Missing Link in Tire Testing.Data Traceability..jpg',
				mimeType: 'image/jpeg'
			}
		: null;

	const cases = [];

	// 1. Real Tire Testing Lab.docx -> Titan Blog (TestLifecycle)
	cases.push(
		await runCase({
			name: 'TestLifecycle Titan Blog (Formatted Real Doc)',
			outputFile: 'titan-blog-real-formatted.json',
			buffer: fs.readFileSync(TIRE_DOCX),
			contentTypeUid: 'api::titan-blog.titan-blog',
			website: 'TestLifecycle',
			schema: schemas['api::titan-blog.titan-blog'],
			schemaSource: schemaSources['api::titan-blog.titan-blog'],
			sourceKind: 'real-company-document',
			coverImage
		})
	);

	// 2. Unformatted Tire Testing Lab copy -> Titan Blog (TestLifecycle)
	cases.push(
		await runCase({
			name: 'TestLifecycle Titan Blog (Unformatted Copy)',
			outputFile: 'titan-blog-real-unformatted.json',
			buffer: fs.readFileSync(TIRE_UNFMT_DOCX),
			contentTypeUid: 'api::titan-blog.titan-blog',
			website: 'TestLifecycle',
			schema: schemas['api::titan-blog.titan-blog'],
			schemaSource: schemaSources['api::titan-blog.titan-blog'],
			sourceKind: 'real-company-document-unformatted-copy',
			coverImage
		})
	);

	// 3. 12thWonder Blog (using real local cms blog schema)
	cases.push(
		await runCase({
			name: '12thWonder Blog (Local CMS Schema)',
			outputFile: '12thwonder-blog.json',
			buffer: fs.readFileSync(TIRE_DOCX),
			contentTypeUid: 'api::blog.blog',
			website: '12thWonder',
			schema: schemas['api::blog.blog'],
			schemaSource: schemaSources['api::blog.blog'],
			sourceKind: 'real-company-document-cross-schema',
			coverImage
		})
	);

	// 4. 12thWonder Article (using real local cms article schema)
	const articleBuf = await buildDocx([
		new Paragraph({ children: [new TextRun({ text: 'Deterministic Pipelines for Regulated Labs' })] }),
		new Paragraph({ children: [new TextRun({ text: 'By Marcus Vance' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Regulated laboratories require repeatable document ingestion.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Why Auditability Matters' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Every critical claim must map back to an immutable source block.' })] })
	]);
	cases.push(
		await runCase({
			name: '12thWonder Article (Local CMS Schema)',
			outputFile: '12thwonder-article.json',
			buffer: articleBuf,
			contentTypeUid: 'api::article.article',
			website: '12thWonder',
			schema: schemas['api::article.article'],
			schemaSource: schemaSources['api::article.article'],
			sourceKind: 'synthetic-fixture'
		})
	);

	// 5. 12thWonder Case Study
	const csBuf = await buildDocx([
		new Paragraph({ children: [new TextRun({ text: 'EV Powertrain Telemetry Modernization' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Client Overview' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Tier-1 automotive supplier.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Business Challenges' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Siloed bench logs.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Solution' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Unified ingestion pipeline.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Results' })] }),
		new Table({
			width: { size: 100, type: WidthType.PERCENTAGE },
			rows: [
				new TableRow({ children: [new TableCell({ children: [new Paragraph('Metric')] }), new TableCell({ children: [new Paragraph('Value')] })] }),
				new TableRow({ children: [new TableCell({ children: [new Paragraph('Turnaround')] }), new TableCell({ children: [new Paragraph('65% faster')] })] })
			]
		})
	]);
	cases.push(
		await runCase({
			name: '12thWonder Case Study',
			outputFile: '12thwonder-casestudy.json',
			buffer: csBuf,
			contentTypeUid: 'api::casestudy.casestudy',
			website: '12thWonder',
			schema: schemas['api::casestudy.casestudy'],
			schemaSource: schemaSources['api::casestudy.casestudy'],
			sourceKind: 'synthetic-fixture'
		})
	);

	// 6. TestLifecycle Titan Case Study
	const titanCsBuf = await buildDocx([
		new Paragraph({ children: [new TextRun({ text: 'High-Voltage Battery Lab Traceability' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Client Overview' })] }),
		new Paragraph({ children: [new TextRun({ text: 'European EV battery test house.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Business Challenges' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Manual spreadsheet exports.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Implementation' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Automated chamber telemetry.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Results' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Certification time dropped 42%.' })] })
	]);
	cases.push(
		await runCase({
			name: 'TestLifecycle Titan Case Study',
			outputFile: 'titan-case-study.json',
			buffer: titanCsBuf,
			contentTypeUid: 'api::titan-case-study.titan-case-study',
			website: 'TestLifecycle',
			schema: schemas['api::titan-case-study.titan-case-study'],
			schemaSource: schemaSources['api::titan-case-study.titan-case-study'],
			sourceKind: 'synthetic-fixture'
		})
	);

	// 7. TestLifecycle Titan News & Events
	const newsBuf = await buildDocx([
		new Paragraph({ children: [new TextRun({ text: 'Annual Battery Testing Summit 2026' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Event Date: October 14, 2026' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Venue: Hall B, Innovation Center' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Location: Detroit, Michigan' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Event Highlights' })] }),
		new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: 'Live thermal runaway telemetry demo' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Speakers' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Dr. Elena Rostova' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Registration Details' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Register online prior to September 30.' })] })
	]);
	cases.push(
		await runCase({
			name: 'TestLifecycle Titan News & Events',
			outputFile: 'titan-news-and-event.json',
			buffer: newsBuf,
			contentTypeUid: 'api::titan-news-and-event.titan-news-and-event',
			website: 'TestLifecycle',
			schema: schemas['api::titan-news-and-event.titan-news-and-event'],
			schemaSource: schemaSources['api::titan-news-and-event.titan-news-and-event'],
			sourceKind: 'synthetic-fixture'
		})
	);

	const report = {
		verifiedAt: new Date().toISOString(),
		engineMode: 'deterministic-model-free',
		aiModelUsed: 'none',
		dryRunOnly: true,
		liveStrapiBlocker:
			'Pre-production Strapi (https://strapi-preprod.12thwonder.com) is unreachable from this offline environment (fetch failed); verified local cms/ schemas were used for Blog & Article, and clearly-labeled test-only fixture schemas were used for Case Study, Titan Blog, Titan Case Study, and Titan News & Events.',
		cases
	};

	fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');
	console.log(`Checkpoint 3 report written to: ${REPORT_PATH}`);
	for (const c of cases) {
		console.log(
			`  - ${c.caseName}: ${c.durationMs}ms | mappedFields=${c.payloadFieldsMapped} | valid=${c.eligibility.payloadReady} | autoPublish=${c.eligibility.finalPublicationEligible} | coverage=${c.coverageComplete}`
		);
	}
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
