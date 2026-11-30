import fs from 'node:fs';
import path from 'node:path';
import { Document, Packer, Paragraph } from 'docx';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({
	DATA_DIR: '',
	MAX_UPLOAD_MB: 100,
	JOB_TTL_DAYS: 10,
	MARKETING_CONTENT_TYPE_UIDS:
		'api::article.article,api::blog.blog,api::casestudy.casestudy,api::titan-blog.titan-blog,api::titan-case-study.titan-case-study,api::titan-news-and-event.titan-news-and-event'
}));
vi.mock('../src/lib/server/env.js', () => ({ getEnv: () => env }));
vi.mock('../src/lib/server/schema/resolve.js', () => ({
	getContentTypeSchema: async (uid) => ({
		uid,
		displayName: uid.split('.')[1],
		kind: 'collectionType'
	})
}));

import { POST } from '../src/routes/api/jobs/+server.js';
import { getJob, getParsedDocument } from '../src/lib/server/jobs/store.js';

const base = path.resolve('.data');
beforeAll(() => {
	fs.mkdirSync(base, { recursive: true });
	env.DATA_DIR = fs.mkdtempSync(path.join(base, 'marketing-upload-test-'));
});
afterAll(() => {
	const target = path.resolve(env.DATA_DIR);
	if (
		target.startsWith(base + path.sep) &&
		path.basename(target).startsWith('marketing-upload-test-')
	) {
		fs.rmSync(target, { recursive: true, force: true });
	}
});

describe('Marketing DOCX uploads to both CMS content types', () => {
	it.each([
		'api::article.article',
		'api::blog.blog',
		'api::casestudy.casestudy',
		'api::titan-blog.titan-blog',
		'api::titan-case-study.titan-case-study',
		'api::titan-news-and-event.titan-news-and-event'
	])('parses a real Word document for %s', async (uid) => {
		const docx = await Packer.toBuffer(
			new Document({ sections: [{ children: [new Paragraph('Marketing upload verification')] }] })
		);
		const form = new FormData();
		form.append('file', new Blob([new Uint8Array(docx)]), 'marketing.docx');
		form.append('contentType', uid);
		const response = await POST(
			/** @type {any} */ ({
				request: new Request('https://app.example.com/api/jobs', { method: 'POST', body: form }),
				locals: { session: { role: 'marketing' } },
				getClientAddress: () => 'marketing-upload-test'
			})
		);
		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body.contentType.uid).toBe(uid);
		expect(getJob(body.jobId)).toMatchObject({ state: 'parsed', contentTypeUid: uid });
		expect(getParsedDocument(body.jobId).plainText).toContain('Marketing upload verification');
	});
});
