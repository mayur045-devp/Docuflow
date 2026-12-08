import { error } from '@sveltejs/kit';
import { getActiveConnection, buildStrapiEndpointUrl, normalizeStrapiUrl } from '$lib/server/strapi/connection.js';
import { strapiNetworkFetch } from '$lib/server/strapi/destination.js';

const TRUSTED_MEDIA_CDN_HOSTS = [
	'res.cloudinary.com',
	'.cloudinary.com',
	'.amazonaws.com',
	'.digitaloceanspaces.com',
	'.imgix.net',
	'.strapiapp.com',
	'.media.strapiapp.com'
];

function isTrustedMediaHost(hostname) {
	const lower = (hostname || '').toLowerCase();
	return TRUSTED_MEDIA_CDN_HOSTS.some((pattern) =>
		pattern.startsWith('.') ? lower.endsWith(pattern) : lower === pattern
	);
}

/**
 * Proxies media assets from the active Strapi instance or trusted media CDNs (e.g. Cloudinary)
 * so thumbnails render securely in the browser without exposing Strapi credentials.
 */
export async function GET({ url }) {
	const rawPath = url.searchParams.get('path') || '';
	if (!rawPath) {
		throw error(400, 'Media path is required.');
	}

	const conn = getActiveConnection();
	const strapiUrl = normalizeStrapiUrl(conn.strapiUrl);
	if (!strapiUrl) {
		throw error(503, 'Strapi connection is not configured.');
	}

	const trimmed = rawPath.trim();
	const base = new URL(strapiUrl);

	if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
		let parsed;
		try {
			parsed = new URL(trimmed);
		} catch {
			throw error(400, 'Invalid media URL.');
		}

		if (parsed.origin === base.origin) {
			const targetUrl = buildStrapiEndpointUrl(strapiUrl, parsed.pathname + parsed.search);
			const headers = new Headers();
			if (conn.apiToken) {
				headers.set('Authorization', `Bearer ${conn.apiToken}`);
			}
			return proxyStream(targetUrl, headers, strapiUrl);
		}

		if (parsed.protocol === 'https:' && isTrustedMediaHost(parsed.hostname)) {
			// External CDN (e.g. Cloudinary): never attach Strapi API token
			return proxyStream(parsed.toString(), new Headers(), parsed.origin);
		}

		throw error(403, 'Media proxy only allows assets from the active Strapi instance or trusted media CDNs.');
	}

	const relativePath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
	const targetUrl = buildStrapiEndpointUrl(strapiUrl, relativePath);
	const headers = new Headers();
	if (conn.apiToken) {
		headers.set('Authorization', `Bearer ${conn.apiToken}`);
	}
	return proxyStream(targetUrl, headers, strapiUrl);
}

/**
 * @param {string} targetUrl
 * @param {Headers} headers
 * @param {string} allowedBaseUrl
 */
async function proxyStream(targetUrl, headers, allowedBaseUrl) {
	try {
		const upstream = await strapiNetworkFetch(targetUrl, { headers }, allowedBaseUrl);
		if (!upstream.ok) {
			throw error(upstream.status, 'Failed to load media asset.');
		}
		const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
		const buffer = await upstream.arrayBuffer();
		return new Response(buffer, {
			status: 200,
			headers: {
				'Content-Type': contentType,
				'Cache-Control': 'private, max-age=300'
			}
		});
	} catch (err) {
		if (err && typeof /** @type {any} */ (err).status === 'number') throw err;
		throw error(502, 'Unable to proxy media asset.');
	}
}
