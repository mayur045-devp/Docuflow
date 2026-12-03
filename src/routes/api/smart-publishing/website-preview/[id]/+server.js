import { json } from '@sveltejs/kit';
import { validPreview } from '$lib/server/smart-publishing/preview-auth.js';
import { readPage } from '$lib/server/smart-publishing/store.js';

export function GET({ params, url }) {
	if (!validPreview(params.id, url.searchParams))
		return json(
			{ error: 'Preview link expired or invalid. Reopen the page in DocuFlow.' },
			{ status: 403 }
		);
	try {
		const page = readPage(params.id, { role: 'super_admin' });
		const assetId = url.searchParams.get('asset');
		if (assetId) {
			const asset = page.assets.find((item) => item.id === assetId);
			if (!asset) return new Response(null, { status: 404 });
			return new Response(Buffer.from(asset.base64, 'base64'), {
				headers: { 'Content-Type': asset.mimeType, 'Cache-Control': 'private, no-store' }
			});
		}
		return json(
			{
				id: page.id,
				website: page.website,
				contentTypeDisplayName: page.contentTypeDisplayName,
				contentTypeUid: page.contentTypeUid,
				payload: page.payload,
				schema: page.schema,
				assets: page.assets.map(({ id, filename }) => ({
					id,
					filename,
					url: `${process.env.DOCUFLOW_PUBLIC_URL || url.origin}${url.pathname}?${new URLSearchParams({ ...Object.fromEntries(url.searchParams), asset: id })}`
				}))
			},
			{ headers: { 'Cache-Control': 'private, no-store' } }
		);
	} catch (err) {
		return json({ error: err.message }, { status: err.status || 500 });
	}
}
