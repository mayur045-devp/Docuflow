import crypto from 'node:crypto';
import { json } from '@sveltejs/kit';
import {
	readPage,
	changePage,
	checkpoint,
	writePage,
	problem
} from '$lib/server/smart-publishing/store.js';
import { publicPage } from '$lib/server/smart-publishing/publisher.js';
import { validateImageAsset } from '$lib/server/recognition/media-planner.js';

export function GET({ params, url, locals }) {
	try {
		const page = readPage(params.id, locals.session);
		const asset = page.assets.find((a) => a.id === url.searchParams.get('asset'));
		if (!asset) throw problem(404, 'Image not found.');
		return new Response(Buffer.from(asset.base64, 'base64'), {
			headers: {
				'Content-Type': asset.mimeType,
				'Cache-Control': 'private, no-store',
				'X-Content-Type-Options': 'nosniff'
			}
		});
	} catch (err) {
		return json({ error: err.message }, { status: err.status || 500 });
	}
}

export async function POST({ params, request, locals }) {
	if (!locals.session) return json({ error: 'Please sign in.' }, { status: 401 });
	try {
		const form = await request.formData();
		const file = form.get('file');
		if (!file || typeof file === 'string' || !file.size || file.size > 15 * 1024 * 1024)
			throw problem(400, 'Choose an image smaller than 15 MB.');
		const buffer = Buffer.from(await file.arrayBuffer());
		const checked = validateImageAsset({ buffer, filename: file.name, mimeType: file.type });
		if (!checked.valid) throw problem(422, checked.errors.join(' '));
		const page = await changePage(
			params.id,
			locals.session,
			Number(form.get('revision')),
			async (page) => {
				checkpoint(page, locals.session, 'Uploaded image');
				const asset = {
					id: crypto.randomUUID(),
					filename: file.name,
					mimeType: file.type,
					base64: buffer.toString('base64')
				};
				page.assets.push(asset);
				writePage(page);
				return { page: publicPage(page), assetId: asset.id };
			}
		);
		return json(page);
	} catch (err) {
		return json({ error: err.message }, { status: err.status || 500 });
	}
}
