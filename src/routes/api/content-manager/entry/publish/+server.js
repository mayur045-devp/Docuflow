import { json } from '@sveltejs/kit';
import { requirePublishAccess } from '$lib/server/security/permissions.js';
import { actionLimiter } from '$lib/server/security/rate-limit.js';
import { getContentTypeSchema } from '$lib/server/schema/resolve.js';
import { saveContentEntry } from '$lib/server/strapi/content-manager.js';
import { redact } from '$lib/server/security/redact.js';

export async function POST({ request, locals, getClientAddress }) {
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

	const { uid, id = null, data, expectedUpdatedAt = null, force = false } = body || {};
	if (!uid || typeof uid !== 'string') {
		return json(
			{ error: { code: 'MISSING_UID', message: 'Content type UID is required.' } },
			{ status: 400 }
		);
	}

	requirePublishAccess(locals.session, uid);

	try {
		const schema = await getContentTypeSchema(uid, { forceRefresh: true });
		if (!schema) {
			return json(
				{ error: { code: 'SCHEMA_NOT_FOUND', message: `Content type "${uid}" not found.` } },
				{ status: 404 }
			);
		}

		if (!schema.draftAndPublish) {
			return json(
				{
					error: {
						code: 'DRAFT_PUBLISH_NOT_SUPPORTED',
						message: `Content type "${schema.displayName}" does not support Draft & Publish.`
					}
				},
				{ status: 400 }
			);
		}

		const result = await saveContentEntry({
			schema,
			entryId: id,
			data,
			action: 'publish',
			expectedUpdatedAt,
			force: Boolean(force)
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
					code: anyErr?.errorCode || 'STRAPI_PUBLISH_FAILED',
					message: safeMsg,
					issues: anyErr?.issues || undefined,
					latestUpdatedAt: anyErr?.latestUpdatedAt || undefined
				}
			},
			{ status: httpStatus >= 400 && httpStatus < 600 ? httpStatus : 502 }
		);
	}
}
