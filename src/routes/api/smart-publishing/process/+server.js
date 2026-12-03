import { json } from '@sveltejs/kit';
import { loadSmartPublishingSchemas } from '$lib/server/recognition/schema-loader.js';
import { requireContentTypeAccess } from '$lib/server/security/permissions.js';
import { validateDocx } from '$lib/server/security/docx-guard.js';
import { parseDocxRich } from '$lib/server/document/rich-parser.js';
import { resolveRecognitionProfile } from '$lib/server/recognition/profiles.js';
import {
	computeSchemaVersion,
	retrieveApprovedExamples,
	validateAndApplyApprovedExamples
} from '$lib/server/recognition/examples-store.js';
import { recognizeDocumentDeterministically } from '$lib/server/recognition/recognizer.js';
import { buildUniversalStructuredDocument } from '$lib/server/recognition/structured-doc.js';
import { mapDocumentToSchemaPayload } from '$lib/server/recognition/schema-mapper.js';
import { validateProcessedDocument } from '$lib/server/recognition/validator.js';
import { getEnv } from '$lib/server/env.js';
import { createPage } from '$lib/server/smart-publishing/store.js';
import { publicPage, publishPage } from '$lib/server/smart-publishing/publisher.js';
import { getActiveConnection } from '$lib/server/strapi/connection.js';

/**
 * Strips binary buffers from parsed images so the JSON response remains lightweight.
 * @param {any} richModel
 */
function stripBinaryBuffers(richModel) {
	if (!richModel) return richModel;
	return {
		...richModel,
		images: (richModel.images || []).map((img) => ({
			id: img.id,
			filename: img.filename || img.name || img.id,
			mimeType: img.mimeType || img.contentType || 'image/jpeg',
			size: img.buffer ? img.buffer.length : img.size || 0
		}))
	};
}

/**
 * POST /api/smart-publishing/process
 * Processes an uploaded DOCX (+ optional cover image) through the model-free
 * Phases 1–10 pipeline for the selected website and authorized content type.
 */
export async function POST({ request, locals }) {
	if (!locals.session) {
		return json({ error: 'Authentication required' }, { status: 401 });
	}

	let formData;
	try {
		formData = await request.formData();
	} catch {
		return json({ error: 'Invalid multipart/form-data request body' }, { status: 400 });
	}

	const website = String(formData.get('website') || '12thWonder').trim();
	const contentTypeUid = String(formData.get('contentTypeUid') || '').trim();
	const coverImageField = String(formData.get('coverImageField') || '').trim() || undefined;
	const file = formData.get('file');
	const coverFile = formData.get('coverImage');

	if (!contentTypeUid) {
		return json({ error: 'contentTypeUid is required' }, { status: 400 });
	}

	try {
		requireContentTypeAccess(locals.session, contentTypeUid);
	} catch (err) {
		return json({ error: err?.message || 'Forbidden' }, { status: err?.status || 403 });
	}

	if (
		!file ||
		typeof file === 'string' ||
		typeof file.arrayBuffer !== 'function' ||
		file.size === 0
	) {
		return json({ error: 'A valid .docx file is required' }, { status: 400 });
	}

	const schemaResult = await loadSmartPublishingSchemas(locals.session, { website });
	const ctEntry = schemaResult.contentTypes.find((c) => c.uid === contentTypeUid);
	if (!ctEntry || !ctEntry.schema) {
		return json(
			{ error: `Content type "${contentTypeUid}" is not available for website "${website}".` },
			{ status: 400 }
		);
	}

	/** @type {{ id: string, label: string, status: 'done' | 'failed', durationMs: number }[]} */
	const processingSteps = [];
	const runStep = async (id, label, fn) => {
		const t0 = performance.now();
		try {
			const res = await fn();
			processingSteps.push({
				id,
				label,
				status: 'done',
				durationMs: Math.round(performance.now() - t0)
			});
			return res;
		} catch (err) {
			processingSteps.push({
				id,
				label,
				status: 'failed',
				durationMs: Math.round(performance.now() - t0)
			});
			throw err;
		}
	};

	try {
		const docxBuffer = Buffer.from(await file.arrayBuffer());
		const guard = await runStep('guard', 'Security & DOCX Validation', () =>
			validateDocx(docxBuffer, file.name || 'document.docx')
		);

		let coverImageObj = null;
		if (
			coverFile &&
			typeof coverFile !== 'string' &&
			typeof coverFile.arrayBuffer === 'function' &&
			coverFile.size > 0
		) {
			const imgBuf = Buffer.from(await coverFile.arrayBuffer());
			coverImageObj = {
				buffer: imgBuf,
				filename: coverFile.name || 'cover-image.jpg',
				mimeType: coverFile.type || 'image/jpeg'
			};
		}

		const richModel = await runStep('extract', 'Universal DOCX Rich Extraction', () =>
			parseDocxRich(docxBuffer)
		);

		const baseProfile = resolveRecognitionProfile(contentTypeUid, website, ctEntry.schema);
		const schemaVersion = computeSchemaVersion(ctEntry.schema);
		const storedExamples = retrieveApprovedExamples({
			website,
			contentTypeUid,
			schemaVersion
		});
		const exampleApplication = validateAndApplyApprovedExamples({
			baseProfile,
			examples: storedExamples,
			contentTypeDef: ctEntry.schema,
			website,
			contentTypeUid,
			schemaVersion
		});
		const effectiveProfile = exampleApplication.profile || baseProfile;

		const recognition = await runStep('recognize', 'Model-Free Semantic Recognition', () =>
			recognizeDocumentDeterministically(richModel, { profile: effectiveProfile })
		);

		const universalDoc = await runStep('structure', 'Structured Content & TOC Assembly', () =>
			buildUniversalStructuredDocument(recognition, {
				embeddedImages: richModel.images || [],
				hasCoverImage: Boolean(coverImageObj),
				coverImageField
			})
		);

		const mappingResult = await runStep('map', 'Dynamic Strapi Schema Mapping', () =>
			mapDocumentToSchemaPayload({
				universalDoc,
				contentTypeDef: ctEntry.schema,
				profile: effectiveProfile,
				website,
				coverImage: coverImageObj,
				embeddedImages: richModel.images || []
			})
		);

		const env = getEnv();
		const validation = await runStep(
			'validate',
			'Phase 10 Completeness & Security Validation',
			() =>
				validateProcessedDocument({
					richModel,
					universalDoc,
					mappingResult,
					contentTypeDef: ctEntry.schema,
					profile: effectiveProfile,
					session: locals.session,
					website,
					documentSha256: guard.sha256,
					checkStoredJobs: true,
					exampleSafetyReport: exampleApplication,
					strapiDestinationUrl: env.STRAPI_URL || ''
				})
		);

		const processed = {
			website,
			contentTypeUid,
			contentTypeDisplayName: ctEntry.displayName,
			schemaOrigin: ctEntry.schemaOrigin,
			isTestOnlySchema: ctEntry.isTestOnlySchema,
			schemaWarning: schemaResult.schemaWarning,
			schemaSource: schemaResult.source,
			schemaVersion,
			documentSha256: guard.sha256,
			sanitizedFilename: guard.sanitizedFilename,
			schema: ctEntry.schema,
			processingSteps,
			richModel: stripBinaryBuffers(richModel),
			universalDoc,
			mappingResult,
			validation,
			appliedExamplesCount: exampleApplication.appliedExamples?.length || 0,
			exampleSafetyReport: {
				appliedCount: exampleApplication.appliedExamples?.length || 0,
				rejectedExamples: exampleApplication.rejectedExamples || [],
				conflicts: exampleApplication.conflicts || []
			}
		};
		if (formData.get('persist') === 'true') {
			const assets = (richModel.images || [])
				.filter((img) => img.buffer)
				.map((img) => ({
					id: img.id,
					filename: img.filename || `${img.id}.${(img.mime || 'image/png').split('/')[1]}`,
					mimeType: img.mime || img.mimeType || 'image/png',
					base64: img.buffer.toString('base64')
				}));
			if (coverImageObj) {
				assets.push({
					id: 'cover',
					filename: coverImageObj.filename,
					mimeType: coverImageObj.mimeType,
					base64: coverImageObj.buffer.toString('base64')
				});
				const field = mappingResult.mediaPlan?.coverImagePlan?.destinationField;
				if (field)
					mappingResult.payload[field] = ctEntry.schema.attributes[field]?.multiple
						? [{ localAsset: 'cover' }]
						: { localAsset: 'cover' };
			}
			const page = createPage(
				{ ...processed, assets },
				locals.session,
				getActiveConnection().strapiUrl
			);
			if (formData.get('publishMode') === 'automatic') {
				try {
					return json({
						...processed,
						page: await publishPage(page, locals.session, { automatic: true })
					});
				} catch (err) {
					return json({ ...processed, page: publicPage(page), publicationError: err.message });
				}
			}
			return json({ ...processed, page: publicPage(page) });
		}
		return json(processed);
	} catch (err) {
		const guardFailed = processingSteps.some((s) => s.id === 'guard' && s.status === 'failed');
		const status = err?.status || (guardFailed ? 422 : 500);
		return json(
			{
				error: err?.body?.message || err?.message || 'Document processing failed',
				code: err?.code,
				processingSteps
			},
			{ status }
		);
	}
}
