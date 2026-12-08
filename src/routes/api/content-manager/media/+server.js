import { json } from '@sveltejs/kit';
import { uploadLimiter } from '$lib/server/security/rate-limit.js';
import { getEnv } from '$lib/server/env.js';
import { uploadMedia } from '$lib/server/strapi/media.js';
import { listStrapiMedia } from '$lib/server/strapi/content-manager.js';
import { redact } from '$lib/server/security/redact.js';

const ALLOWED_MEDIA_MIMES = new Set([
	'image/jpeg',
	'image/png',
	'image/webp',
	'image/gif',
	'image/svg+xml',
	'application/pdf',
	'video/mp4',
	'video/webm'
]);

export async function GET({ url }) {
	const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
	const pageSize = Math.min(48, Math.max(1, parseInt(url.searchParams.get('pageSize') || '24', 10) || 24));
	const search = url.searchParams.get('q') || '';

	try {
		const result = await listStrapiMedia({ page, pageSize, search });
		return json(result);
	} catch (err) {
		const safeMsg = redact(err instanceof Error ? err.message : String(err));
		return json(
			{ error: { code: 'MEDIA_LIST_FAILED', message: safeMsg } },
			{ status: 502 }
		);
	}
}

export async function POST({ request, getClientAddress }) {
	const ip = getClientAddress ? getClientAddress() : '127.0.0.1';
	const rateCheck = uploadLimiter.check(ip);
	if (!rateCheck.allowed) {
		return json(
			{ error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many uploads. Please wait a minute.' } },
			{ status: 429 }
		);
	}

	let formData;
	try {
		formData = await request.formData();
	} catch {
		return json(
			{ error: { code: 'INVALID_FORM_DATA', message: 'Malformed multipart upload.' } },
			{ status: 400 }
		);
	}

	const file = formData.get('file');
	const altText = String(formData.get('altText') || '');

	if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
		return json(
			{ error: { code: 'MISSING_FILE', message: 'No media file was provided.' } },
			{ status: 400 }
		);
	}

	const { MAX_UPLOAD_MB } = getEnv();
	const maxBytes = MAX_UPLOAD_MB * 1024 * 1024;
	const buffer = Buffer.from(await file.arrayBuffer());

	if (buffer.length === 0) {
		return json({ error: { code: 'EMPTY_FILE', message: 'Uploaded file is empty.' } }, { status: 400 });
	}
	if (buffer.length > maxBytes) {
		return json(
			{ error: { code: 'FILE_TOO_LARGE', message: `File exceeds maximum upload limit of ${MAX_UPLOAD_MB} MB.` } },
			{ status: 400 }
		);
	}

	const mimeType = file.type || 'application/octet-stream';
	if (!ALLOWED_MEDIA_MIMES.has(mimeType)) {
		return json(
			{
				error: {
					code: 'UNSUPPORTED_MEDIA_TYPE',
					message: `Unsupported file type "${mimeType}". Allowed: JPEG, PNG, WebP, GIF, SVG, PDF, MP4, WebM.`
				}
			},
			{ status: 400 }
		);
	}

	const safeName = (file.name || 'upload')
		.replace(/[/\\?%*:|"<>]/g, '-')
		.replace(/\.\.+/g, '.')
		.trim();

	try {
		const uploaded = await uploadMedia(buffer, {
			filename: safeName,
			mimeType,
			altText: altText || safeName
		});
		return json({ success: true, file: uploaded }, { status: 201 });
	} catch (err) {
		const safeMsg = redact(err instanceof Error ? err.message : String(err));
		return json({ error: { code: 'MEDIA_UPLOAD_FAILED', message: safeMsg } }, { status: 502 });
	}
}
