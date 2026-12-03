/**
 * checkpoint1-verify.js
 *
 * Checkpoint 1 — Advanced DOCX Extraction Verification
 * Runs the actual parseDocxRich() engine on Tire Testing Lab.docx,
 * saves phase-1-extraction-output.json, inspects raw DOCX XML for comparison,
 * and creates & verifies an unformatted copy (no heading styles, no bold).
 *
 * Usage: node scripts/checkpoint1-verify.js
 */

import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { parseDocxRich } from '../src/lib/server/document/rich-parser.js';

const ROOT_DOCX = path.resolve('..', 'Tire Testing Lab.docx');
const OUTPUT_JSON = path.resolve('phase-1-extraction-output.json');
const UNFORMATTED_DOCX = path.resolve('fixtures/docs/tire-testing-lab-unformatted-copy.docx');
const UNFORMATTED_JSON = path.resolve('phase-1-unformatted-extraction-output.json');

async function inspectRawDocx(buffer) {
	const zip = await JSZip.loadAsync(buffer);
	const files = Object.keys(zip.files);

	const docXml = (await zip.file('word/document.xml')?.async('string')) || '';
	const stylesXml = (await zip.file('word/styles.xml')?.async('string')) || '';
	const relsXml = (await zip.file('word/_rels/document.xml.rels')?.async('string')) || '';
	const mediaFiles = files.filter((f) => f.startsWith('word/media/'));

	// Extract hyperlinks from rels
	const hyperlinks = [];
	const relRegex = /<Relationship\b([^>]*)\/?>/g;
	let rm;
	while ((rm = relRegex.exec(relsXml)) !== null) {
		const attrs = rm[1];
		if (attrs.includes('relationships/hyperlink')) {
			const idM = attrs.match(/Id="([^"]*)"/);
			const targetM = attrs.match(/Target="([^"]*)"/);
			if (idM && targetM) {
				hyperlinks.push({ id: idM[1], target: targetM[1] });
			}
		}
	}

	// Count raw tables and raw paragraphs in document.xml
	const tableMatches = docXml.match(/<w:tbl\b/g) || [];
	const pMatches = docXml.match(/<w:p\b/g) || [];
	const hyperlinkTags = docXml.match(/<w:hyperlink\b/g) || [];

	return {
		files,
		mediaFiles,
		hyperlinks,
		hyperlinkTagCount: hyperlinkTags.length,
		rawTableCount: tableMatches.length,
		rawParagraphCount: pMatches.length,
		hasStylesXml: Boolean(stylesXml),
		docXmlLength: docXml.length
	};
}

/**
 * Creates a copy of the DOCX with all heading styles, outline levels, and bold formatting stripped.
 */
async function createUnformattedCopy(buffer) {
	const zip = await JSZip.loadAsync(buffer);

	const docXmlFile = zip.file('word/document.xml');
	if (docXmlFile) {
		let docXml = await docXmlFile.async('string');
		// Replace any pStyle with Normal
		docXml = docXml.replace(/<w:pStyle\s+w:val="[^"]*"\s*\/>/g, '<w:pStyle w:val="Normal"/>');
		// Remove outlineLvl
		docXml = docXml.replace(/<w:outlineLvl\s+w:val="[^"]*"\s*\/>/g, '');
		// Remove bold tags (<w:b/>, <w:b .../>, <w:bCs/>, <w:bCs .../>)
		docXml = docXml.replace(/<w:bCs(?:\s+[^/>]*)?\s*\/>/g, '');
		docXml = docXml.replace(/<w:b(?:\s+[^/>]*)?\s*\/>/g, '');
		// Remove explicit font sizes (<w:sz .../>, <w:szCs .../>) to simulate uniform formatting
		docXml = docXml.replace(/<w:szCs(?:\s+[^/>]*)?\s*\/>/g, '');
		docXml = docXml.replace(/<w:sz(?:\s+[^/>]*)?\s*\/>/g, '');
		zip.file('word/document.xml', docXml);
	}

	return zip.generateAsync({ type: 'nodebuffer' });
}

async function main() {
	if (!fs.existsSync(ROOT_DOCX)) {
		console.error(`ERROR: Sample file not found at ${ROOT_DOCX}`);
		process.exit(1);
	}

	const buffer = fs.readFileSync(ROOT_DOCX);
	console.log(`Loaded: ${ROOT_DOCX} (${buffer.length} bytes)`);

	const rawInfo = await inspectRawDocx(buffer);
	console.log('\n--- RAW DOCX INSPECTION ---');
	console.log('Media files:', rawInfo.mediaFiles);
	console.log('Hyperlinks in rels:', rawInfo.hyperlinks);
	console.log('Hyperlink tags in document.xml:', rawInfo.hyperlinkTagCount);
	console.log('Raw <w:tbl> count:', rawInfo.rawTableCount);
	console.log('Raw <w:p> count:', rawInfo.rawParagraphCount);

	// 1. Run actual extraction engine
	const richModel = await parseDocxRich(buffer);

	// Strip binary image buffers before JSON serialization (keep metadata)
	const serializableOutput = {
		sourceFile: path.basename(ROOT_DOCX),
		extractedAt: new Date().toISOString(),
		stats: {
			totalBlocks: richModel.blocks.length,
			headings: richModel.blocks.filter((b) => b.type === 'heading').length,
			paragraphs: richModel.blocks.filter((b) => b.type === 'paragraph').length,
			lists: richModel.blocks.filter((b) => b.type === 'list').length,
			tables: richModel.blocks.filter((b) => b.type === 'table').length,
			images: richModel.images.length,
			splitBlocks: richModel.splitBlocks.length,
			hasWordStyles: richModel.hasWordStyles,
			dominantBodyFontSize: richModel.dominantBodyFontSize,
			dominantHeadingFontSize: richModel.dominantHeadingFontSize
		},
		warnings: richModel.warnings,
		xmlWarnings: richModel.xmlWarnings,
		hints: richModel.hints,
		splitBlocks: richModel.splitBlocks,
		images: richModel.images.map(({ buffer: _buf, ...rest }) => rest),
		sections: richModel.sections,
		blocks: richModel.blocks,
		plainText: richModel.plainText,
		markdown: richModel.markdown
	};

	fs.writeFileSync(OUTPUT_JSON, JSON.stringify(serializableOutput, null, 2), 'utf8');
	console.log(`\nSaved extraction output to: ${OUTPUT_JSON}`);
	console.log('Stats:', serializableOutput.stats);

	console.log('\n--- BLOCKS SUMMARY ---');
	for (const b of richModel.blocks) {
		const meta = [
			`id=${b.id}`,
			`type=${b.type}${b.level ? `(H${b.level})` : ''}`,
			`pos=${b.documentPosition}`,
			b.wordStyleName ? `style="${b.wordStyleName}"` : null,
			b.fontSizePt ? `${b.fontSizePt}pt` : null,
			b.isBold ? 'BOLD' : null,
			b.isItalic ? 'ITALIC' : null,
			b.headingEvidence ? `ev=${b.headingEvidence}` : null,
			b.isCombinedBlock ? 'COMBINED_SPLIT' : null
		]
			.filter(Boolean)
			.join(' | ');
		console.log(`[${meta}]`);
		console.log(`   text: ${JSON.stringify(b.text.slice(0, 120))}`);
		if (b.type === 'list') {
			console.log(`   list items (${b.ordered ? 'ordered' : 'bullet'}): ${b.items?.length}`);
		}
		if (b.type === 'table') {
			console.log(`   table rows: ${b.rows?.length}, cols: ${b.rows?.[0]?.length}`);
		}
	}

	// 2. Create unformatted copy & verify
	const unformattedBuffer = await createUnformattedCopy(buffer);
	fs.writeFileSync(UNFORMATTED_DOCX, unformattedBuffer);
	console.log(`\nCreated unformatted copy: ${UNFORMATTED_DOCX}`);

	const unformattedModel = await parseDocxRich(unformattedBuffer);
	const unformattedOut = {
		sourceFile: path.basename(UNFORMATTED_DOCX),
		stats: {
			totalBlocks: unformattedModel.blocks.length,
			headings: unformattedModel.blocks.filter((b) => b.type === 'heading').length,
			paragraphs: unformattedModel.blocks.filter((b) => b.type === 'paragraph').length,
			lists: unformattedModel.blocks.filter((b) => b.type === 'list').length,
			tables: unformattedModel.blocks.filter((b) => b.type === 'table').length,
			images: unformattedModel.images.length
		},
		blocks: unformattedModel.blocks,
		plainText: unformattedModel.plainText
	};
	fs.writeFileSync(UNFORMATTED_JSON, JSON.stringify(unformattedOut, null, 2), 'utf8');
	console.log('Unformatted copy stats:', unformattedOut.stats);

	// Compare plainText / word count / tables / lists
	const origWords = richModel.plainText.replace(/\s+/g, ' ').trim();
	const unfmtWords = unformattedModel.plainText.replace(/\s+/g, ' ').trim();
	console.log(`Original text length: ${origWords.length}, Unformatted text length: ${unfmtWords.length}`);
	console.log(`Exact text match (normalized whitespace): ${origWords === unfmtWords}`);
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
