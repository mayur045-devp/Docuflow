import { json } from '@sveltejs/kit';
import { loadSmartPublishingSchemas } from '$lib/server/recognition/schema-loader.js';
import { requireContentTypeAccess } from '$lib/server/security/permissions.js';
import { resolveRecognitionProfile } from '$lib/server/recognition/profiles.js';
import { validateProcessedDocument } from '$lib/server/recognition/validator.js';
import { getEnv } from '$lib/server/env.js';

/**
 * POST /api/smart-publishing/revalidate
 * Re-runs Phase 10 validation on a user-edited mapped payload without modifying
 * the original document extraction results.
 */
export async function POST({ request, locals }) {
	if (!locals.session) {
		return json({ error: 'Authentication required' }, { status: 401 });
	}

	let body;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Invalid JSON request body' }, { status: 400 });
	}

	const website = String(body?.website || '12thWonder').trim();
	const contentTypeUid = String(body?.contentTypeUid || '').trim();
	if (!contentTypeUid) {
		return json({ error: 'contentTypeUid is required' }, { status: 400 });
	}

	try {
		requireContentTypeAccess(locals.session, contentTypeUid);
	} catch (err) {
		return json({ error: err?.message || 'Forbidden' }, { status: err?.status || 403 });
	}

	const schemaResult = await loadSmartPublishingSchemas(locals.session, { website });
	const ctEntry = schemaResult.contentTypes.find((c) => c.uid === contentTypeUid);
	if (!ctEntry || !ctEntry.schema) {
		return json(
			{ error: `Content type "${contentTypeUid}" is not available for website "${website}".` },
			{ status: 400 }
		);
	}

	const editedPayload = body?.payload && typeof body.payload === 'object' ? body.payload : {};
	const prevMapping =
		body?.mappingResult && typeof body.mappingResult === 'object' ? body.mappingResult : {};
	const prevPayload = prevMapping.payload || {};

	// Update fieldMappings provenance for any manually edited fields
	const updatedFieldMappings = [...(prevMapping.fieldMappings || [])];
	for (const key of Object.keys(editedPayload)) {
		const changed = JSON.stringify(editedPayload[key]) !== JSON.stringify(prevPayload[key]);
		if (changed) {
			const idx = updatedFieldMappings.findIndex((f) => f.destinationPath === key);
			if (idx >= 0) {
				updatedFieldMappings[idx] = {
					...updatedFieldMappings[idx],
					value: editedPayload[key],
					mappingMethod: 'manually_edited'
				};
			} else {
				updatedFieldMappings.push({
					destinationPath: key,
					value: editedPayload[key],
					sourceBlockIds: [],
					mappingMethod: 'manually_edited',
					errors: []
				});
			}
		}
	}

	// Recompute unresolvedFields after manual edits
	const attrs = ctEntry.schema.attributes || {};
	const updatedUnresolved = (prevMapping.unresolvedFields || []).filter((u) => {
		const val = editedPayload[u.field];
		if (val === null || val === undefined || val === '') return true;
		if (Array.isArray(val) && val.length === 0) return true;
		return false;
	});

	// Sync universalDoc title if user manually edited title/headline/eventName
	const universalDoc = body?.universalDoc ? { ...body.universalDoc } : null;
	if (universalDoc) {
		const titleKey = Object.keys(attrs).find((k) =>
			['title', 'headline', 'eventname'].includes(k.toLowerCase().replace(/[^a-z0-9]/g, ''))
		);
		if (titleKey && typeof editedPayload[titleKey] === 'string' && editedPayload[titleKey].trim()) {
			universalDoc.metadata = {
				...universalDoc.metadata,
				title: {
					...(universalDoc.metadata?.title || {}),
					text: editedPayload[titleKey].trim()
				}
			};
		}
	}

	const updatedMappingResult = {
		...prevMapping,
		payload: editedPayload,
		fieldMappings: updatedFieldMappings,
		unresolvedFields: updatedUnresolved
	};

	const profile = resolveRecognitionProfile(contentTypeUid, website, ctEntry.schema);
	const env = getEnv();

	const validation = validateProcessedDocument({
		richModel: body?.richModel || null,
		universalDoc,
		mappingResult: updatedMappingResult,
		contentTypeDef: ctEntry.schema,
		profile,
		session: locals.session,
		website,
		documentSha256: body?.documentSha256 || '',
		checkStoredJobs: true,
		strapiDestinationUrl: env.STRAPI_URL || ''
	});

	return json({
		mappingResult: updatedMappingResult,
		universalDoc,
		validation
	});
}
