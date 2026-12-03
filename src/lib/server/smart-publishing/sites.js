import fs from 'node:fs';
import path from 'node:path';
import { strapiNetworkFetch } from '../strapi/destination.js';
import { signPreview } from './preview-auth.js';

function settings(website, uid) {
	const file = path.resolve('config/smart-publishing-sites.json');
	const all = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
	const localSite = process.env.DOCUFLOW_TITAN_SITE_URL;
	const local = localSite
		? {
				pageUrl: `${localSite}/content/{slug}?type=${encodeURIComponent(uid.split('::')[1]?.split('.')[0] || 'blog')}`,
				previewUrl: `${localSite}/docuflow-preview/{pageId}`,
				sectionPreviewUrl: `${localSite}/docuflow-preview/{pageId}?view=section`,
				rendering: 'dynamic'
			}
		: {};
	return {
		...local,
		...Object.fromEntries(Object.entries(all[website] || {}).filter(([, value]) => value !== '')),
		...all[website]?.contentTypes?.[uid]
	};
}

function expand(template, page) {
	if (!template) return '';
	const values = {
		slug: page.payload.slug || '',
		documentId: page.entry?.documentId || page.entry?.id || '',
		pageId: page.id
	};
	const result = template.replace(/\{(slug|documentId|pageId)\}/g, (_, key) =>
		encodeURIComponent(values[key])
	);
	const url = new URL(result);
	if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
		throw new Error('Invalid website URL configuration.');
	return url.href;
}

function previewLink(template, page) {
	let previewUrl = expand(template, page);
	if (previewUrl) {
		const url = new URL(previewUrl),
			expires = Date.now() + 10 * 60 * 1000;
		const signature = signPreview(page.id, url.origin, expires);
		if (signature) {
			url.searchParams.set('expires', String(expires));
			url.searchParams.set('signature', signature);
			url.searchParams.set('siteOrigin', url.origin);
			previewUrl = url.href;
		} else previewUrl = '';
	}
	return previewUrl;
}

export function pageLinks(page) {
	const config = settings(page.website, page.contentTypeUid);
	return {
		websiteUrl: expand(config.pageUrl, page),
		previewUrl: previewLink(config.previewUrl, page),
		sectionPreviewUrl: previewLink(config.sectionPreviewUrl, page)
	};
}

export function previewOrigins() {
	const file = path.resolve('config/smart-publishing-sites.json');
	const config = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
	const origins = new Set();
	if (process.env.DOCUFLOW_TITAN_SITE_URL)
		origins.add(new URL(process.env.DOCUFLOW_TITAN_SITE_URL).origin);
	for (const site of Object.values(config)) {
		for (const item of [site, ...Object.values(site.contentTypes || {})]) {
			for (const template of [item.previewUrl, item.sectionPreviewUrl])
				if (template) origins.add(new URL(template).origin);
		}
	}
	return [...origins].join(' ');
}

export async function refreshWebsite(page) {
	const config = settings(page.website, page.contentTypeUid);
	if (config.rendering === 'dynamic')
		return {
			status: 'requested',
			message: 'Saved in Strapi. The connected website reads published content on each request.'
		};
	if (!config.revalidateUrl)
		return {
			status: 'not_configured',
			message: 'Saved in Strapi. Website refresh is not configured.'
		};
	try {
		const headers = { 'Content-Type': 'application/json' };
		if (config.revalidateSecretEnv) {
			const secret = process.env[config.revalidateSecretEnv];
			if (!secret) throw new Error('Website refresh credential is missing.');
			headers['Authorization'] = `Bearer ${secret}`;
		}
		// Reuse DNS/private-network and redirect protection. No browser-provided URLs.
		const res = await strapiNetworkFetch(
			config.revalidateUrl,
			{
				method: 'POST',
				headers,
				body: JSON.stringify({
					event: 'docuflow.publish',
					website: page.website,
					uid: page.contentTypeUid,
					documentId: page.entry?.documentId || page.entry?.id,
					slug: page.payload.slug
				})
			},
			new URL(config.revalidateUrl).origin
		);
		if (!res.ok) throw new Error(`Website refresh returned ${res.status}.`);
		return { status: 'requested', message: 'Saved in Strapi. Website refresh requested.' };
	} catch {
		return {
			status: 'failed',
			message: 'Saved in Strapi, but website refresh failed. Retry refresh.'
		};
	}
}
