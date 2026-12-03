import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { GET as getSchemas } from '../src/routes/api/smart-publishing/schemas/+server.js';
import { POST as processDoc } from '../src/routes/api/smart-publishing/process/+server.js';
import { POST as revalidateDoc } from '../src/routes/api/smart-publishing/revalidate/+server.js';
import { POST as approveExample } from '../src/routes/api/smart-publishing/approve-example/+server.js';

const SUPER_SESSION = { user: 'admin', role: 'super_admin' };
const RESTRICTED_MARKETING = { user: 'mkt', role: 'marketing' };

const FORMATTED_DOCX = path.resolve('..', 'Tire Testing Lab.docx');
const UNFORMATTED_DOCX = path.resolve('fixtures/docs/tire-testing-lab-unformatted-copy.docx');
const SAMPLE_COVER_JPG =
	'C:/Users/Lenovo/.gemini/antigravity/brain/0569757a-1abb-47ab-a9ba-e17e8c8492e6/.user_uploaded/media_1796035919738_ad0b0928.jpg';

let tmpDataDir;
let origDataDir;

beforeAll(() => {
	origDataDir = process.env.DATA_DIR;
	tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'docuflow-p11-'));
	process.env.DATA_DIR = tmpDataDir;
});

afterAll(() => {
	if (origDataDir === undefined) delete process.env.DATA_DIR;
	else process.env.DATA_DIR = origDataDir;
	if (tmpDataDir && fs.existsSync(tmpDataDir)) {
		fs.rmSync(tmpDataDir, { recursive: true, force: true });
	}
});

describe('Phase 11 — Smart Publishing API Integration', () => {
	it('rejects unauthenticated requests with 401 across all Smart Publishing endpoints', async () => {
		const resSchemas = await getSchemas({
			url: new URL('http://localhost/api/smart-publishing/schemas?website=12thWonder'),
			locals: { session: null }
		});
		expect(resSchemas.status).toBe(401);

		const resProcess = await processDoc({
			request: new Request('http://localhost/api/smart-publishing/process', {
				method: 'POST',
				body: new FormData()
			}),
			locals: { session: null }
		});
		expect(resProcess.status).toBe(401);

		const resReval = await revalidateDoc({
			request: new Request('http://localhost/api/smart-publishing/revalidate', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({})
			}),
			locals: { session: null }
		});
		expect(resReval.status).toBe(401);

		const resApprove = await approveExample({
			request: new Request('http://localhost/api/smart-publishing/approve-example', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({})
			}),
			locals: { session: null }
		});
		expect(resApprove.status).toBe(401);
	});

	it('enforces website isolation and authorized content type filtering', async () => {
		const res12w = await getSchemas({
			url: new URL('http://localhost/api/smart-publishing/schemas?website=12thWonder'),
			locals: { session: SUPER_SESSION }
		});
		expect(res12w.status).toBe(200);
		const data12w = await res12w.json();
		const uids12w = data12w.contentTypes.map((c) => c.uid);
		expect(uids12w).toContain('api::blog.blog');
		expect(uids12w).toContain('api::article.article');
		expect(uids12w).toContain('api::casestudy.casestudy');
		expect(uids12w).not.toContain('api::titan-blog.titan-blog');

		const resTl = await getSchemas({
			url: new URL('http://localhost/api/smart-publishing/schemas?website=TestLifecycle'),
			locals: { session: SUPER_SESSION }
		});
		expect(resTl.status).toBe(200);
		const dataTl = await resTl.json();
		const uidsTl = dataTl.contentTypes.map((c) => c.uid);
		expect(uidsTl).toContain('api::titan-blog.titan-blog');
		expect(uidsTl).toContain('api::titan-case-study.titan-case-study');
		expect(uidsTl).toContain('api::titan-news-and-event.titan-news-and-event');
		expect(uidsTl).not.toContain('api::blog.blog');
	});

	it('returns 403 when marketing role accesses an unauthorized content type', async () => {
		const fd = new FormData();
		fd.append('website', '12thWonder');
		fd.append('contentTypeUid', 'api::unauthorized-secret.unauthorized-secret');
		fd.append('file', new File([fs.readFileSync(UNFORMATTED_DOCX)], 'unformatted.docx'));

		const res = await processDoc({
			request: new Request('http://localhost/api/smart-publishing/process', {
				method: 'POST',
				body: fd
			}),
			locals: { session: RESTRICTED_MARKETING }
		});
		expect(res.status).toBe(403);
	});

	it('rejects corrupted non-DOCX uploads with 422', async () => {
		const fd = new FormData();
		fd.append('website', '12thWonder');
		fd.append('contentTypeUid', 'api::blog.blog');
		fd.append('file', new File([Buffer.from('not-a-zip-docx')], 'fake.docx'));

		const res = await processDoc({
			request: new Request('http://localhost/api/smart-publishing/process', {
				method: 'POST',
				body: fd
			}),
			locals: { session: SUPER_SESSION }
		});
		expect(res.status).toBe(422);
	});

	it('processes formatted Tire Testing Lab.docx + cover JPG for 12thWonder Blog and supports manual edit revalidation', async () => {
		const docxBytes = fs.readFileSync(FORMATTED_DOCX);
		const fd = new FormData();
		fd.append('website', '12thWonder');
		fd.append('contentTypeUid', 'api::blog.blog');
		fd.append('file', new File([docxBytes], 'Tire Testing Lab.docx'));
		if (fs.existsSync(SAMPLE_COVER_JPG)) {
			fd.append(
				'coverImage',
				new File([fs.readFileSync(SAMPLE_COVER_JPG)], 'cover.jpg', { type: 'image/jpeg' })
			);
		}

		const res = await processDoc({
			request: new Request('http://localhost/api/smart-publishing/process', {
				method: 'POST',
				body: fd
			}),
			locals: { session: SUPER_SESSION }
		});
		expect(res.status).toBe(200);
		const json = await res.json();

		expect(json.website).toBe('12thWonder');
		expect(json.contentTypeUid).toBe('api::blog.blog');
		expect(json.processingSteps.length).toBeGreaterThanOrEqual(5);
		expect(json.universalDoc.metadata.title.text).toBeTruthy();
		expect(json.mappingResult.payload.title).toBeTruthy();
		expect(json.validation.payloadReadiness.dryRunOnly).toBe(true);
		expect(json.validation.mediaValidationStatus.uploadedToProduction).toBe(false);

		// Revalidate after manual title edit
		const editedPayload = {
			...json.mappingResult.payload,
			title: 'Edited Tire Testing Lab Title'
		};
		const resReval = await revalidateDoc({
			request: new Request('http://localhost/api/smart-publishing/revalidate', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					website: json.website,
					contentTypeUid: json.contentTypeUid,
					payload: editedPayload,
					richModel: json.richModel,
					universalDoc: json.universalDoc,
					mappingResult: json.mappingResult,
					documentSha256: json.documentSha256
				})
			}),
			locals: { session: SUPER_SESSION }
		});
		expect(resReval.status).toBe(200);
		const revalJson = await resReval.json();
		const titleMeta = revalJson.mappingResult.fieldMappings.find((m) => m.destinationPath === 'title');
		expect(titleMeta?.mappingMethod).toBe('manually_edited');
		expect(revalJson.mappingResult.payload.title).toBe('Edited Tire Testing Lab Title');
	});

	it('processes unformatted Tire Testing Lab copy across all 6 authorized content types and saves an approved rule', async () => {
		const docxBytes = fs.readFileSync(UNFORMATTED_DOCX);
		const targets = [
			['12thWonder', 'api::blog.blog'],
			['12thWonder', 'api::article.article'],
			['12thWonder', 'api::casestudy.casestudy'],
			['TestLifecycle', 'api::titan-blog.titan-blog'],
			['TestLifecycle', 'api::titan-case-study.titan-case-study'],
			['TestLifecycle', 'api::titan-news-and-event.titan-news-and-event']
		];

		let sampleSchemaVersion = '';
		for (const [website, uid] of targets) {
			const fd = new FormData();
			fd.append('website', website);
			fd.append('contentTypeUid', uid);
			fd.append('file', new File([docxBytes], 'tire-testing-lab-unformatted-copy.docx'));

			const res = await processDoc({
				request: new Request('http://localhost/api/smart-publishing/process', {
					method: 'POST',
					body: fd
				}),
				locals: { session: SUPER_SESSION }
			});
			expect(res.status).toBe(200);
			const json = await res.json();
			expect(json.website).toBe(website);
			expect(json.contentTypeUid).toBe(uid);
			expect(json.universalDoc.sections.length).toBeGreaterThanOrEqual(5);
			expect(json.validation.securityValidationStatus.ok).toBe(true);
			if (uid === 'api::blog.blog') sampleSchemaVersion = json.schemaVersion;
		}

		// Save approved mapping rule
		const resApprove = await approveExample({
			request: new Request('http://localhost/api/smart-publishing/approve-example', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					website: '12thWonder',
					contentTypeUid: 'api::blog.blog',
					schemaVersion: sampleSchemaVersion,
					documentTitle: 'Test Rule',
					headingCorrections: [{ headingText: 'Custom Summary Heading', semanticRole: 'section_heading' }],
					notes: 'Phase 11 test rule'
				})
			}),
			locals: { session: SUPER_SESSION }
		});
		expect(resApprove.status).toBe(201);
		const appJson = await resApprove.json();
		expect(appJson.ok).toBe(true);
		expect(appJson.example.approvedBy.role).toBe('super_admin');
	});
});
