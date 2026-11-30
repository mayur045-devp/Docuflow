import crypto from 'node:crypto';
import {
	filterContentTypes,
	requireContentTypeAccess,
	isSuperAdmin
} from '$lib/server/security/permissions.js';
import { normalizeContentType } from '$lib/server/schema/normalize.js';
import { json } from '@sveltejs/kit';
import { resolveAvailableSchemas, getContentTypeSchema } from '$lib/server/schema/resolve.js';
import { registerUploadedSchema, getUploadedSchemaUid } from '$lib/server/schema/loader-upload.js';
import { getActiveConnection } from '$lib/server/strapi/connection.js';

export async function GET({ url, locals }) {
	const forceRefresh = url.searchParams.get('refresh') === 'true';
	const targetUid = url.searchParams.get('uid');
	if (targetUid) requireContentTypeAccess(locals.session, targetUid);
	const active = getActiveConnection();

	try {
		const resolved = await resolveAvailableSchemas({ forceRefresh });
		const contentTypes = filterContentTypes(locals.session, resolved.contentTypes);

		let selectedSchema = null;
		let fingerprint = null;
		if (targetUid) {
			selectedSchema = await getContentTypeSchema(targetUid, { forceRefresh });
			if (selectedSchema) {
				fingerprint = crypto
					.createHash('sha256')
					.update(JSON.stringify(selectedSchema.attributes || {}))
					.digest('hex');
			}
		}

		return json({
			source: resolved.source,
			strapiUrl: resolved.normalizedUrl || active.strapiUrl,
			strapiVersion: resolved.strapiVersion || '5',
			contentTypesCount: Object.keys(contentTypes).length,
			componentsCount: resolved.componentsCount || 0,
			contentTypes,
			selectedSchema,
			fingerprint
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		return json(
			{
				error: {
					code: 'SCHEMA_DISCOVERY_FAILED',
					message,
					strapiUrl: active.strapiUrl
				}
			},
			{ status: 502 }
		);
	}
}

export async function POST({ request, locals }) {
	let body;
	try {
		body = await request.json();
	} catch {
		return json(
			{ error: { code: 'INVALID_JSON', message: 'Invalid JSON payload' } },
			{ status: 400 }
		);
	}

	const { schema, components } = body || {};
	if (!schema || !schema.attributes) {
		return json(
			{ error: { code: 'INVALID_SCHEMA', message: 'Schema must contain attributes definition.' } },
			{ status: 400 }
		);
	}

	const uid = getUploadedSchemaUid(schema);
	requireContentTypeAccess(locals.session, uid);
	if (!isSuperAdmin(locals.session)) {
		// An allowed UID must not be used to register an endpoint for another collection.
		const canonical = await getContentTypeSchema(uid);
		const candidate = normalizeContentType({ ...schema, uid }, components || {});
		if (
			!canonical ||
			['uid', 'kind', 'singularName', 'pluralName'].some((key) => candidate[key] !== canonical[key])
		) {
			return json(
				{
					error: {
						code: 'SCHEMA_TARGET_MISMATCH',
						message: 'Use a schema matching the allowed content type in the connected CMS.'
					}
				},
				{ status: 403 }
			);
		}
	}
	const normalized = registerUploadedSchema(schema, components || {});
	return json({
		success: true,
		contentType: normalized
	});
}
