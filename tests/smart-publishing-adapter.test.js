import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/lib/server/strapi/client.js', () => ({
	strapiFetch: vi.fn(async () => ({
		data: { id: 3, documentId: 'doc-3', publishedAt: '2026-12-01T00:00:00Z' }
	}))
}));
vi.mock('../src/lib/server/strapi/connection.js', () => ({
	getActiveStrapiAdminUrl: () => 'https://cms.example.com/admin'
}));
import { strapiFetch } from '../src/lib/server/strapi/client.js';
import { v5Adapter } from '../src/lib/server/strapi/adapters/v5.js';
describe('Strapi 5 publishing', () => {
	it('publishes a collection draft using the documented REST status endpoint', async () => {
		const entry = await v5Adapter.publish('articles', 'doc-3');
		expect(strapiFetch).toHaveBeenLastCalledWith('/api/articles/doc-3?status=published', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: '{"data":{}}'
		});
		expect(entry.attributes.publishedAt).toBeTruthy();
	});
	it('publishes a single type through its singular REST endpoint', async () => {
		await v5Adapter.publish('homepage', undefined, { isSingleType: true });
		expect(strapiFetch).toHaveBeenLastCalledWith(
			'/api/homepage?status=published',
			expect.objectContaining({ method: 'PUT' })
		);
	});
});
