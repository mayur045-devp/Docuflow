/**
 * checkpoint2-verify.js
 *
 * Checkpoint 2 — Generalized Model-Free Phase 2 & Phase 3 Verification.
 *
 * Evaluates all 6 authorized content types separately using parseDocxRich(),
 * recognizeDocumentDeterministically(), buildUniversalStructuredDocument(),
 * and evaluateRecognitionAccuracy() (ZERO AI models, ZERO API keys).
 *
 * Usage: node scripts/checkpoint2-verify.js
 */

import fs from 'node:fs';
import path from 'node:path';
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType } from 'docx';
import { parseDocxRich } from '../src/lib/server/document/rich-parser.js';
import { recognizeDocumentDeterministically } from '../src/lib/server/recognition/recognizer.js';
import {
	buildUniversalStructuredDocument,
	toBlogCompatibleView
} from '../src/lib/server/recognition/structured-doc.js';
import { evaluateRecognitionAccuracy } from '../src/lib/server/recognition/accuracy.js';

const ROOT_DOCX = path.resolve('..', 'Tire Testing Lab.docx');
const UNFORMATTED_DOCX = path.resolve('fixtures/docs/tire-testing-lab-unformatted-copy.docx');
const MIXED_BLOG_DOCX = path.resolve('fixtures/docs/blog-unformatted-mixed.docx');

const OUT_P2 = path.resolve('phase-2-semantic-output.json');
const OUT_P2_UNFMT = path.resolve('phase-2-unformatted-semantic-output.json');
const OUT_P3 = path.resolve('phase-3-structured-blog-output.json');
const OUT_P3_UNFMT = path.resolve('phase-3-unformatted-structured-blog-output.json');
const OUT_REPORT = path.resolve('checkpoint2-verification-report.json');

async function buildDocxBuffer(children) {
	const doc = new Document({ sections: [{ properties: {}, children }] });
	return Packer.toBuffer(doc);
}

function stripBuffers(obj) {
	return JSON.parse(
		JSON.stringify(obj, (k, v) => (k === 'buffer' && v?.type === 'Buffer' ? undefined : v))
	);
}

function summarizeDoc(universalDoc, expectedSpec) {
	const accuracy = evaluateRecognitionAccuracy(universalDoc, expectedSpec);
	return {
		contentType: universalDoc.contentType,
		title: universalDoc.metadata.title?.text || null,
		sectionsCount: universalDoc.sections.length,
		tocCount: universalDoc.toc.length,
		specializedSectionRoles: Object.keys(universalDoc.specializedSections),
		faqCount: universalDoc.faq?.items.length || 0,
		ctaHeading: universalDoc.cta?.headingText || null,
		tableCount: universalDoc.tables.length,
		bulletItemCount: universalDoc.lists.reduce((s, l) => s + l.items.length, 0),
		validationStatus: universalDoc.validationStatus,
		coverage: universalDoc.coverage,
		processing: universalDoc.processing,
		accuracy
	};
}

async function runPipeline(buffer, contentTypeUid, website) {
	const t0 = Date.now();
	const rich = await parseDocxRich(buffer);
	const rec = recognizeDocumentDeterministically(rich, { contentTypeUid, website });
	const doc = buildUniversalStructuredDocument(rec, { embeddedImages: rich.images });
	return { rich, rec, doc, totalMs: Date.now() - t0 };
}

const TIRE_EXPECTED = {
	title: 'Tire Testing Lab Data Management',
	headings: [
		'The compound engineer wants the failure story',
		'The vehicle dynamics engineer wants the conditions behind the curve',
		'The homologation manager wants one number that matches everywhere',
		'The lab manager wants to know which machine, which reference and when',
		'One record that answers all 4',
		'The record outlasts the tire'
	],
	sectionAssociations: [
		{ heading: 'The compound engineer wants the failure story', mustContain: ['FMVSS 139'], minBlocks: 5 },
		{ heading: 'The vehicle dynamics engineer wants the conditions behind the curve', mustContain: ['Force and moment'], minBlocks: 4 },
		{ heading: 'The homologation manager wants one number that matches everywhere', mustContain: ['Euro 7'], minBlocks: 4 },
		{ heading: 'The lab manager wants to know which machine, which reference and when', mustContain: ['SRTT'], minBlocks: 3 },
		{ heading: 'One record that answers all 4', mustContain: ['Put the 4 questions', 'Who is asking'], minBlocks: 3 },
		{ heading: 'The record outlasts the tire', mustContain: ['skip behind the lab'], minBlocks: 2 }
	],
	faqPairs: [
		{ question: 'What tests are included in tire testing?', answerIncludes: 'FMVSS 139' },
		{ question: 'What is a Standard Reference Test Tire?', answerIncludes: 'SRTT' },
		{ question: 'When do Euro 7 tire abrasion limits apply?', answerIncludes: '1 July 2028' }
	],
	cta: { heading: 'Ready to Make Every Tire Result Traceable?', descriptionIncludes: 'TITAN' },
	expectedTables: 1,
	expectedBulletItems: 9
};

async function main() {
	// 1. TestLifecycle Titan Blog — Real Company Document (Formatted)
	const titanBlogOrig = await runPipeline(
		fs.readFileSync(ROOT_DOCX),
		'api::titan-blog.titan-blog',
		'TestLifecycle'
	);
	fs.writeFileSync(OUT_P2, JSON.stringify(stripBuffers(titanBlogOrig.rec), null, 2), 'utf8');
	fs.writeFileSync(
		OUT_P3,
		JSON.stringify(stripBuffers(toBlogCompatibleView(titanBlogOrig.doc)), null, 2),
		'utf8'
	);

	// 2. TestLifecycle Titan Blog — Completely Unformatted Copy
	const titanBlogUnfmt = await runPipeline(
		fs.readFileSync(UNFORMATTED_DOCX),
		'api::titan-blog.titan-blog',
		'TestLifecycle'
	);
	fs.writeFileSync(OUT_P2_UNFMT, JSON.stringify(stripBuffers(titanBlogUnfmt.rec), null, 2), 'utf8');
	fs.writeFileSync(
		OUT_P3_UNFMT,
		JSON.stringify(stripBuffers(toBlogCompatibleView(titanBlogUnfmt.doc)), null, 2),
		'utf8'
	);

	// 3. 12thWonder Blog — Synthetic Mixed Styles
	const blogRes = await runPipeline(
		fs.readFileSync(MIXED_BLOG_DOCX),
		'api::blog.blog',
		'12thWonder'
	);

	// 4. 12thWonder Article — Synthetic Unformatted
	const articleBuf = await buildDocxBuffer([
		new Paragraph({ children: [new TextRun({ text: 'Deterministic Pipelines for Regulated Labs' })] }),
		new Paragraph({ children: [new TextRun({ text: 'By Marcus Vance' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Regulated laboratories require repeatable document ingestion.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Why Auditability Matters' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Every critical claim must map back to an immutable source block.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Conclusion' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Deterministic extraction delivers predictable publishing.' })] })
	]);
	const articleRes = await runPipeline(articleBuf, 'api::article.article', '12thWonder');

	// 5. 12thWonder Case Study — Synthetic Unformatted
	const csBuf = await buildDocxBuffer([
		new Paragraph({ children: [new TextRun({ text: 'EV Powertrain Telemetry Modernization' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Client Overview' })] }),
		new Paragraph({ children: [new TextRun({ text: 'A Tier-1 automotive supplier operating four test facilities needed unified telemetry.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Business Challenges' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Test logs were siloed across proprietary bench software.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Solution' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Deployed automated ingestion with traceable asset IDs.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Results' })] }),
		new Table({
			width: { size: 100, type: WidthType.PERCENTAGE },
			rows: [
				new TableRow({
					children: [
						new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Metric' })] })] }),
						new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Value' })] })] })
					]
				}),
				new TableRow({
					children: [
						new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Turnaround' })] })] }),
						new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: '65% faster' })] })] })
					]
				})
			]
		})
	]);
	const csRes = await runPipeline(csBuf, 'api::casestudy.casestudy', '12thWonder');

	// 6. TestLifecycle Titan Case Study — Synthetic Unformatted
	const titanCsBuf = await buildDocxBuffer([
		new Paragraph({ children: [new TextRun({ text: 'High-Voltage Battery Lab Traceability' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Client Overview' })] }),
		new Paragraph({ children: [new TextRun({ text: 'A European EV battery test house operating 18 thermal chambers.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Business Challenges' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Manual spreadsheet exports delayed UN 38.3 certification.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Implementation' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Automated chamber telemetry linked directly to test requests.' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Results' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Certification cycle time dropped by 42%.' })] })
	]);
	const titanCsRes = await runPipeline(
		titanCsBuf,
		'api::titan-case-study.titan-case-study',
		'TestLifecycle'
	);

	// 7. TestLifecycle Titan News & Events — Synthetic Unformatted
	const newsBuf = await buildDocxBuffer([
		new Paragraph({ children: [new TextRun({ text: 'Annual Battery Testing Summit 2026' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Event Date: October 14, 2026' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Venue: Hall B, Innovation Center' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Location: Detroit, Michigan' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Event Highlights' })] }),
		new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: 'Live thermal runaway telemetry demo' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Speakers' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Dr. Elena Rostova, Chief Test Architect' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Registration Details' })] }),
		new Paragraph({ children: [new TextRun({ text: 'Register online prior to September 30.' })] })
	]);
	const newsRes = await runPipeline(
		newsBuf,
		'api::titan-news-and-event.titan-news-and-event',
		'TestLifecycle'
	);

	const origSummary = summarizeDoc(titanBlogOrig.doc, TIRE_EXPECTED);
	const unfmtSummary = summarizeDoc(titanBlogUnfmt.doc, TIRE_EXPECTED);

	const report = {
		verifiedAt: new Date().toISOString(),
		engineMode: 'deterministic-model-free',
		aiModelUsed: 'none',
		formattedVsUnformattedComparison: {
			titleMatchBoth: origSummary.title === unfmtSummary.title,
			formattedSections: origSummary.sectionsCount,
			unformattedSections: unfmtSummary.sectionsCount,
			formattedHeadingF1: origSummary.accuracy.headingF1,
			unformattedHeadingF1: unfmtSummary.accuracy.headingF1,
			formattedOverallAccuracy: origSummary.accuracy.overallAccuracy,
			unformattedOverallAccuracy: unfmtSummary.accuracy.overallAccuracy
		},
		results: {
			titanBlogRealFormatted: {
				sourceKind: 'real-company-document',
				file: 'Tire Testing Lab.docx',
				durationMs: titanBlogOrig.totalMs,
				...origSummary
			},
			titanBlogRealUnformattedCopy: {
				sourceKind: 'real-company-document-unformatted-copy',
				file: 'tire-testing-lab-unformatted-copy.docx',
				durationMs: titanBlogUnfmt.totalMs,
				...unfmtSummary
			},
			twelfthWonderBlog: {
				sourceKind: 'synthetic-fixture',
				file: 'blog-unformatted-mixed.docx',
				durationMs: blogRes.totalMs,
				...summarizeDoc(blogRes.doc, {
					title: 'Smart Data Platform Overview',
					headings: ['Architecture Components', 'INTEGRATION CAPABILITIES', 'Security and Compliance'],
					cta: null
				})
			},
			twelfthWonderArticle: {
				sourceKind: 'synthetic-fixture',
				durationMs: articleRes.totalMs,
				...summarizeDoc(articleRes.doc, {
					title: 'Deterministic Pipelines for Regulated Labs',
					headings: ['Why Auditability Matters'],
					cta: null
				})
			},
			twelfthWonderCaseStudy: {
				sourceKind: 'synthetic-fixture',
				durationMs: csRes.totalMs,
				...summarizeDoc(csRes.doc, {
					title: 'EV Powertrain Telemetry Modernization',
					headings: ['Client Overview', 'Business Challenges', 'Solution', 'Results'],
					specializedRoles: ['client_overview', 'business_challenges', 'solution', 'results'],
					cta: null,
					expectedTables: 1
				})
			},
			titanCaseStudy: {
				sourceKind: 'synthetic-fixture',
				durationMs: titanCsRes.totalMs,
				...summarizeDoc(titanCsRes.doc, {
					title: 'High-Voltage Battery Lab Traceability',
					headings: ['Client Overview', 'Business Challenges', 'Implementation', 'Results'],
					specializedRoles: ['client_overview', 'business_challenges', 'implementation', 'results'],
					cta: null
				})
			},
			titanNewsAndEvents: {
				sourceKind: 'synthetic-fixture',
				durationMs: newsRes.totalMs,
				...summarizeDoc(newsRes.doc, {
					title: 'Annual Battery Testing Summit 2026',
					headings: ['Event Highlights', 'Speakers', 'Registration Details'],
					specializedRoles: ['event_highlights', 'speakers', 'registration_details'],
					cta: null,
					expectedBulletItems: 1
				})
			}
		},
		missingRealCompanySamples: [
			'12thWonder Blog (.docx)',
			'12thWonder Article (.docx)',
			'12thWonder Case Study (.docx)',
			'TestLifecycle Titan Case Study (.docx)',
			'TestLifecycle Titan News & Events (.docx)'
		]
	};

	fs.writeFileSync(OUT_REPORT, JSON.stringify(report, null, 2), 'utf8');
	console.log(`Checkpoint 2 report written to: ${OUT_REPORT}`);
	for (const [key, val] of Object.entries(report.results)) {
		console.log(
			`  - ${key} (${val.sourceKind}): ${val.durationMs}ms | overallAcc=${val.accuracy.overallAccuracy} | headingF1=${val.accuracy.headingF1} | fp=${val.accuracy.falsePositives.headings.length} | fn=${val.accuracy.falseNegatives.headings.length} | amb=${val.accuracy.ambiguities.count}`
		);
	}
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
