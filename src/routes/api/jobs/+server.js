import { json } from '@sveltejs/kit';
import { filterJobs, requireContentTypeAccess } from '$lib/server/security/permissions.js';
import { uploadLimiter } from '$lib/server/security/rate-limit.js';
import { validateDocx } from '$lib/server/security/docx-guard.js';
import { parseDocx } from '$lib/server/document/parser.js';
import {
	createJob,
	saveParsedDocument,
	updateJobState,
	listJobs,
	beginJobActivity
} from '$lib/server/jobs/store.js';
import { getContentTypeSchema } from '$lib/server/schema/resolve.js';

export async function GET({ locals }) {
	const jobs = filterJobs(locals.session, listJobs());
	return json({ jobs });
}

export async function POST({ request, getClientAddress, locals }) {
	const ip = getClientAddress ? getClientAddress() : '127.0.0.1';
	const rateCheck = uploadLimiter.check(ip);
	if (!rateCheck.allowed) {
		return json(
			{
				error: {
					code: 'RATE_LIMIT_EXCEEDED',
					message: 'Too many upload requests. Please wait a minute.'
				}
			},
			{ status: 429 }
		);
	}

	let formData;
	try {
		formData = await request.formData();
	} catch (err) {
		// The Node adapter reports oversized bodies while formData() reads the stream.
		// Preserve that status instead of misreporting a valid upload as malformed.
		if (err && typeof err === 'object' && 'status' in err && err.status === 413) {
			return json(
				{
					error: {
						code: 'PAYLOAD_TOO_LARGE',
						message:
							'The upload exceeds the server request size limit. Try a smaller document or ask the administrator to increase BODY_SIZE_LIMIT.'
					}
				},
				{ status: 413 }
			);
		}
		return json(
			{ error: { code: 'INVALID_FORM_DATA', message: 'Malformed multipart form data' } },
			{ status: 400 }
		);
	}

	const file = formData.get('file');
	const contentTypeUid = formData.get('contentType');

	if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
		return json(
			{ error: { code: 'MISSING_FILE', message: 'No file was uploaded.' } },
			{ status: 400 }
		);
	}

	if (!contentTypeUid || typeof contentTypeUid !== 'string') {
		return json(
			{ error: { code: 'MISSING_CONTENT_TYPE', message: 'Target content type is required.' } },
			{ status: 400 }
		);
	}

	// Verify target content type exists
	requireContentTypeAccess(locals.session, contentTypeUid);
	const schema = await getContentTypeSchema(contentTypeUid);
	if (!schema) {
		return json(
			{
				error: {
					code: 'UNKNOWN_CONTENT_TYPE',
					message: `Unknown or unsupported content type "${contentTypeUid}".`
				}
			},
			{ status: 400 }
		);
	}

	requireContentTypeAccess(locals.session, schema.uid);
	const buffer = Buffer.from(await file.arrayBuffer());

	// 1. Guard check
	let guardResult;
	try {
		guardResult = await validateDocx(buffer, file.name);
	} catch (err) {
		return json(
			{
				error: {
					code: 'FILE_VALIDATION_ERROR',
					message: err instanceof Error ? err.message : String(err)
				}
			},
			{ status: 400 }
		);
	}

	// 2. Create job with LOCKED content type
	const job = createJob({
		originalFilename: guardResult.sanitizedFilename,
		sha256: guardResult.sha256,
		buffer,
		contentTypeUid: schema.uid
	});

	// 3. Parse DOCX into DocumentModel
	let docModel;
	const releaseJob = beginJobActivity(job.id);
	try {
		docModel = await parseDocx(buffer);
		saveParsedDocument(job.id, docModel);
		updateJobState(job.id, 'parsed');
	} catch (err) {
		updateJobState(job.id, 'failed', { error: err instanceof Error ? err.message : String(err) });
		return json(
			{
				error: {
					code: 'PARSER_ERROR',
					message: `Failed to parse document: ${err instanceof Error ? err.message : err}`
				}
			},
			{ status: 500 }
		);
	} finally {
		releaseJob();
	}

	const documentSummary = {
		totalBlocks: docModel.blocks.length,
		headingCount: docModel.blocks.filter((b) => b.type === 'heading').length,
		tableCount: docModel.blocks.filter((b) => b.type === 'table').length,
		imageCount: docModel.images.length,
		inferredHeadings: docModel.blocks.filter((b) => b.inferredHeading).length,
		warnings: docModel.warnings
	};

	return json({
		jobId: job.id,
		fileInfo: {
			name: guardResult.sanitizedFilename,
			size: guardResult.size,
			sha256: guardResult.sha256
		},
		contentType: {
			uid: schema.uid,
			displayName: schema.displayName,
			singularName: schema.singularName,
			pluralName: schema.pluralName,
			kind: schema.kind || 'collectionType'
		},
		documentSummary,
		warnings: docModel.warnings
	});
}
