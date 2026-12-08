import { json } from '@sveltejs/kit';
import {
	requireContentTypeAccess,
	requirePublishAccess
} from '$lib/server/security/permissions.js';
import { actionLimiter } from '$lib/server/security/rate-limit.js';
import { getContentTypeSchema } from '$lib/server/schema/resolve.js';
import { getContentEntryDetail, saveContentEntry } from '$lib/server/strapi/content-manager.js';
import { redact } from '$lib/server/security/redact.js';

export async function GET({ url, locals }) {
	const uid = url.searchParams.get('uid') || '';
	const id = url.searchParams.get('id') || null;
	const status = url.searchParams.get('status') === 'published' ? 'published' : 'draft';
	const forceRefresh = url.searchParams.get('refreshSchema') === 'true';

	if (!uid) {
		return json(
			{ error: { code: 'MISSING_UID', message: 'Content type UID is required.' } },
			{ status: 400 }
		);
	}

	requireContentTypeAccess(locals.session, uid);

	try {
		const schema = await getContentTypeSchema(uid, { forceRefresh });
		if (!schema) {
			return json(
				{ error: { code: 'SCHEMA_NOT_FOUND', message: `Content type "${uid}" not found.` } },
				{ status: 404 }
			);
		}

		if (schema.kind !== 'singleType' && !id) {
			return json(
				{ error: { code: 'MISSING_ID', message: 'Entry ID or documentId is required.' } },
				{ status: 400 }
			);
		}

		const entry = await getContentEntryDetail(schema, id, { status });
		if (!entry) {
			return json(
				{
					entry: null,
					schema,
					notFound: true
				},
				{ status: schema.kind === 'singleType' ? 200 : 404 }
			);
		}

		return json({
			entry,
			schema
		});
	} catch (err) {
		const safeMsg = redact(err instanceof Error ? err.message : String(err));
		const httpStatus =
			err && typeof /** @type {any} */ (err).status === 'number'
				? /** @type {any} */ (err).status
				: 502;
		return json(
			{
				error: {
					code: /** @type {any} */ (err)?.errorCode || 'STRAPI_ENTRY_FETCH_FAILED',
					message: safeMsg
				}
			},
			{ status: httpStatus >= 400 && httpStatus < 600 ? httpStatus : 502 }
		);
	}
}

async function handleWrite({ request, locals, getClientAddress }) {
	const ip = getClientAddress ? getClientAddress() : '127.0.0.1';
	const rateCheck = actionLimiter.check(ip);
	if (!rateCheck.allowed) {
		return json(
			{ error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests. Please wait a moment.' } },
			{ status: 429 }
		);
	}

	let body;
	try {
		body = await request.json();
	} catch {
		return json(
			{ error: { code: 'INVALID_JSON', message: 'Invalid JSON request body.' } },
			{ status: 400 }
		);
	}

	const {
		uid,
		id = null,
		data,
		action = 'save',
		expectedUpdatedAt = null,
		force = false,
		createSingle = false
	} = body || {};

	if (!uid || typeof uid !== 'string') {
		return json(
			{ error: { code: 'MISSING_UID', message: 'Content type UID is required.' } },
			{ status: 400 }
		);
	}

	if (action === 'publish') {
		requirePublishAccess(locals.session, uid);
	} else {
		requireContentTypeAccess(locals.session, uid);
	}

	try {
		const schema = await getContentTypeSchema(uid, { forceRefresh: true });
		if (!schema) {
			return json(
				{ error: { code: 'SCHEMA_NOT_FOUND', message: `Content type "${uid}" not found.` } },
				{ status: 404 }
			);
		}

		if (schema.kind !== 'singleType' && !id) {
			return json(
				{ error: { code: 'MISSING_ID', message: 'Entry ID or documentId is required.' } },
				{ status: 400 }
			);
		}

		if (action === 'publish' && !schema.draftAndPublish) {
			return json(
				{
					error: {
						code: 'DRAFT_PUBLISH_NOT_SUPPORTED',
						message: `Content type "${schema.displayName}" does not have Draft & Publish enabled.`
					}
				},
				{ status: 400 }
			);
		}

		const result = await saveContentEntry({
			schema,
			entryId: id,
			data,
			action,
			expectedUpdatedAt,
			force: Boolean(force),
			createSingle: Boolean(createSingle)
		});

		return json({
			success: true,
			...result
		});
	} catch (err) {
		const anyErr = /** @type {any} */ (err);
		const safeMsg = redact(err instanceof Error ? err.message : String(err));
		const httpStatus = typeof anyErr?.status === 'number' ? anyErr.status : 502;
		return json(
			{
				error: {
					code: anyErr?.errorCode || 'STRAPI_SAVE_FAILED',
					message: safeMsg,
					issues: anyErr?.issues || undefined,
					latestUpdatedAt: anyErr?.latestUpdatedAt || undefined
				}
			},
			{ status: httpStatus >= 400 && httpStatus < 600 ? httpStatus : 502 }
		);
	}
}

export async function PUT(event) {
	return handleWrite(event);
}

export async function POST(event) {
	return handleWrite(event);
}
