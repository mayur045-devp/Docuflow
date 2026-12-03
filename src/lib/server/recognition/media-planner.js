/**
 * media-planner.js
 *
 * Phase 7: Cover Image and Embedded Media Validation & Dry-Run Upload Planner.
 *
 * Validates image file signature (magic bytes), MIME/extension consistency,
 * file size, dimensions, readability, and destination Strapi media field
 * constraints without requiring any vision AI model or performing production uploads.
 *
 * @module recognition/media-planner
 */

import crypto from 'node:crypto';
import path from 'node:path';

const DEFAULT_MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

/**
 * Inspects image magic bytes and parses dimensions (JPEG, PNG, GIF, WebP) in pure JS.
 * Returns null if unreadable or unsupported format.
 *
 * @param {Buffer} buffer
 * @returns {{ format: 'jpeg' | 'png' | 'gif' | 'webp', mime: string, width: number, height: number } | null}
 */
export function inspectImageBuffer(buffer) {
	if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

	// PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR at offset 16 (width, height BE uint32)
	if (
		buffer[0] === 0x89 &&
		buffer[1] === 0x50 &&
		buffer[2] === 0x4e &&
		buffer[3] === 0x47 &&
		buffer[4] === 0x0d &&
		buffer[5] === 0x0a &&
		buffer[6] === 0x1a &&
		buffer[7] === 0x0a &&
		buffer.length >= 24
	) {
		const width = buffer.readUInt32BE(16);
		const height = buffer.readUInt32BE(20);
		if (width > 0 && height > 0) {
			return { format: 'png', mime: 'image/png', width, height };
		}
		return null;
	}

	// GIF: GIF87a / GIF89a, width/height LE uint16 at offset 6 & 8
	if (
		buffer[0] === 0x47 &&
		buffer[1] === 0x49 &&
		buffer[2] === 0x46 &&
		buffer[3] === 0x38 &&
		(buffer[4] === 0x37 || buffer[4] === 0x39) &&
		buffer[5] === 0x61
	) {
		const width = buffer.readUInt16LE(6);
		const height = buffer.readUInt16LE(8);
		if (width > 0 && height > 0) {
			return { format: 'gif', mime: 'image/gif', width, height };
		}
		return null;
	}

	// WebP: RIFF....WEBP
	if (
		buffer.toString('ascii', 0, 4) === 'RIFF' &&
		buffer.toString('ascii', 8, 12) === 'WEBP' &&
		buffer.length >= 30
	) {
		const chunk = buffer.toString('ascii', 12, 16);
		if (chunk === 'VP8X') {
			const width = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
			const height = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
			return { format: 'webp', mime: 'image/webp', width, height };
		}
		if (chunk === 'VP8 ' && buffer.length >= 30) {
			const width = buffer.readUInt16LE(26) & 0x3fff;
			const height = buffer.readUInt16LE(28) & 0x3fff;
			if (width > 0 && height > 0) {
				return { format: 'webp', mime: 'image/webp', width, height };
			}
		}
		if (chunk === 'VP8L' && buffer.length >= 25) {
			const b0 = buffer[21];
			const b1 = buffer[22];
			const b2 = buffer[23];
			const b3 = buffer[24];
			const width = 1 + (((b1 & 0x3f) << 8) | b0);
			const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
			return { format: 'webp', mime: 'image/webp', width, height };
		}
		return null;
	}

	// JPEG: FF D8 FF ... scan SOF0..SOF3 / SOF5..SOF7 / SOF9..SOF11 / SOF13..SOF15
	if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
		let offset = 2;
		while (offset + 4 < buffer.length) {
			if (buffer[offset] !== 0xff) break;
			const marker = buffer[offset + 1];
			// Standalone markers (SOI, TEM, RST0-7)
			if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
				offset += 2;
				continue;
			}
			const segLen = buffer.readUInt16BE(offset + 2);
			if (segLen < 2 || offset + 2 + segLen > buffer.length) break;

			const isSof =
				(marker >= 0xc0 && marker <= 0xc3) ||
				(marker >= 0xc5 && marker <= 0xc7) ||
				(marker >= 0xc9 && marker <= 0xcb) ||
				(marker >= 0xcd && marker <= 0xcf);
			if (isSof && offset + 9 <= buffer.length) {
				const height = buffer.readUInt16BE(offset + 5);
				const width = buffer.readUInt16BE(offset + 7);
				if (width > 0 && height > 0) {
					return { format: 'jpeg', mime: 'image/jpeg', width, height };
				}
				return null;
			}
			offset += 2 + segLen;
		}
	}

	return null;
}

/**
 * Validates an image file buffer against signature, extension, size, dimensions,
 * and destination Strapi media field constraints.
 *
 * @param {object} imageInput
 * @param {Buffer} imageInput.buffer
 * @param {string} imageInput.filename
 * @param {string} [imageInput.mimeType]
 * @param {any} [targetAttr] - Strapi media attribute schema
 * @param {object} [rules]
 * @param {number} [rules.maxBytes]
 * @param {number} [rules.minWidth]
 * @param {number} [rules.minHeight]
 */
export function validateImageAsset(imageInput, targetAttr = null, rules = {}) {
	const errors = [];
	const maxBytes = rules.maxBytes || DEFAULT_MAX_IMAGE_BYTES;

	if (!imageInput || !Buffer.isBuffer(imageInput.buffer) || imageInput.buffer.length === 0) {
		return {
			valid: false,
			errors: ['Image buffer is empty or missing.'],
			info: null
		};
	}

	if (imageInput.buffer.length > maxBytes) {
		errors.push(
			`Image size (${imageInput.buffer.length} bytes) exceeds limit (${maxBytes} bytes).`
		);
	}

	const detected = inspectImageBuffer(imageInput.buffer);
	if (!detected) {
		return {
			valid: false,
			errors: ['Invalid or unreadable image: unrecognized file signature or corrupted header.'],
			info: null
		};
	}

	const ext = path.extname(imageInput.filename || '').toLowerCase();
	const extMatches =
		(detected.format === 'jpeg' && (ext === '.jpg' || ext === '.jpeg' || !ext)) ||
		(detected.format === 'png' && (ext === '.png' || !ext)) ||
		(detected.format === 'gif' && (ext === '.gif' || !ext)) ||
		(detected.format === 'webp' && (ext === '.webp' || !ext));

	if (!extMatches) {
		errors.push(
			`File extension "${ext}" does not match actual image signature (${detected.format}).`
		);
	}

	if (imageInput.mimeType) {
		const normMime = imageInput.mimeType.toLowerCase().replace('image/jpg', 'image/jpeg');
		if (normMime !== detected.mime) {
			errors.push(
				`Declared MIME type "${imageInput.mimeType}" does not match detected MIME "${detected.mime}".`
			);
		}
	}

	if (rules.minWidth && detected.width < rules.minWidth) {
		errors.push(`Image width (${detected.width}px) is below minimum (${rules.minWidth}px).`);
	}
	if (rules.minHeight && detected.height < rules.minHeight) {
		errors.push(`Image height (${detected.height}px) is below minimum (${rules.minHeight}px).`);
	}

	if (targetAttr) {
		if (targetAttr.type !== 'media') {
			errors.push(`Destination field is type "${targetAttr.type}", expected "media".`);
		} else if (
			Array.isArray(targetAttr.allowedTypes) &&
			targetAttr.allowedTypes.length > 0 &&
			!targetAttr.allowedTypes.includes('images')
		) {
			errors.push(
				`Destination media field does not allow images (allowedTypes: ${targetAttr.allowedTypes.join(', ')}).`
			);
		}
	}

	const sha256 = crypto.createHash('sha256').update(imageInput.buffer).digest('hex');

	return {
		valid: errors.length === 0,
		errors,
		info: {
			filename: path.basename(imageInput.filename || `image.${detected.format}`),
			format: detected.format,
			mimeType: detected.mime,
			bytes: imageInput.buffer.length,
			width: detected.width,
			height: detected.height,
			sha256
		}
	};
}

/**
 * Resolves the cover image destination field in a Strapi contentTypeDef.
 * @param {any} contentTypeDef
 * @param {any} profile
 * @returns {{ fieldName: string | null, attr: any | null, allMediaFields: string[] }}
 */
export function resolveCoverImageField(contentTypeDef, profile) {
	const attrs = contentTypeDef?.attributes || {};
	const mediaEntries = Object.entries(attrs).filter(([, a]) => a?.type === 'media');
	const allMediaFields = mediaEntries.map(([name]) => name);

	const preferred = profile?.mediaMapping?.coverImageField;
	if (preferred && attrs[preferred]?.type === 'media') {
		return { fieldName: preferred, attr: attrs[preferred], allMediaFields };
	}

	const candidateOrder = ['coverImage', 'featuredImage', 'bannerImage', 'heroImage', 'thumbnail', 'image'];
	for (const cand of candidateOrder) {
		const hit = mediaEntries.find(([name]) => name.toLowerCase() === cand.toLowerCase());
		if (hit) {
			return { fieldName: hit[0], attr: hit[1], allMediaFields };
		}
	}

	if (mediaEntries.length === 1) {
		return { fieldName: mediaEntries[0][0], attr: mediaEntries[0][1], allMediaFields };
	}

	return { fieldName: null, attr: null, allMediaFields };
}

/**
 * Creates a dry-run media upload plan (no production uploads, no fake Strapi IDs).
 *
 * @param {object} params
 * @param {any} params.contentTypeDef
 * @param {any} params.profile
 * @param {{ buffer: Buffer, filename: string, mimeType?: string } | null} [params.coverImage]
 * @param {any[]} [params.embeddedImages]
 * @param {string} [params.documentTitle]
 */
export function buildMediaUploadPlan({
	contentTypeDef,
	profile,
	coverImage = null,
	embeddedImages = [],
	documentTitle = ''
}) {
	const { fieldName: coverField, attr: coverAttr, allMediaFields } = resolveCoverImageField(
		contentTypeDef,
		profile
	);
	const ambiguities = [];
	let coverImagePlan = null;

	if (coverImage) {
		const validation = validateImageAsset(coverImage, coverAttr);
		if (!coverField && allMediaFields.length > 1) {
			ambiguities.push({
				reason: `Multiple media fields exist (${allMediaFields.join(', ')}) and no coverImageField is configured for "${profile?.id}".`,
				fields: allMediaFields
			});
		}

		coverImagePlan = {
			dryRun: true,
			destinationField: coverField,
			multiple: Boolean(coverAttr?.multiple),
			valid: validation.valid && Boolean(coverField),
			errors: [
				...validation.errors,
				...(!coverField ? ['No compatible cover image media field found in destination schema.'] : [])
			],
			asset: validation.info,
			// Deterministic alt text from document title (never overwrites document title from image!)
			suggestedAltText: documentTitle
				? `${documentTitle} cover image`
				: validation.info?.filename || 'Cover image',
			uploadedMediaId: null
		};
	} else if (coverAttr?.required) {
		coverImagePlan = {
			dryRun: true,
			destinationField: coverField,
			multiple: Boolean(coverAttr?.multiple),
			valid: false,
			errors: [`Required media field "${coverField}" has no cover image supplied.`],
			asset: null,
			suggestedAltText: null,
			uploadedMediaId: null
		};
	}

	const embeddedImagePlans = (embeddedImages || []).map((img) => {
		const validation = img.buffer
			? validateImageAsset({
					buffer: img.buffer,
					filename: `${img.id}.${(img.mime || 'image/png').split('/')[1] || 'png'}`,
					mimeType: img.mime
				})
			: { valid: false, errors: ['Missing embedded image buffer.'], info: null };

		return {
			dryRun: true,
			imageId: img.id,
			nearestHeading: img.nearestHeading || null,
			valid: validation.valid,
			errors: validation.errors,
			asset: validation.info,
			suggestedAltText: img.alt || img.nearestHeading || img.id,
			uploadedMediaId: null
		};
	});

	return {
		dryRun: true,
		allMediaFieldsInSchema: allMediaFields,
		coverImagePlan,
		embeddedImagePlans,
		ambiguities,
		hasErrors:
			Boolean(coverImagePlan && !coverImagePlan.valid) ||
			embeddedImagePlans.some((p) => !p.valid)
	};
}
