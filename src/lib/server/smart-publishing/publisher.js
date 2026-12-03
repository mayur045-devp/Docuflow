import crypto from 'node:crypto';
import { getContentTypeSchema } from '../schema/resolve.js';
import { getStrapiAdapter } from '../strapi/adapter.js';
import { getActiveConnection } from '../strapi/connection.js';
import { strapiFetch } from '../strapi/client.js';
import { uploadMedia } from '../strapi/media.js';
import { validateImageAsset } from '../recognition/media-planner.js';
import { buildStrapiPayload } from '../mapping/build-payload.js';
import { writePage, checkpoint, problem } from './store.js';
import { refreshWebsite, pageLinks } from './sites.js';

export function schemaHash(schema) {
	return crypto.createHash('sha256').update(JSON.stringify(schema.attributes)).digest('hex');
}

// Validation uses the persisted schema and payload, never browser-supplied eligibility.
export function payloadErrors(schema, payload, prefix = '') {
	const errors = [];
	if (!payload || typeof payload !== 'object' || Array.isArray(payload))
		return ['Page fields must be an object.'];
	for (const key of Object.keys(payload)) {
		if (!Object.hasOwn(schema.attributes || {}, key) && key !== '__component')
			errors.push(`${prefix}${key}: unknown field.`);
	}
	for (const [key, attr] of Object.entries(schema.attributes || {})) {
		const value = payload[key],
			name = `${prefix}${key}`;
		if (attr.manualOnly) continue;
		const empty = value == null || value === '' || (Array.isArray(value) && !value.length);
		if (empty) {
			if (attr.required) errors.push(`${name}: please fill this in.`);
			continue;
		}
		if (['string', 'text', 'richtext', 'uid', 'email', 'date', 'enumeration'].includes(attr.type)) {
			if (typeof value !== 'string') {
				errors.push(`${name}: enter text.`);
				continue;
			}
			if (attr.required && !value.trim()) errors.push(`${name}: please fill this in.`);
			if (attr.minLength && value.length < attr.minLength)
				errors.push(`${name}: needs at least ${attr.minLength} characters.`);
			if (attr.maxLength && value.length > attr.maxLength)
				errors.push(`${name}: maximum ${attr.maxLength} characters.`);
			if (attr.type === 'enumeration' && !attr.enum?.includes(value))
				errors.push(`${name}: choose an available option.`);
			if (
				attr.type === 'date' &&
				(!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)))
			)
				errors.push(`${name}: enter a valid date.`);
			if (attr.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
				errors.push(`${name}: enter a valid email.`);
			if (attr.regex) {
				try {
					if (!new RegExp(attr.regex).test(value)) errors.push(`${name}: invalid format.`);
				} catch {
					errors.push(`${name}: invalid schema pattern.`);
				}
			}
		}
		if (
			attr.type === 'number' &&
			(typeof value !== 'number' ||
				!Number.isFinite(value) ||
				(attr.min != null && value < attr.min) ||
				(attr.max != null && value > attr.max))
		)
			errors.push(`${name}: enter a number within the allowed range.`);
		if (attr.type === 'boolean' && typeof value !== 'boolean')
			errors.push(`${name}: choose yes or no.`);
		if (attr.type === 'blocks' && !Array.isArray(value)) errors.push(`${name}: invalid rich text.`);
		if (attr.type === 'component') {
			const items = attr.repeatable ? value : [value];
			if (!Array.isArray(items)) errors.push(`${name}: invalid sections.`);
			else if (attr.schema)
				items.forEach((item, i) =>
					errors.push(
						...payloadErrors(attr.schema, item, `${name}.${attr.repeatable ? `${i}.` : ''}`)
					)
				);
		}
		if (attr.type === 'dynamiczone') {
			if (!Array.isArray(value)) errors.push(`${name}: invalid sections.`);
			else
				value.forEach((item, i) => {
					if (!attr.components?.includes(item?.__component))
						errors.push(`${name}: unknown section type.`);
					else if (attr.schemas?.[item.__component])
						errors.push(...payloadErrors(attr.schemas[item.__component], item, `${name}.${i}.`));
				});
		}
		if (Array.isArray(value) && ['component', 'dynamiczone'].includes(attr.type)) {
			if (attr.min && value.length < attr.min) errors.push(`${name}: needs ${attr.min} sections.`);
			if (attr.max && value.length > attr.max)
				errors.push(`${name}: maximum ${attr.max} sections.`);
		}
	}
	return errors;
}

function unsafeStrings(value) {
	if (typeof value === 'string')
		return /<\s*(script|iframe|object|embed|form)\b|\bon[a-z]+\s*=|javascript\s*:|vbscript\s*:|data:text\/html/i.test(
			value
		);
	return value && typeof value === 'object' && Object.values(value).some(unsafeStrings);
}

export function validatePage(page, payload) {
	const errors = payloadErrors(page.schema, payload);
	if (unsafeStrings(payload)) errors.push('Remove unsafe HTML or links before publishing.');
	return [...new Set(errors)];
}

export function publicPage(page) {
	const { assets, mediaUploads, destination, richModel, ...view } = page;
	return {
		...view,
		...pageLinks(page),
		errors: validatePage(page, page.payload),
		assets: (assets || []).map(({ base64, ...asset }) => ({
			...asset,
			url: `/api/smart-publishing/pages/${page.id}/media?asset=${encodeURIComponent(asset.id)}`
		}))
	};
}

async function resolveAssets(page, value) {
	async function upload(id) {
		const asset = page.assets.find((a) => a.id === id);
		if (!asset) throw problem(422, `Missing image ${id}. Please upload it again.`);
		const bytes = Buffer.from(asset.base64, 'base64');
		const validation = validateImageAsset({
			buffer: bytes,
			filename: asset.filename,
			mimeType: asset.mimeType
		});
		if (!validation.valid) throw problem(422, validation.errors.join(' '));
		const hash = validation.info.sha256 || crypto.createHash('sha256').update(bytes).digest('hex');
		if (!page.mediaUploads[hash]) {
			page.mediaUploads[hash] = await uploadMedia(bytes, {
				filename: asset.filename,
				mimeType: asset.mimeType
			});
			writePage(page); // Keep uploaded IDs even if the subsequent CMS request fails.
		}
		return page.mediaUploads[hash];
	}
	if (typeof value === 'string') {
		const ids = [...value.matchAll(/docimg:\/\/([\w-]+)/g)];
		for (const match of ids) {
			const media = await upload(match[1]);
			value = value.replaceAll(match[0], new URL(media.url, page.destination).href);
		}
		return value;
	}
	if (Array.isArray(value)) return Promise.all(value.map((item) => resolveAssets(page, item)));
	if (value && typeof value === 'object') {
		if (value.localAsset) return (await upload(value.localAsset)).id;
		const result = {};
		for (const [key, item] of Object.entries(value)) result[key] = await resolveAssets(page, item);
		return result;
	}
	return value;
}

export async function publishPage(page, session, { automatic = false, draft = false } = {}) {
	if (page.destination !== getActiveConnection().strapiUrl)
		throw problem(
			409,
			'The CMS connection changed. Re-upload this document for the new destination.'
		);
	const schema = await getContentTypeSchema(page.contentTypeUid, { forceRefresh: true });
	if (!schema || schemaHash(schema) !== schemaHash(page.schema))
		throw problem(409, 'CMS fields changed. Re-upload this document to use the latest fields.');
	if (page.isTestOnlySchema)
		throw problem(
			422,
			'This page uses an example schema. Connect its real CMS content type before publishing.'
		);
	if (draft && schema.draftAndPublish === false)
		throw problem(
			422,
			'This CMS page type does not support drafts. Save changes in DocuFlow or publish when ready.'
		);
	const errors = validatePage(page, page.payload);
	if (errors.length) throw problem(422, errors.join('\n'));
	if (automatic && !page.validation?.publicationEligibility?.dryRunEligible)
		throw problem(422, 'This document needs a preview before publishing.');
	const adapter = await getStrapiAdapter();
	if (draft && adapter.version === '4' && page.lastPublishedAt)
		throw problem(
			409,
			'This CMS version cannot safely keep a separate draft of a published page. Use Publish changes.'
		);
	const single = schema.kind === 'singleType';
	// Single types may contain unrelated live content: do not overwrite on initial upload.
	if (single && !page.entry)
		throw problem(
			409,
			'Single-page content must be connected explicitly before replacing it. Use a collection page type.'
		);
	const endpoint = single ? schema.singularName : schema.pluralName;
	if (!endpoint) throw problem(422, 'The CMS page endpoint is missing.');
	for (const key of ['slug', 'title']) {
		if (!page.payload[key] || !schema.attributes[key]) continue;
		const match = await adapter.findByField(endpoint, key, page.payload[key]);
		if (
			match &&
			String(match.documentId || match.id) !==
				String(page.entry?.documentId || page.entry?.id || '')
		)
			throw problem(409, `A page with this ${key} already exists. Change it before publishing.`);
	}
	if (page.entry) {
		const target = page.entry.documentId || page.entry.id;
		const response = await strapiFetch(
			`/api/${endpoint}/${encodeURIComponent(target)}${adapter.version === '5' ? '?status=draft' : '?publicationState=preview'}`
		);
		const remote = adapter.normalizeEntry(response);
		if (page.entry.updatedAt && remote?.attributes?.updatedAt !== page.entry.updatedAt)
			throw problem(
				409,
				'This page was edited directly in Strapi. Reconcile those changes before publishing from DocuFlow.'
			);
	}
	const resolved = await resolveAssets(page, page.payload);
	const { payload, warnings } = buildStrapiPayload(resolved, schema, adapter, {
		isUpdate: Boolean(page.entry)
	});
	let entry;
	if (page.entry)
		entry = await adapter.update(endpoint, page.entry.documentId || page.entry.id, payload, {
			draft: true,
			isSingleType: single
		});
	else entry = await adapter.create(endpoint, payload, { draft: true, isSingleType: single });
	// Persist the ID before publishing so retries update the same document.
	page.entry = {
		id: entry.id,
		documentId: entry.documentId,
		updatedAt: entry.attributes?.updatedAt
	};
	page.adminUrl = adapter.adminLink(entry, schema.singularName, schema.kind, schema.uid);
	page.status = page.status === 'published' ? 'unpublished_changes' : 'draft';
	writePage(page);
	if (!draft) {
		if (schema.draftAndPublish !== false) {
			const published = await adapter.publish(endpoint, entry.documentId || entry.id, {
				isSingleType: single
			});
			if (!published?.attributes?.publishedAt)
				throw problem(
					502,
					'The CMS did not confirm publication. Your draft is saved; please retry.'
				);
			page.entry.updatedAt = published.attributes.updatedAt || page.entry.updatedAt;
		}
		page.status = 'published';
		page.lastPublishedAt = new Date().toISOString();
		writePage(page);
		// Refresh the draft timestamp after publishing (Strapi 5 maintains both versions).
		try {
			const response = await strapiFetch(
				`/api/${endpoint}/${encodeURIComponent(entry.documentId || entry.id)}${adapter.version === '5' ? '?status=draft' : '?publicationState=preview'}`
			);
			page.entry.updatedAt = adapter.normalizeEntry(response)?.attributes?.updatedAt;
		} catch {
			warnings.push('Published successfully, but the latest CMS timestamp could not be checked.');
		}
		page.websiteRefresh = await refreshWebsite(page);
	}
	checkpoint(
		page,
		session,
		draft ? 'Saved CMS draft' : automatic ? 'Published automatically' : 'Published'
	);
	page.warnings = warnings;
	writePage(page);
	return publicPage(page);
}
