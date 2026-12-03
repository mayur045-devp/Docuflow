import { describe, it, expect } from 'vitest';
import {
	resourceCard,
	insertPreviewCard
} from '../integrations/titan-website/src/lib/resource-card.js';

describe('Website section preview', () => {
	it('maps Strapi fields into the same card used by the published homepage', () => {
		const payload = {
			title: 'A new blog',
			description: '<p>Readable &amp; clear</p>',
			coverImage: { url: 'https://cms.example.com/cover.jpg' }
		};
		const published = resourceCard(payload, { href: '/content/a-new-blog' });
		const draft = resourceCard(payload, { href: '/preview', preview: true });
		expect(draft.title).toBe(published.title);
		expect(draft.excerpt).toBe('Readable & clear');
		expect(draft.img).toBe(published.img);
		expect(draft.preview).toBe(true);
		expect(published.preview).toBe(false);
	});
	it('previews uploaded cover images without uploading or publishing them', () => {
		const card = resourceCard(
			{ title: 'Draft', coverImage: { localAsset: 'cover' } },
			{ assets: [{ id: 'cover', url: '/signed-preview-image' }], preview: true }
		);
		expect(card.img).toBe('/signed-preview-image');
		expect(card.imageField).toBe('coverImage');
	});
	it('inserts the new blog first and excludes its older published version', () => {
		const card = resourceCard({ title: 'Updated blog' }, { preview: true });
		const neighbors = [
			{ title: 'Old version', slug: 'same-blog' },
			{ title: 'Other blog', slug: 'other' },
			{ title: 'Third blog', slug: 'third' },
			{ title: 'Fourth blog', slug: 'fourth' }
		];
		const result = insertPreviewCard(card, neighbors, 'same-blog');
		expect(result.map((item) => item.title)).toEqual(['Updated blog', 'Other blog', 'Third blog']);
		expect(neighbors).toHaveLength(4);
	});
	it('provides usable fallbacks and editable field paths for alternate schemas', () => {
		const card = resourceCard(
			{ headline: 'Headline', summary: 'Summary', featuredImage: [{ url: '/cover.jpg' }] },
			{ preview: true }
		);
		expect(card.titleField).toBe('headline');
		expect(card.excerptField).toBe('summary');
		expect(card.imageField).toBe('featuredImage');
		expect(card.img).toBe('/cover.jpg');
		expect(resourceCard({}).title).toBe('Untitled blog');
	});
	it('maps blog categories and dates without inventing a publication date', () => {
		const card = resourceCard({
			title: 'A blog',
			date: '2026-11-01',
			categoryname: ' Test Scheduling '
		});
		expect(card.categories).toEqual(['Test Scheduling']);
		expect(card.date).toBe('2026-11-01');
		expect(card.dateField).toBe('date');
		expect(resourceCard({}).date).toBe('');
		expect(resourceCard({ date: 'bad-date' }).date).toBe('');
		expect(
			resourceCard({ categories: [{ name: 'Reporting' }, { title: 'ALCOA' }] }).categories
		).toEqual(['Reporting', 'ALCOA']);
	});
	it('keeps the full archive for filtering and nine-card pagination', () => {
		const entries = Array.from({ length: 12 }, (_, i) => ({
			title: `Blog ${i}`,
			slug: `blog-${i}`
		}));
		const result = insertPreviewCard(
			resourceCard({ title: 'Replacement' }),
			entries,
			'blog-1',
			Infinity
		);
		expect(result).toHaveLength(12);
		expect(result.some((entry) => entry.title === 'Blog 1')).toBe(false);
		expect(result[0].title).toBe('Replacement');
	});
});
