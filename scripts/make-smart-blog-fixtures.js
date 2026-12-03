/**
 * make-smart-blog-fixtures.js
 *
 * Generates fixture DOCX files for Smart Blog Publishing Phase 1 tests.
 *
 * Creates:
 *  - fixtures/docs/blog-unformatted-normal-style.docx
 *    All paragraphs use Normal style. Headings are identified only by bold text.
 *
 *  - fixtures/docs/blog-unformatted-mixed.docx
 *    Mix of Normal and incorrect heading styles, combined heading+para.
 *
 * Run: node scripts/make-smart-blog-fixtures.js
 */

import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, HeadingLevel, WidthType } from 'docx';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve('fixtures/docs');

// ---------------------------------------------------------------------------
// Fixture 1: All-Normal-style document (simulates unformatted blog)
// ---------------------------------------------------------------------------

async function makeNormalStyleDoc() {
	const doc = new Document({
		sections: [
			{
				properties: {},
				children: [
					// Title-like paragraph — bold, no heading style
					new Paragraph({
						children: [
							new TextRun({ text: 'Tire Testing Lab Data Management', bold: true, size: 36 })
						]
					}),

					// Introduction paragraph
					new Paragraph({
						children: [
							new TextRun({
								text: 'Modern tire testing generates thousands of data points per test run. Without a unified data management system, engineers spend hours reconciling results across spreadsheets, instruments and test reports.',
								size: 24
							})
						]
					}),

					// Bullet list
					new Paragraph({
						bullet: { level: 0 },
						children: [new TextRun({ text: '78% of test engineers report data fragmentation issues', size: 24 })]
					}),
					new Paragraph({
						bullet: { level: 0 },
						children: [new TextRun({ text: 'Average 4.2 hours per week spent on manual data consolidation', size: 24 })]
					}),
					new Paragraph({
						bullet: { level: 0 },
						children: [new TextRun({ text: 'Regulatory reporting errors reduced by 60% with unified systems', size: 24 })]
					}),

					// Section heading — bold, no heading style
					new Paragraph({
						children: [
							new TextRun({ text: 'The compound engineer wants the failure story', bold: true, size: 24 })
						]
					}),

					// Section content
					new Paragraph({
						children: [
							new TextRun({
								text: 'When a tire compound fails, the compound engineer needs to trace every variable: temperature, humidity, machine calibration and reference tire batch. TITAN captures all of these in a single linked record.',
								size: 24
							})
						]
					}),

					// Another section heading
					new Paragraph({
						children: [
							new TextRun({
								text: 'The vehicle dynamics engineer wants the conditions behind the curve',
								bold: true,
								size: 24
							})
						]
					}),

					new Paragraph({
						children: [
							new TextRun({
								text: 'Handling data means understanding the exact road surface, tire temperature ramp-up and load conditions during testing. These cannot be separated from the results.',
								size: 24
							})
						]
					}),

					// Combined heading + paragraph (single paragraph with bold heading then normal text)
					new Paragraph({
						children: [
							new TextRun({ text: 'One record that answers all 4 ', bold: true, size: 24 }),
							new TextRun({ text: 'Put the 4 questions side by side and the data model writes itself.', bold: false, size: 24 })
						]
					}),

					// Table
					new Table({
						width: { size: 100, type: WidthType.PERCENTAGE },
						rows: [
							new TableRow({
								children: [
									new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Who is asking', bold: true })] })] }),
									new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'What they need on the record', bold: true })] })] })
								]
							}),
							new TableRow({
								children: [
									new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Compound Engineer' })] })] }),
									new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Compound formula, cure cycle, failure mode' })] })] })
								]
							}),
							new TableRow({
								children: [
									new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Vehicle Dynamics Engineer' })] })] }),
									new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Road conditions, temperature profile, load distribution' })] })] })
								]
							})
						]
					}),

					// FAQ section heading
					new Paragraph({
						children: [new TextRun({ text: 'Frequently Asked Questions', bold: true, size: 24 })]
					}),

					// FAQ Q1
					new Paragraph({
						children: [new TextRun({ text: 'What tests are included in tire testing?', size: 24 })]
					}),
					new Paragraph({
						children: [
							new TextRun({
								text: 'Tire testing covers rolling resistance, wet grip, noise, wear, handling, aquaplaning and high-speed durability tests.',
								size: 24
							})
						]
					}),

					// FAQ Q2
					new Paragraph({
						children: [new TextRun({ text: 'What is a Standard Reference Test Tire?', size: 24 })]
					}),
					new Paragraph({
						children: [
							new TextRun({
								text: 'A Standard Reference Test Tire (SRTT) is a calibrated reference used to normalize test results across different machines and locations.',
								size: 24
							})
						]
					}),

					// FAQ Q3
					new Paragraph({
						children: [new TextRun({ text: 'When do Euro 7 tire abrasion limits apply?', size: 24 })]
					}),
					new Paragraph({
						children: [
							new TextRun({
								text: 'Euro 7 tire abrasion limits apply to all new passenger car and light commercial vehicle tires sold in the EU from 2025 onwards.',
								size: 24
							})
						]
					}),

					// CTA section
					new Paragraph({
						children: [
							new TextRun({ text: 'Ready to Make Every Tire Result Traceable?', bold: true, size: 24 })
						]
					}),
					new Paragraph({
						children: [
							new TextRun({
								text: 'Bring tire test requests, machine data, reference tires and inspection evidence together with TITAN.',
								size: 24
							})
						]
					})
				]
			}
		]
	});

	const buffer = await Packer.toBuffer(doc);
	const outPath = path.join(OUT_DIR, 'blog-unformatted-normal-style.docx');
	fs.writeFileSync(outPath, buffer);
	console.log(`Created: ${outPath}`);
}

// ---------------------------------------------------------------------------
// Fixture 2: Mixed / incorrect heading styles
// ---------------------------------------------------------------------------

async function makeMixedDoc() {
	const doc = new Document({
		sections: [
			{
				properties: {},
				children: [
					// Real H1 for the title
					new Paragraph({
						heading: HeadingLevel.HEADING_1,
						children: [new TextRun({ text: 'Smart Data Platform Overview' })]
					}),

					new Paragraph({
						children: [
							new TextRun({
								text: 'This document describes the Smart Data Platform architecture and integration capabilities.'
							})
						]
					}),

					// H3 used incorrectly as a section heading (should be H2 semantically)
					new Paragraph({
						heading: HeadingLevel.HEADING_3,
						children: [new TextRun({ text: 'Architecture Components' })]
					}),

					new Paragraph({
						children: [
							new TextRun({ text: 'The platform consists of an ingestion layer, processing engine and reporting module.' })
						]
					}),

					// ALL CAPS paragraph (no heading style)
					new Paragraph({
						children: [new TextRun({ text: 'INTEGRATION CAPABILITIES', size: 24 })]
					}),

					new Paragraph({
						children: [
							new TextRun({ text: 'Integration is supported via REST API, MQTT, OPC-UA and file-based CSV import.' })
						]
					}),

					// Normal H2
					new Paragraph({
						heading: HeadingLevel.HEADING_2,
						children: [new TextRun({ text: 'Security and Compliance' })]
					}),

					new Paragraph({
						children: [
							new TextRun({ text: 'All data is encrypted at rest and in transit using AES-256 and TLS 1.3.' })
						]
					})
				]
			}
		]
	});

	const buffer = await Packer.toBuffer(doc);
	const outPath = path.join(OUT_DIR, 'blog-unformatted-mixed.docx');
	fs.writeFileSync(outPath, buffer);
	console.log(`Created: ${outPath}`);
}

// ---------------------------------------------------------------------------
// Run all generators
// ---------------------------------------------------------------------------

try {
	await makeNormalStyleDoc();
	await makeMixedDoc();
	console.log('\nAll smart blog fixtures created successfully.');
} catch (err) {
	console.error('Error creating fixtures:', err);
	process.exit(1);
}
