import { describe, it, expect, afterEach } from 'vitest';
import { signPreview, validPreview } from '../src/lib/server/smart-publishing/preview-auth.js';
const original = process.env.DOCUFLOW_WEBSITE_PREVIEW_SECRET;
afterEach(() => {
	if (original == null) delete process.env.DOCUFLOW_WEBSITE_PREVIEW_SECRET;
	else process.env.DOCUFLOW_WEBSITE_PREVIEW_SECRET = original;
});
describe('Signed website previews', () => {
	it('binds a short-lived signature to one page and website origin', () => {
		process.env.DOCUFLOW_WEBSITE_PREVIEW_SECRET = 'a'.repeat(64);
		const expires = Date.now() + 60000;
		const params = new URLSearchParams({
			siteOrigin: 'https://website.example.com',
			expires: String(expires),
			signature: signPreview('page-1', 'https://website.example.com', expires)
		});
		expect(validPreview('page-1', params)).toBe(true);
		expect(validPreview('page-2', params)).toBe(false);
		params.set('siteOrigin', 'https://other.example.com');
		expect(validPreview('page-1', params)).toBe(false);
	});
	it('rejects expired, missing, malformed and excessively long-lived tokens', () => {
		process.env.DOCUFLOW_WEBSITE_PREVIEW_SECRET = 'a'.repeat(64);
		for (const expires of [Date.now() - 1, Date.now() + 3600000]) {
			const params = new URLSearchParams({
				siteOrigin: 'https://website.example.com',
				expires: String(expires),
				signature: signPreview('page-1', 'https://website.example.com', expires)
			});
			expect(validPreview('page-1', params)).toBe(false);
		}
		expect(validPreview('page-1', new URLSearchParams())).toBe(false);
		expect(
			validPreview(
				'page-1',
				new URLSearchParams({
					siteOrigin: 'https://website.example.com',
					expires: String(Date.now() + 60000),
					signature: 'ü'.repeat(64)
				})
			)
		).toBe(false);
		delete process.env.DOCUFLOW_WEBSITE_PREVIEW_SECRET;
		expect(signPreview('p', 'https://example.com', Date.now())).toBe('');
	});
});
