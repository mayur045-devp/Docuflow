/**
 * universal-recognition.test.js
 *
 * Automated tests for the generalized, model-free Phase 2 & Phase 3 engine:
 * - Configurable profiles for all 6 authorized content types + dynamic schema fallback
 * - Real Tire Testing Lab.docx & unformatted copy verification (no AI / no API key)
 * - Generic synthetic unformatted fixtures for Case Study, Article, News & Events
 * - Edge cases: missing title, ambiguous title, bold body text, rhetorical questions,
 *   nested subheadings, multiple tables/lists, multiple embedded images
 */

import { describe, it, expect } from 'vitest';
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
	ExternalHyperlink,
	ImageRun
} from 'docx';
import { parseDocxRich } from '../src/lib/server/document/rich-parser.js';
import {
	CONTENT_TYPE_PROFILES,
	resolveRecognitionProfile,
	auditSchemaAgainstProfile
} from '../src/lib/server/recognition/profiles.js';
import { recognizeDocumentDeterministically } from '../src/lib/server/recognition/recognizer.js';
import {
	buildUniversalStructuredDocument,
	toBlogCompatibleView
} from '../src/lib/server/recognition/structured-doc.js';
import { evaluateRecognitionAccuracy } from '../src/lib/server/recognition/accuracy.js';

async function buildDocx(children) {
	const doc = new Document({ sections: [{ properties: {}, children }] });
	return Packer.toBuffer(doc);
}

describe('Configurable Content-Type Profiles & Dynamic Schema Audit', () => {
	it('provides profiles for all 6 authorized 12thWonder & TestLifecycle content types', () => {
		const uids = CONTENT_TYPE_PROFILES.map((p) => p.contentTypeUid);
		expect(uids).toContain('api::blog.blog');
		expect(uids).toContain('api::article.article');
		expect(uids).toContain('api::casestudy.casestudy');
		expect(uids).toContain('api::titan-blog.titan-blog');
		expect(uids).toContain('api::titan-case-study.titan-case-study');
		expect(uids).toContain('api::titan-news-and-event.titan-news-and-event');
	});

	it('resolves dynamic fallback profile for newly discovered Strapi content types', () => {
		const profile = resolveRecognitionProfile('api::whitepaper.whitepaper', '12thWonder', {
			displayName: 'Whitepaper',
			attributes: {
				title: { type: 'string', required: true },
				tocItems: { type: 'component' }
			}
		});
		expect(profile.isDynamicFallback).toBe(true);
		expect(profile.tocEnabled).toBe(true);
		expect(profile.displayName).toBe('Whitepaper');
	});

	it('flags unconfigured custom Strapi fields for administrator configuration', () => {
		const profile = resolveRecognitionProfile('api::blog.blog', '12thWonder');
		const audit = auditSchemaAgainstProfile(
			{
				attributes: {
					title: { type: 'string', required: true },
					content: { type: 'richtext', required: true },
					internalCampaignCode: { type: 'string', required: true }
				}
			},
			profile
		);
		expect(audit.mappedFields).toEqual(['title', 'content']);
		expect(audit.unconfiguredFields).toHaveLength(1);
		expect(audit.unconfiguredFields[0].field).toBe('internalCampaignCode');
		expect(audit.unconfiguredFields[0].required).toBe(true);
	});
});

describe('Model-Free Recognition — Real Tire Testing Lab.docx & Unformatted Copy', () => {
	const origPath = path.resolve('..', 'Tire Testing Lab.docx');
	const unfmtPath = path.resolve('fixtures/docs/tire-testing-lab-unformatted-copy.docx');

	it('recognizes original Tire Testing Lab.docx accurately without AI', async () => {
		if (!fs.existsSync(origPath)) return;
		const rich = await parseDocxRich(fs.readFileSync(origPath));
		const rec = recognizeDocumentDeterministically(rich, {
			contentTypeUid: 'api::titan-blog.titan-blog',
			website: 'TestLifecycle'
		});
		const doc = buildUniversalStructuredDocument(rec, { embeddedImages: rich.images });

		expect(rec.mode).toBe('deterministic-model-free');
		expect(doc.metadata.title?.text).toBe('Tire Testing Lab Data Management');
		expect(doc.introduction.blocks.length).toBeGreaterThanOrEqual(4);
		expect(doc.toc.map((t) => t.title)).toEqual([
			'The compound engineer wants the failure story',
			'The vehicle dynamics engineer wants the conditions behind the curve',
			'The homologation manager wants one number that matches everywhere',
			'The lab manager wants to know which machine, which reference and when',
			'One record that answers all 4',
			'The record outlasts the tire'
		]);
		expect(doc.faq?.items).toHaveLength(3);
		expect(doc.faq?.items.map((i) => i.question)).toEqual([
			'What tests are included in tire testing?',
			'What is a Standard Reference Test Tire?',
			'When do Euro 7 tire abrasion limits apply?'
		]);
		expect(doc.cta?.headingText).toBe('Ready to Make Every Tire Result Traceable?');
		expect(doc.cta?.descriptionText).toContain('TITAN');
		expect(doc.tables).toHaveLength(1);
		expect(doc.tables[0].rows).toHaveLength(5);
		expect(doc.lists).toHaveLength(2);
		expect(doc.lists.reduce((sum, l) => sum + l.items.length, 0)).toBe(9);
		expect(doc.coverage.isComplete).toBe(true);
		expect(doc.coverage.duplicateBlockIds).toEqual([]);

		// Blog adapter compatibility
		const blogView = toBlogCompatibleView(doc);
		expect(blogView.title?.text).toBe('Tire Testing Lab Data Management');
		expect(blogView.toc).toHaveLength(6);
	});

	it('preserves content, FAQ, CTA, lists, and table on completely unformatted Tire Testing Lab copy', async () => {
		if (!fs.existsSync(unfmtPath)) return;
		const rich = await parseDocxRich(fs.readFileSync(unfmtPath));
		const rec = recognizeDocumentDeterministically(rich, {
			contentTypeUid: 'api::titan-blog.titan-blog',
			website: 'TestLifecycle'
		});
		const doc = buildUniversalStructuredDocument(rec);

		expect(doc.metadata.title?.text).toBe('Tire Testing Lab Data Management');
		expect(doc.toc.map((t) => t.title)).toEqual([
			'The compound engineer wants the failure story',
			'The vehicle dynamics engineer wants the conditions behind the curve',
			'The homologation manager wants one number that matches everywhere',
			'The lab manager wants to know which machine, which reference and when',
			'One record that answers all 4',
			'The record outlasts the tire'
		]);
		expect(doc.faq?.items).toHaveLength(3);
		expect(doc.cta?.headingText).toBe('Ready to Make Every Tire Result Traceable?');
		expect(doc.tables).toHaveLength(1);
		expect(doc.tables[0].rows).toHaveLength(5);
		expect(doc.lists).toHaveLength(2);
		expect(doc.lists.reduce((sum, l) => sum + l.items.length, 0)).toBe(9);
		expect(doc.coverage.isComplete).toBe(true);

		const acc = evaluateRecognitionAccuracy(doc, {
			title: 'Tire Testing Lab Data Management',
			headings: [
				'The compound engineer wants the failure story',
				'The vehicle dynamics engineer wants the conditions behind the curve',
				'The homologation manager wants one number that matches everywhere',
				'The lab manager wants to know which machine, which reference and when',
				'One record that answers all 4',
				'The record outlasts the tire'
			],
			faqPairs: [
				{ question: 'What tests are included in tire testing?', answerIncludes: 'FMVSS 139' },
				{ question: 'What is a Standard Reference Test Tire?', answerIncludes: 'SRTT' },
				{ question: 'When do Euro 7 tire abrasion limits apply?', answerIncludes: '1 July 2028' }
			],
			cta: { heading: 'Ready to Make Every Tire Result Traceable?', descriptionIncludes: 'TITAN' },
			expectedTables: 1,
			expectedBulletItems: 9
		});
		expect(acc.headingF1).toBe(1);
		expect(acc.overallAccuracy).toBe(1);
	});
});

describe('Model-Free Recognition — Multi-Content-Type Generalization (Synthetic)', () => {
	it('recognizes unformatted Case Study sections without TOC or FAQ', async () => {
		const buf = await buildDocx([
			new Paragraph({ children: [new TextRun({ text: 'EV Powertrain Telemetry Modernization' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Author: Priya Nair' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Client Overview' })] }),
			new Paragraph({ children: [new TextRun({ text: 'A Tier-1 automotive supplier operating four test facilities needed unified telemetry.' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Business Challenges' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Test logs were siloed across proprietary bench software and spreadsheets.' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Solution' })] }),
			new Paragraph({ children: [new TextRun({ text: 'We deployed an automated ingestion pipeline with traceable asset IDs.' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Performance Metrics' })] }),
			new Table({
				width: { size: 100, type: WidthType.PERCENTAGE },
				rows: [
					new TableRow({
						children: [
							new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Metric' })] })] }),
							new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Improvement' })] })] })
						]
					}),
					new TableRow({
						children: [
							new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Report turnaround' })] })] }),
							new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: '65% faster' })] })] })
						]
					})
				]
			}),
			new Paragraph({ children: [new TextRun({ text: 'Testimonials' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Our engineering teams cut audit preparation time in half.' })] })
		]);

		const rich = await parseDocxRich(buf);
		const rec = recognizeDocumentDeterministically(rich, {
			contentTypeUid: 'api::casestudy.casestudy',
			website: '12thWonder'
		});
		const doc = buildUniversalStructuredDocument(rec);

		expect(doc.metadata.title?.text).toBe('EV Powertrain Telemetry Modernization');
		expect(doc.metadata.author).toHaveLength(1);
		expect(doc.toc).toEqual([]); // Case Study profile has tocEnabled=false
		expect(doc.faq).toBeNull();
		expect(doc.specializedSections.client_overview).toHaveLength(1);
		expect(doc.specializedSections.business_challenges).toHaveLength(1);
		expect(doc.specializedSections.solution).toHaveLength(1);
		expect(doc.specializedSections.performance_metrics).toHaveLength(1);
		expect(doc.specializedSections.testimonials).toHaveLength(1);
		expect(doc.tables).toHaveLength(1);
		expect(doc.coverage.isComplete).toBe(true);
	});

	it('recognizes unformatted News & Events metadata and event sections', async () => {
		const buf = await buildDocx([
			new Paragraph({ children: [new TextRun({ text: 'Annual Battery Testing Summit 2026' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Event Date: October 14, 2026' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Venue: Hall B, Innovation Center' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Location: Detroit, Michigan' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Event Highlights' })] }),
			new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: 'Live thermal runaway telemetry demo' })] }),
			new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: 'UN 38.3 compliance panel' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Speakers' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Dr. Elena Rostova, Chief Test Architect' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Registration Details' })] }),
			new Paragraph({
				children: [
					new TextRun({ text: 'Reserve your seat via ' }),
					new ExternalHyperlink({
						children: [new TextRun({ text: 'the event portal' })],
						link: 'https://example.com/register'
					}),
					new TextRun({ text: '.' })
				]
			})
		]);

		const rich = await parseDocxRich(buf);
		const rec = recognizeDocumentDeterministically(rich, {
			contentTypeUid: 'api::titan-news-and-event.titan-news-and-event',
			website: 'TestLifecycle'
		});
		const doc = buildUniversalStructuredDocument(rec);

		expect(doc.metadata.title?.text).toBe('Annual Battery Testing Summit 2026');
		expect(doc.metadata.eventDate).toHaveLength(1);
		expect(doc.metadata.venue).toHaveLength(1);
		expect(doc.metadata.location).toHaveLength(1);
		expect(doc.specializedSections.event_highlights).toHaveLength(1);
		expect(doc.specializedSections.speakers).toHaveLength(1);
		expect(doc.specializedSections.registration_details).toHaveLength(1);
		expect(doc.lists).toHaveLength(1);
		expect(doc.toc).toEqual([]);
		expect(doc.coverage.isComplete).toBe(true);
	});

	it('recognizes unformatted Article with author, conclusion, rhetorical question, and bold body text', async () => {
		const buf = await buildDocx([
			new Paragraph({ children: [new TextRun({ text: 'Deterministic Pipelines for Regulated Labs' })] }),
			new Paragraph({ children: [new TextRun({ text: 'By Marcus Vance' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Short Description: Why deterministic validation beats black-box heuristics.' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Regulated laboratories require repeatable document ingestion without external model drift.' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Why Auditability Matters' })] }),
			new Paragraph({
				children: [
					new TextRun({ text: 'Can an auditor trace every field? Yes, when source block IDs are preserved end to end. ', bold: false }),
					new TextRun({ text: 'Every critical claim must map back to an immutable paragraph.', bold: true })
				]
			}),
			new Paragraph({ children: [new TextRun({ text: 'Conclusion' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Deterministic extraction gives teams predictable publishing.' })] })
		]);

		const rich = await parseDocxRich(buf);
		const rec = recognizeDocumentDeterministically(rich, {
			contentTypeUid: 'api::article.article',
			website: '12thWonder'
		});
		const doc = buildUniversalStructuredDocument(rec);

		expect(doc.metadata.title?.text).toBe('Deterministic Pipelines for Regulated Labs');
		expect(doc.metadata.author).toHaveLength(1);
		expect(doc.metadata.description?.text).toContain('Short Description');
		expect(doc.toc.map((t) => t.title)).toEqual(['Why Auditability Matters']);
		// Rhetorical question inside body is NOT misclassified as FAQ
		expect(doc.faq).toBeNull();
		expect(doc.conclusion?.headingBlock?.text).toBe('Conclusion');
		expect(doc.coverage.isComplete).toBe(true);
	});

	it('handles missing title and flags multiple embedded images when destination is unspecified', async () => {
		const png = Buffer.from(
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
			'base64'
		);
		const buf = await buildDocx([
			new Paragraph({
				children: [
					new TextRun({
						text: 'This document begins directly with a long body paragraph describing system telemetry across distributed nodes without providing any short heading or explicit title.'
					})
				]
			}),
			new Paragraph({
				children: [new ImageRun({ data: png, transformation: { width: 10, height: 10 }, type: 'png' })]
			}),
			new Paragraph({
				children: [new ImageRun({ data: png, transformation: { width: 10, height: 10 }, type: 'png' })]
			})
		]);

		const rich = await parseDocxRich(buf);
		const rec = recognizeDocumentDeterministically(rich, {
			contentTypeUid: 'api::blog.blog',
			website: '12thWonder'
		});
		const doc = buildUniversalStructuredDocument(rec, { embeddedImages: rich.images });

		expect(doc.metadata.title).toBeNull();
		expect(doc.ambiguities.length).toBeGreaterThan(0);
		expect(doc.validationStatus.eligibleForAutoPublish).toBe(false);
		expect(doc.media.embeddedImages).toHaveLength(2);
		expect(doc.media.clarificationsNeeded).toHaveLength(1);
		expect(doc.coverage.isComplete).toBe(true);
	});

	it('splits unrelated unformatted combined heading+paragraph and avoids false positives on ordinary prose', async () => {
		const buf = await buildDocx([
			new Paragraph({ children: [new TextRun({ text: 'Distributed Cloud Observability' })] }),
			new Paragraph({ children: [new TextRun({ text: 'We visited New York during the conference and met engineering teams from three continents.' })] }),
			new Paragraph({
				children: [
					new TextRun({
						text: 'Zero Trust Architecture Implement identity verification across every microservice before trusting network traffic.'
					})
				]
			}),
			new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: 'Mutual TLS between services' })] }),
			new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: 'Short-lived workload certificates' })] })
		]);

		const rich = await parseDocxRich(buf);
		const rec = recognizeDocumentDeterministically(rich, {
			contentTypeUid: 'api::blog.blog',
			website: '12thWonder'
		});
		const doc = buildUniversalStructuredDocument(rec);

		expect(doc.metadata.title?.text).toBe('Distributed Cloud Observability');
		// Ordinary prose with Proper Noun "New York" is NOT falsely split
		expect(doc.introduction.blocks).toHaveLength(1);
		expect(doc.introduction.blocks[0].text).toContain('New York');
		// Combined unformatted heading+paragraph IS split cleanly
		expect(doc.toc.map((t) => t.title)).toEqual(['Zero Trust Architecture']);
		expect(doc.sections[0].contentBlocks[0].text).toContain('Implement identity verification');
		expect(doc.lists).toHaveLength(1);
		expect(doc.coverage.isComplete).toBe(true);
	});

	it('flags ambiguous unformatted combined boundary for review instead of auto-publishing', async () => {
		const buf = await buildDocx([
			new Paragraph({ children: [new TextRun({ text: 'Platform Reliability Notes' })] }),
			new Paragraph({
				children: [
					new TextRun({
						text: 'Regional Failover Design Latency budgets determine how fast traffic shifts between zones.'
					})
				]
			}),
			new Paragraph({
				children: [
					new TextRun({
						text: 'Active-active routing reduces recovery time below five seconds.'
					})
				]
			})
		]);

		const rich = await parseDocxRich(buf);
		const rec = recognizeDocumentDeterministically(rich, {
			contentTypeUid: 'api::blog.blog',
			website: '12thWonder'
		});
		const doc = buildUniversalStructuredDocument(rec);

		// Medium-confidence boundary (score=35: unpunctuated prefix + sentence, no table/list/starter)
		expect(doc.ambiguousBlocks).toHaveLength(1);
		expect(doc.ambiguities.some((a) => a.conflictingSignals?.length > 0)).toBe(true);
		expect(doc.validationStatus.eligibleForAutoPublish).toBe(false);
		expect(doc.validationStatus.requiresReview).toBe(true);
		expect(doc.coverage.isComplete).toBe(true);
	});

	it('verifies TestLifecycle Titan Case Study separately and enforces profile isolation', async () => {
		const buf = await buildDocx([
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

		const rich = await parseDocxRich(buf);

		// 1. With Titan Case Study profile
		const csRec = recognizeDocumentDeterministically(rich, {
			contentTypeUid: 'api::titan-case-study.titan-case-study',
			website: 'TestLifecycle'
		});
		const csDoc = buildUniversalStructuredDocument(csRec);
		expect(csDoc.contentType.profileId).toBe('testlifecycle-titan-case-study');
		expect(csDoc.toc).toEqual([]);
		expect(csDoc.specializedSections.client_overview).toHaveLength(1);
		expect(csDoc.specializedSections.business_challenges).toHaveLength(1);
		expect(csDoc.specializedSections.implementation).toHaveLength(1);
		expect(csDoc.specializedSections.results).toHaveLength(1);

		// 2. Profile isolation: running same doc under Blog profile must NOT apply Case Study roles
		const blogRec = recognizeDocumentDeterministically(rich, {
			contentTypeUid: 'api::blog.blog',
			website: '12thWonder'
		});
		const blogDoc = buildUniversalStructuredDocument(blogRec);
		expect(blogDoc.contentType.profileId).toBe('12thwonder-blog');
		expect(Object.keys(blogDoc.specializedSections)).toEqual([]);
		expect(blogDoc.toc).toHaveLength(4);
	});
});
