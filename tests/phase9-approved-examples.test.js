/**
 * phase9-approved-examples.test.js
 *
 * Automated tests for Phase 9:
 * - Persistent storage & retrieval by website, contentTypeUid, and schemaVersion
 * - Server-side role/content-type authorization checks
 * - Applying approved heading corrections & field overrides to future runs
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import {
	approveAndSaveExample,
	retrieveApprovedExamples,
	applyApprovedExamplesToProfile,
	computeSchemaVersion
} from '../src/lib/server/recognition/examples-store.js';
import { resolveRecognitionProfile } from '../src/lib/server/recognition/profiles.js';
import { parseDocxRich } from '../src/lib/server/document/rich-parser.js';
import { recognizeDocumentDeterministically } from '../src/lib/server/recognition/recognizer.js';
import { buildUniversalStructuredDocument } from '../src/lib/server/recognition/structured-doc.js';
import { mapDocumentToSchemaPayload } from '../src/lib/server/recognition/schema-mapper.js';

async function buildDocx(children) {
	const doc = new Document({ sections: [{ properties: {}, children }] });
	return Packer.toBuffer(doc);
}

describe('Phase 9 — Approved Mapping Examples & Continuous Improvement', () => {
	let tempDir;

	beforeEach(() => {
		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docuflow-p9-'));
	});

	afterEach(() => {
		fs.rmSync(tempDir, { recursive: true, force: true });
	});

	it('enforces authorization when approving mapping examples', () => {
		const payload = {
			website: '12thWonder',
			contentTypeUid: 'api::service-page.service-page',
			schemaVersion: 'v1',
			headingCorrections: []
		};

		expect(() => approveAndSaveExample(payload, null, { storeDir: tempDir })).toThrow(/Unauthorized/);
		expect(() =>
			approveAndSaveExample(
				payload,
				{ username: 'marketing', role: 'marketing' },
				{ storeDir: tempDir }
			)
		).toThrow(/Forbidden/);

		const saved = approveAndSaveExample(
			{ ...payload, contentTypeUid: 'api::blog.blog' },
			{ username: 'marketing', role: 'marketing' },
			{ storeDir: tempDir }
		);
		expect(saved.id).toBeTruthy();
		expect(saved.approvedBy.role).toBe('marketing');
	});

	it('retrieves examples filtered by website/contentTypeUid and prioritizes matching schemaVersion', () => {
		const admin = { username: 'superadmin', role: 'super_admin' };
		approveAndSaveExample(
			{
				website: 'TestLifecycle',
				contentTypeUid: 'api::titan-blog.titan-blog',
				schemaVersion: 'old-hash',
				documentTitle: 'Old Example'
			},
			admin,
			{ storeDir: tempDir }
		);
		approveAndSaveExample(
			{
				website: 'TestLifecycle',
				contentTypeUid: 'api::titan-blog.titan-blog',
				schemaVersion: 'current-hash',
				documentTitle: 'Current Example'
			},
			admin,
			{ storeDir: tempDir }
		);
		approveAndSaveExample(
			{
				website: '12thWonder',
				contentTypeUid: 'api::blog.blog',
				schemaVersion: 'current-hash',
				documentTitle: 'Other Website'
			},
			admin,
			{ storeDir: tempDir }
		);

		const found = retrieveApprovedExamples({
			website: 'TestLifecycle',
			contentTypeUid: 'api::titan-blog.titan-blog',
			schemaVersion: 'current-hash',
			storeDir: tempDir
		});

		expect(found).toHaveLength(2);
		expect(found[0].documentTitle).toBe('Current Example');
		expect(found[1].documentTitle).toBe('Old Example');
	});

	it('applies approved heading corrections & field overrides to future documents without mutating base profiles', async () => {
		const schema = {
			uid: 'api::casestudy.casestudy',
			displayName: 'Case Study',
			attributes: {
				title: { type: 'string', required: true },
				slug: { type: 'uid', required: true },
				painPointsSummary: { type: 'richtext', required: true }
			}
		};
		const schemaVersion = computeSchemaVersion(schema);
		const admin = { username: 'superadmin', role: 'super_admin' };

		approveAndSaveExample(
			{
				website: '12thWonder',
				contentTypeUid: 'api::casestudy.casestudy',
				schemaVersion,
				documentTitle: 'Reference Case Study',
				strapiEntryId: 42,
				headingCorrections: [
					{ headingText: 'Operational Bottlenecks', semanticRole: 'business_challenges' }
				],
				fieldOverrides: [
					{ destinationField: 'painPointsSummary', sourceRole: 'business_challenges' }
				]
			},
			admin,
			{ storeDir: tempDir }
		);

		const examples = retrieveApprovedExamples({
			website: '12thWonder',
			contentTypeUid: 'api::casestudy.casestudy',
			schemaVersion,
			storeDir: tempDir
		});

		const baseProfile = resolveRecognitionProfile('api::casestudy.casestudy', '12thWonder');
		const enrichedProfile = applyApprovedExamplesToProfile(baseProfile, examples);

		// Base profile remains untouched
		expect(baseProfile.fieldMappingOverrides).toBeUndefined();

		const buf = await buildDocx([
			new Paragraph({ children: [new TextRun({ text: 'Automated Drum Telemetry' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Operational Bottlenecks' })] }),
			new Paragraph({ children: [new TextRun({ text: 'Paper logs delayed root-cause analysis by 3 days.' })] })
		]);

		const rich = await parseDocxRich(buf);
		const rec = recognizeDocumentDeterministically(rich, { profile: enrichedProfile });
		const doc = buildUniversalStructuredDocument(rec);
		const mapped = mapDocumentToSchemaPayload({
			universalDoc: doc,
			contentTypeDef: schema,
			profile: enrichedProfile,
			website: '12thWonder'
		});

		expect(doc.specializedSections.business_challenges).toHaveLength(1);
		expect(mapped.payload.painPointsSummary).toContain('Paper logs delayed root-cause analysis');
		expect(mapped.validation.valid).toBe(true);
		expect(
			mapped.fieldMappings.find((f) => f.destinationPath === 'painPointsSummary')?.mappingMethod
		).toBe('approved_override');
	});
});
