import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { json } from '@sveltejs/kit';
import { actionLimiter } from '$lib/server/security/rate-limit.js';
import {
	getJob,
	getReview,
	getExtraction,
	getJobImage,
	saveResult,
	updateJobState,
	getResult
} from '$lib/server/jobs/store.js';
import { getContentTypeSchema } from '$lib/server/schema/resolve.js';
import { validateContentData } from '$lib/server/schema/to-zod.js';
import { getStrapiAdapter } from '$lib/server/strapi/adapter.js';
import { buildStrapiPayload, verifyImportedEntry } from '$lib/server/mapping/build-payload.js';
import { ensureUniqueSlug } from '$lib/server/mapping/slug.js';
import { JobMediaManager } from '$lib/server/strapi/media.js';

function normalizeKey(value) {
	return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function ensureAuthorDataFallback(data, schema) {
	const attributes = schema?.attributes || {};
	const authorField = Object.keys(attributes).find((key) => normalizeKey(key) === 'authordata');
	const authorSchema = authorField && attributes[authorField]?.schema;
	if (!authorField || !authorSchema?.attributes) return;

	const author = data[authorField] && typeof data[authorField] === 'object' ? data[authorField] : {};
	const authorAttrs = authorSchema.attributes;
	const field = (alias) => Object.keys(authorAttrs).find((key) => normalizeKey(key) === alias);
	const setText = (alias, fallback) => {
		const key = field(alias);
		if (key) author[key] = fallback;
	};
	setText('title', 'Author');
	setText('authorname', 'Neerav Singh');
	setText('authordesignation', 'Technical Product Specialist');

	const imageKey = Object.keys(authorAttrs).find((key) => ['authorimage', 'image'].includes(normalizeKey(key)));
	if (imageKey) {
		const image = {
			$docImage: 'static-author-image',
			id: 'static-author-image',
			name: 'AuthorImage.png',
			url: '/AuthorImage.png',
			mime: 'image/png',
			alternativeText: 'Neerav Singh'
		};
		author[imageKey] = authorAttrs[imageKey].multiple ? [image] : image;
	}
	data[authorField] = author;
}

export async function POST({ params, request, getClientAddress }) {
	const ip = getClientAddress ? getClientAddress() : '127.0.0.1';
	const rateCheck = actionLimiter.check(ip);
	if (!rateCheck.allowed) {
		return json(
			{
				error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests. Please wait a moment.' }
			},
			{ status: 429 }
		);
	}

	const { id } = params;
	const job = getJob(id);

	if (!job) {
		return json({ error: { code: 'NOT_FOUND', message: `Job ${id} not found` } }, { status: 404 });
	}

	// Idempotency guard: if already imported, return stored result
	if (job.state === 'imported') {
		const existingResult = getResult(id);
		return json({
			idempotent: true,
			...existingResult
		});
	}

	let body;
	try {
		body = await request.json();
	} catch {
		body = {};
	}

	const approved = Boolean(body.approved);
	const dryRun = Boolean(body.dryRun);
	const onDuplicate = body.onDuplicate || 'cancel'; // 'cancel' | 'create_new' | 'update'
	const publish = Boolean(body.publish); // Drafts by default

	// Mandatory human review approval before importing
	if (!approved && !dryRun) {
		return json(
			{
				error: {
					code: 'APPROVAL_REQUIRED',
					message: 'Human approval is mandatory before creating entries in Strapi.'
				}
			},
			{ status: 400 }
		);
	}

	// Retrieve data from review or extraction
	const review = getReview(id);
	const extraction = getExtraction(id);
	const sourceData = review?.data || extraction?.data;

	if (!sourceData) {
		return json(
			{ error: { code: 'NO_DATA', message: 'No reviewed data available for import.' } },
			{ status: 400 }
		);
	}

	const schema = await getContentTypeSchema(job.contentTypeUid, { forceRefresh: true });
	if (!schema) {
		return json(
			{
				error: {
					code: 'SCHEMA_NOT_FOUND',
					message: `Target content type "${job.contentTypeUid}" was not found in Strapi. It may have been renamed or deleted.`
				}
			},
			{ status: 404 }
		);
	}

	// Ensure the fixed author component values and portrait survive saved or
	// older reviews, and always bind the portrait to the component image field.
	ensureAuthorDataFallback(sourceData, schema);

	// Schema synchronization check: verify schema has not changed since extraction
	const currentFingerprint = crypto
		.createHash('sha256')
		.update(JSON.stringify(schema.attributes || {}))
		.digest('hex');

	if (
		extraction?.schemaFingerprint &&
		extraction.schemaFingerprint !== currentFingerprint &&
		!body.force
	) {
		return json(
			{
				schemaChanged: true,
				error: {
					code: 'SCHEMA_MODIFIED',
					message: `The schema for "${schema.displayName || job.contentTypeUid}" was modified in Strapi since document extraction. Please revalidate your reviewed fields.`
				}
			},
			{ status: 409 }
		);
	}

	// Strip any extra properties from sourceData that are NOT in the target Strapi schema
	const validAttributes = new Set(Object.keys(schema.attributes || {}));
	for (const key of Object.keys(sourceData)) {
		if (!validAttributes.has(key)) {
			delete sourceData[key];
		}
	}

	// Check required fields
	if (!dryRun) {
		const missingRequired = [];
		for (const [attrName, attr] of Object.entries(schema.attributes || {})) {
			if (attr.required && !attr.manualOnly) {
				const val = sourceData[attrName];
				const isEmpty =
					val === undefined ||
					val === null ||
					(typeof val === 'string' && val.trim() === '') ||
					(Array.isArray(val) && val.length === 0);
				if (isEmpty) {
					missingRequired.push(attrName);
				}
			}
		}

		if (missingRequired.length > 0) {
			const fieldsList = missingRequired.map((f) => `"${f}"`).join(', ');
			const message =
				missingRequired.length === 1
					? `Import cannot complete because the Strapi field "${missingRequired[0]}" is required, but the uploaded document does not contain a ${missingRequired[0]} value.`
					: `Import cannot complete because the Strapi fields ${fieldsList} are required, but the uploaded document does not contain values for them.`;
			return json(
				{
					error: {
						code: 'MISSING_REQUIRED_FIELDS',
						message,
						details: missingRequired.map((f) => ({
							path: f,
							message: `Field "${f}" is required by Strapi.`
						}))
					}
				},
				{ status: 400 }
			);
		}
	}

	// Server-side validation against schema
	const validation = validateContentData(schema, sourceData);
	if (!validation.valid && !dryRun) {
		return json(
			{
				error: {
					code: 'VALIDATION_FAILED',
					message: 'Data failed schema validation.',
					details: validation.issues
				}
			},
			{ status: 400 }
		);
	}

	let adapter;
	try {
		adapter = await getStrapiAdapter();
	} catch (adapterErr) {
		const msg = adapterErr instanceof Error ? adapterErr.message : String(adapterErr);
		return json(
			{
				error: {
					code: 'STRAPI_CONNECTION_ERROR',
					message: msg
				}
			},
			{ status: 502 }
		);
	}

	const isSingleType = schema.kind === 'singleType';
	const endpoint = isSingleType ? schema.singularName : (schema.pluralName || `${schema.singularName}s`);

	console.log(`[STRAPI] Selected Content Type: ${schema.displayName || schema.singularName}`);
	console.log(`[STRAPI] Type: ${isSingleType ? 'Single Type' : 'Collection Type'}`);
	console.log(`[STRAPI] API ID: ${endpoint}`);

	// Duplicate detection: check by slug and title (collection types only)
	const slugToCheck = sourceData.slug;
	const titleToCheck = sourceData.title;
	let existingEntry = null;

	if (!isSingleType && (slugToCheck || titleToCheck)) {
		try {
			if (slugToCheck) {
				existingEntry = await adapter.findByField(endpoint, 'slug', slugToCheck);
			}
			if (!existingEntry && titleToCheck) {
				existingEntry = await adapter.findByField(endpoint, 'title', titleToCheck);
			}
		} catch (dupErr) {
			if (dryRun) {
				console.warn('Dry run: Strapi duplicate check skipped:', dupErr);
			} else {
				console.error('Strapi duplicate check failed:', dupErr);
				const is404 = dupErr && /** @type {any} */ (dupErr).status === 404;
				const is401 = dupErr && /** @type {any} */ (dupErr).status === 401;
				const msg = is404
					? `Strapi collection endpoint "/api/${endpoint}" was not found (404 Not Found). Please verify that the collection type exists and is accessible in your Strapi CMS.`
					: is401
						? 'Strapi authentication failed (401 Unauthorized). Please verify that STRAPI_API_TOKEN in your .env file is valid.'
						: dupErr instanceof Error
							? dupErr.message
							: String(dupErr);
				return json(
					{
						error: {
							code: is404
								? 'STRAPI_ENDPOINT_NOT_FOUND'
								: is401
									? 'STRAPI_UNAUTHORIZED'
									: 'STRAPI_CONNECTION_ERROR',
							message: msg
						}
					},
					{ status: is404 ? 404 : is401 ? 401 : 502 }
				);
			}
		}
	}

	if (existingEntry) {
		if (onDuplicate === 'cancel' && !dryRun) {
			return json({
				duplicate: true,
				existing: {
					id: existingEntry.id,
					documentId: existingEntry.documentId,
					title: existingEntry.attributes?.title || titleToCheck,
					slug: existingEntry.attributes?.slug || slugToCheck
				},
				message:
					'This entry already exists in Strapi. Choose to update the draft, create a new entry with an auto-suffixed slug, or cancel.'
			});
		}
	}

	// Handle slug collision if create_new requested
	if (existingEntry && onDuplicate === 'create_new') {
		try {
			sourceData.slug = await ensureUniqueSlug({
				endpoint,
				baseSlug: slugToCheck || 'entry',
				adapter
			});
		} catch (slugErr) {
			console.error('Slug uniqueness check failed:', slugErr);
		}
	}

	// Media resolution & upload (recursive across top-level and components)
	const mediaManager = new JobMediaManager();
	const resolvedMedia = [];

	/**
	 * Recursively resolves and uploads embedded document images (img-X)
	 * @param {any} dataObj
	 * @param {Record<string, any>} schemaAttributes
	 * @param {string} [currentPath='']
	 */
	async function resolveAndUploadMedia(dataObj, schemaAttributes, currentPath = '') {
		if (!dataObj || typeof dataObj !== 'object') return;
		for (const [key, attr] of Object.entries(schemaAttributes || {})) {
			const val = dataObj[key];
			const fieldPath = currentPath ? `${currentPath}.${key}` : key;
			if (!val) continue;

			// Rich-text and blocks fields can contain document image references. Upload
			// those binaries and replace the private docimg:// reference with the
			// returned Strapi URL before the version-specific payload conversion.
			if (typeof val === 'string' && val.includes('docimg://')) {
				const imageIds = [...new Set([...val.matchAll(/docimg:\/\/(img-[\w-]+)/g)].map((match) => match[1]))];
				let resolvedValue = val;
				for (const imageId of imageIds) {
					const imgFile = getJobImage(id, imageId);
					if (!imgFile) continue;
					if (dryRun) {
						resolvedMedia.push({ field: fieldPath, imageId, status: 'ready_for_upload' });
						continue;
					}
					const uploaded = await mediaManager.uploadOrGet(imgFile.buffer, {
						filename: `${sourceData.slug || 'media'}-${imageId}.${imgFile.mime.includes('jpeg') ? 'jpg' : 'png'}`,
						mimeType: imgFile.mime,
						altText: sourceData.title || imageId
					});
					resolvedValue = resolvedValue.replaceAll(`docimg://${imageId}`, uploaded.url);
					resolvedMedia.push({ field: fieldPath, imageId, uploadedId: uploaded.id });
				}
				dataObj[key] = resolvedValue;
			}

			if (attr.type === 'media') {
				if (Array.isArray(val)) {
					const uploadedIds = [];
					for (let i = 0; i < val.length; i++) {
						const item = val[i];
						const imgId = typeof item === 'object' && item !== null
							? item.$docImage || item.id || ''
							: String(item);
						if (imgId === 'static-author-image') {
							if (dryRun) {
								resolvedMedia.push({ field: `${fieldPath}.${i}`, imageId: 'AuthorImage.png', status: 'ready_for_upload' });
							} else {
								const imageBuffer = await readFile(path.resolve(process.cwd(), 'static', 'AuthorImage.png'));
								const uploaded = await mediaManager.uploadOrGet(imageBuffer, {
									filename: 'AuthorImage.png',
									mimeType: 'image/png',
									altText: 'Neerav Singh'
								});
								uploadedIds.push(uploaded.id);
								resolvedMedia.push({ field: `${fieldPath}.${i}`, imageId: 'AuthorImage.png', uploadedId: uploaded.id });
							}
						} else if (typeof imgId === 'string' && imgId.startsWith('img-')) {
							const imgFile = getJobImage(id, imgId);
							if (imgFile) {
								if (!dryRun) {
									const uploaded = await mediaManager.uploadOrGet(imgFile.buffer, {
										filename: `${sourceData.slug || 'media'}-${imgId}.${imgFile.mime.includes('jpeg') ? 'jpg' : 'png'}`,
										mimeType: imgFile.mime,
										altText: sourceData.title || imgId
									});
									uploadedIds.push(uploaded.id);
									resolvedMedia.push({ field: `${fieldPath}.${i}`, imageId: imgId, uploadedId: uploaded.id });
								} else {
									resolvedMedia.push({ field: `${fieldPath}.${i}`, imageId: imgId, status: 'ready_for_upload' });
								}
							}
						} else if (typeof imgId === 'number' || /^\d+$/.test(String(imgId))) {
							uploadedIds.push(Number(imgId));
						}
					}
					if (!dryRun) {
						dataObj[key] = uploadedIds;
					}
				} else {
					const imageId = typeof val === 'object' && val !== null
						? val.$docImage || val.id || ''
						: String(val);
					if (imageId === 'static-author-image') {
						if (!dryRun) {
							const imageBuffer = await readFile(path.resolve(process.cwd(), 'static', 'AuthorImage.png'));
							const uploaded = await mediaManager.uploadOrGet(imageBuffer, {
								filename: 'AuthorImage.png',
								mimeType: 'image/png',
								altText: 'Neerav Singh'
							});
							dataObj[key] = uploaded.id;
							resolvedMedia.push({ field: fieldPath, imageId: 'AuthorImage.png', uploadedId: uploaded.id });
						} else {
							resolvedMedia.push({ field: fieldPath, imageId: 'AuthorImage.png', status: 'ready_for_upload' });
						}
					} else if (typeof imageId === 'string' && imageId.startsWith('img-')) {
						const imgFile = getJobImage(id, imageId);
						if (imgFile) {
							if (!dryRun) {
								const uploaded = await mediaManager.uploadOrGet(imgFile.buffer, {
									filename: `${sourceData.slug || 'media'}-${imageId}.${imgFile.mime.includes('jpeg') ? 'jpg' : 'png'}`,
									mimeType: imgFile.mime,
									altText: sourceData.title || imageId
								});
								dataObj[key] = attr.multiple ? [uploaded.id] : uploaded.id;
								resolvedMedia.push({ field: fieldPath, imageId, uploadedId: uploaded.id });
							} else {
								resolvedMedia.push({ field: fieldPath, imageId, status: 'ready_for_upload' });
							}
						} else {
							dataObj[key] = attr.multiple ? [] : null;
						}
					}
				}
			} else if (attr.type === 'component') {
				if (attr.repeatable && Array.isArray(val)) {
					for (let idx = 0; idx < val.length; idx++) {
						await resolveAndUploadMedia(val[idx], attr.schema?.attributes, `${fieldPath}.${idx}`);
					}
				} else if (typeof val === 'object') {
					await resolveAndUploadMedia(val, attr.schema?.attributes, fieldPath);
				}
			}
		}
	}

	await resolveAndUploadMedia(sourceData, schema.attributes);

	// Build final payload formatted by version adapter
	const isUpdating = isSingleType || Boolean(existingEntry && onDuplicate === 'update');
	const { payload, warnings } = buildStrapiPayload(sourceData, schema, adapter, {
		isUpdate: isUpdating
	});

	if (dryRun) {
		return json({
			dryRun: true,
			payload,
			resolvedMedia,
			duplicateDetected: Boolean(existingEntry),
			existingEntry: existingEntry
				? { id: existingEntry.id, documentId: existingEntry.documentId }
				: null,
			warnings
		});
	}

	// Real import execution
	updateJobState(id, 'importing');

	try {
		const method = isUpdating && existingEntry ? 'PUT' : (isSingleType ? 'PUT' : 'POST');
		console.log(`[STRAPI] Importing content...`);
		console.log(`Selected content type UID: ${schema.uid}`);
		console.log(`Selected API ID: ${endpoint}`);
		console.log(`Selected kind: ${schema.kind || 'collectionType'}`);
		console.log(`Selected schema ID: ${schema.uid}`);
		console.log(`Import endpoint: /api/${endpoint}`);
		console.log(`HTTP method: ${method}`);

		let resultEntry;
		if (isUpdating && existingEntry) {
			const targetId = existingEntry.documentId || existingEntry.id;
			resultEntry = await adapter.update(endpoint, targetId, payload, { draft: !publish, isSingleType });
		} else {
			resultEntry = await adapter.create(endpoint, payload, { draft: !publish, isSingleType });
		}

		if (publish) {
			const publishTarget = resultEntry.documentId || resultEntry.id;
			await adapter.publish(endpoint, publishTarget, { isSingleType });
		}

		const adminUrl = adapter.adminLink(resultEntry, schema.singularName, schema.kind, schema.uid);
		console.log(`[STRAPI] Import successful: entryId=${resultEntry.id}, documentId=${resultEntry.documentId || 'n/a'}`);

		// Post-import verification: verify document values mapped and missing fields cleared
		const verification = verifyImportedEntry({
			resultEntry,
			schema,
			sourceData,
			isUpdating,
			existingEntry
		});

		if (!verification.verified) {
			console.warn('[STRAPI] Post-import verification discrepancies:', verification.discrepancies);
			warnings.push(...verification.discrepancies);
		} else {
			console.log(`[STRAPI] Post-import verification passed (${verification.checksCount} checks passed).`);
		}

		const finalResult = {
			success: true,
			entryId: resultEntry.id,
			documentId: resultEntry.documentId,
			adminUrl,
			draft: !publish,
			warnings,
			verification: {
				verified: verification.verified,
				discrepancies: verification.discrepancies
			},
			timestamp: new Date().toISOString()
		};

		saveResult(id, finalResult);
		updateJobState(id, 'imported', {
			strapiEntryId: resultEntry.id,
			strapiDocumentId: resultEntry.documentId,
			strapiAdminUrl: adminUrl
		});

		return json(finalResult);
	} catch (err) {
		const is401 = err && /** @type {any} */ (err).status === 401;
		const is404 = err && /** @type {any} */ (err).status === 404;
		const is400 = err && /** @type {any} */ (err).status === 400;
		const typeLabel = isSingleType ? 'Single Type' : 'Collection Type';
		const apiId = isSingleType ? schema.singularName : (schema.pluralName || `${schema.singularName}s`);

		let errMsg;
		if (is401) {
			errMsg = `Strapi authentication failed (401 Unauthorized). Please verify that STRAPI_API_TOKEN in your .env file is valid and has appropriate permissions.`;
		} else if (is404) {
			errMsg = `Strapi ${typeLabel} endpoint "/api/${endpoint}" was not found (404 Not Found). Please verify that the ${typeLabel.toLowerCase()} "${schema.displayName || schema.singularName}" exists (API ID: "${apiId}") in your Strapi CMS.`;
		} else if (is400) {
			const errDetails = /** @type {any} */ (err).details;
			const fieldIssues = errDetails?.issues?.length
				? errDetails.issues.map((i) => (i.path ? `Field: "${i.path}" - ${i.message}` : i.message)).join('\n')
				: null;
			errMsg = fieldIssues
				? `Strapi import failed\nStatus: 400\nEndpoint: /api/${endpoint}\n${fieldIssues}`
				: `Strapi import failed (400 Bad Request)\nStatus: 400\nEndpoint: /api/${endpoint}\nMessage: ${err instanceof Error ? err.message : String(err)}`;
		} else {
			errMsg = err instanceof Error ? err.message : String(err);
		}

		console.error(`[STRAPI] Import failed for job ${id}:`, errMsg);

		updateJobState(id, 'failed', { error: errMsg });
		return json(
			{
				error: {
					code: is401 ? 'STRAPI_UNAUTHORIZED' : is404 ? 'STRAPI_ENDPOINT_NOT_FOUND' : 'STRAPI_IMPORT_ERROR',
					message: errMsg,
					details: (err && /** @type {any} */ (err).details) || undefined
				}
			},
			{ status: (err && /** @type {any} */ (err).status) || 500 }
		);
	}
}
