import { afterEach, describe, expect, it, vi } from 'vitest';
import { cmsBlogFeed } from '../integrations/titan-website/src/lib/server/content.js';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

describe('Published blog archive for website previews', () => {
	function connect() {
		vi.stubEnv('STRAPI_URL', 'https://cms.example.com');
		vi.stubEnv('STRAPI_API_TOKEN', 'server-only-test-token');
		vi.stubEnv('STRAPI_VERSION', '5');
	}
	it('reads all published pages and normalizes v4-shaped media for the listing', async () => {
		connect();
		const fetchMock = vi.fn(async (input, options) => {
			const url = new URL(input);
			expect(url.searchParams.get('status')).toBe('published');
			expect(options.headers.Authorization).toBe('Bearer server-only-test-token');
			const page = Number(url.searchParams.get('pagination[page]'));
			return Response.json({
				data: [
					{
						id: page,
						attributes: {
							title: `Blog ${page}`,
							coverImage: { data: { attributes: { url: '/cover.jpg' } } }
						}
					}
				],
				meta: { pagination: { page, pageCount: 2 } }
			});
		});
		vi.stubGlobal('fetch', fetchMock);
		const result = await cmsBlogFeed('blog');
		expect(result.map((item) => item.title)).toEqual(['Blog 1', 'Blog 2']);
		expect(result[0].coverImage.url).toBe('https://cms.example.com/cover.jpg');
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(JSON.stringify(result)).not.toContain('server-only-test-token');
	});
	it('does not return a partial archive when a subsequent CMS page fails', async () => {
		connect();
		vi.stubGlobal(
			'fetch',
			vi
				.fn()
				.mockResolvedValueOnce(
					Response.json({ data: [{ title: 'First page' }], meta: { pagination: { pageCount: 2 } } })
				)
				.mockResolvedValueOnce(new Response('', { status: 503 }))
		);
		await expect(cmsBlogFeed('blog')).rejects.toThrow('CMS returned 503');
	});
	it('rejects unknown types without making a CMS request', async () => {
		connect();
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		await expect(cmsBlogFeed('../users')).rejects.toThrow('Unknown content type');
		expect(fetchMock).not.toHaveBeenCalled();
	});
});
