import { getEnv } from '../env.js';
import { geminiProvider } from './gemini.js';
import { mockProvider } from './mock.js';
import { buildExtractionPrompt } from './prompt.js';
import { contentTypeToJsonSchema } from '../schema/to-json-schema.js';
import { validateContentData } from '../schema/to-zod.js';
import { extractHeuristics } from './fallback-heuristic.js';

function normalizeKey(value) {
	return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function applyBlogDefaults(data, documentModel, contentTypeDef, fieldNotes = []) {
	const identity = `${contentTypeDef?.uid || ''} ${contentTypeDef?.singularName || ''} ${contentTypeDef?.displayName || ''}`;
	const isBlog = /(^|[.:_-])blogs?($|[.:_-])/i.test(identity);
	const attributes = contentTypeDef?.attributes || {};
	const fieldName = (names) => Object.keys(attributes).find((name) => names.includes(normalizeKey(name)));
	const authorField = fieldName(['authordata']);
	if (!isBlog && !authorField) return data;

	if (isBlog) {
		const blocks = documentModel.blocks || [];
		const titleIndex = blocks.findIndex((block) => block.type === 'heading');
		const sectionIndex = blocks.findIndex(
			(block, index) => index > titleIndex && block.type === 'heading' && (block.level || 2) <= 2
		);
		const intro = blocks
			.slice(titleIndex + 1, sectionIndex < 0 ? blocks.length : sectionIndex)
			.filter((block) => block.type === 'paragraph' && block.text?.trim());
		const htmlFor = (block) => {
			const html = block.html || block.text || '';
			return /<(p|h[1-6]|ul|ol|blockquote|table|figure|img)\b/i.test(html)
				? html
				: `<p>${html}</p>`;
		};

		const descriptionField = fieldName(['description']);
		if (descriptionField && intro.length) {
			data[descriptionField] = ['blocks', 'richtext'].includes(attributes[descriptionField].type)
				? htmlFor(intro[0])
				: intro[0].text.trim();
		}

		const contentField = fieldName(['content', 'body']);
		if (contentField && intro.length > 1) data[contentField] = intro.slice(1).map(htmlFor).join('\n');

		const coverField = fieldName(['coverimage', 'featuredimage', 'heroimage']);
		const coverImageId =
			blocks.find((block) => block.type === 'image' && block.imageId)?.imageId ||
			documentModel.images?.[0]?.id;
		if (coverField && coverImageId) {
			data[coverField] = attributes[coverField].multiple ? [coverImageId] : coverImageId;
		}
	}

	const authorSchema = authorField && attributes[authorField]?.schema;
	if (authorField && authorSchema?.attributes) {
		const author = {};

		const authorAttrs = authorSchema.attributes;
		const set = (aliases, value) => {
			const key = Object.keys(authorAttrs).find((name) => aliases.includes(normalizeKey(name)));
			if (key) author[key] = value;
		};
		set(['title'], 'Author');
		set(['authorname'], 'Neerav Singh');
		set(['authordesignation'], 'Technical Product Specialist');
		for (const aliases of [['title'], ['authorname'], ['authordesignation']]) {
			const key = Object.keys(authorAttrs).find((name) => aliases.includes(normalizeKey(name)));
			if (key) setFoundNote(fieldNotes, key, `${authorField}.${key}`, 'Applied the configured blog author value');
		}
		const imageKey = Object.keys(authorAttrs).find((name) => ['authorimage', 'image'].includes(normalizeKey(name)));
		if (imageKey) {
			const authorImage = {
				$docImage: 'static-author-image',
				id: 'static-author-image',
				name: 'AuthorImage.png',
				url: '/AuthorImage.png',
				mime: 'image/png',
				alternativeText: 'Neerav Singh'
			};
			author[imageKey] = authorAttrs[imageKey].multiple ? [authorImage] : authorImage;
			setFoundNote(
				fieldNotes,
				imageKey,
				`${authorField}.${imageKey}`,
				'Mapped static/AuthorImage.png to the blog author image field'
			);
		}
		data[authorField] = author;
		setFoundNote(fieldNotes, authorField, authorField, 'Mapped the blog author component');
	}

	return data;
}

function setFoundNote(fieldNotes, field, path, note) {
	const existing = fieldNotes.find((item) => item.path === path);
	if (existing) {
		Object.assign(existing, { field, path, status: 'found', confidence: 1, sourceBlockIds: [], note });
		return;
	}
	fieldNotes.push({ field, path, status: 'found', confidence: 1, sourceBlockIds: [], note });
}

/**
 * Executes the full AI extraction pipeline with retry on validation error and graceful fallback.
 *
 * @param {object} params
 * @param {import('../document/model.js').DocumentModel} params.documentModel
 * @param {any} params.contentTypeDef
 * @param {AbortSignal} [params.signal]
 * @returns {Promise<{
 *   data: any,
 *   fieldNotes: any[],
 *   warnings: string[],
 *   unmapped: any[],
 *   issues: any[],
 *   latencyMs: number,
 *   tokensUsed: number,
 *   providerUsed: string
 * }>}
 */
export async function runExtraction({ documentModel, contentTypeDef, signal }) {
	const env = getEnv();
	const startTime = Date.now();

	const jsonSchema = contentTypeToJsonSchema(contentTypeDef, true);
	let prompt = buildExtractionPrompt({
		contentTypeDef,
		markdown: documentModel.markdown,
		hints: documentModel.hints,
		blocks: documentModel.blocks,
		images: documentModel.images.map(({ id, mime, bytes, alt, nearestHeading, order }) => ({ id, mime, bytes, alt, nearestHeading, order }))
	});

	let provider = env.AI_PROVIDER === 'gemini' ? geminiProvider : mockProvider;
	let providerName = /** @type {string} */ (env.AI_PROVIDER);

	if (provider === mockProvider) {
		mockProvider.setDocumentContext(documentModel, contentTypeDef);
	}

	let lastResult = null;
	let attempts = 0;
	const maxRetries = env.AI_MAX_RETRIES || 2;
	let totalTokens = 0;

	while (attempts <= maxRetries) {
		attempts += 1;
		try {
			const res = await provider.generateStructured({
				prompt,
				jsonSchema,
				signal,
				model: env.GEMINI_MODEL
			});

			totalTokens += res.tokensUsed || 0;
			const envelope = res.data?.data ? res.data : { data: res.data || {} };
			const extractedData = envelope.data || {};

			// Zod validate extracted content data
			const validation = validateContentData(contentTypeDef, extractedData);

			if (validation.valid || attempts > maxRetries) {
				lastResult = {
					data: extractedData,
					fieldNotes: envelope.fieldNotes || [],
					warnings: envelope.warnings || [],
					unmapped: envelope.unmapped || [],
					issues: validation.issues
				};
				break;
			}

			// Feedback validation errors to prompt for retry
			const errorLines = validation.issues.map((i) => `- ${i.path}: ${i.message}`).join('\n');
			prompt += `\n\n[RETRY NOTICE]: Your previous output failed schema validation with these errors:\n${errorLines}\nPlease correct these fields in your updated output.`;
		} catch (err) {
			console.warn(
				`[DocuFlow AI] Extraction attempt ${attempts} failed:`,
				err instanceof Error ? err.message : err
			);

			// On final retry failure, fallback to heuristics
			if (attempts > maxRetries) {
				console.log('[DocuFlow AI] Falling back to heuristic extraction engine.');
				const fallback = extractHeuristics({ documentModel, contentTypeDef });
				const validation = validateContentData(contentTypeDef, fallback.data);
				lastResult = {
					...fallback,
					warnings: [
						'AI service was unavailable; automatic heuristic fallback was used.',
						...fallback.warnings
					],
					issues: validation.issues
				};
				providerName = 'fallback-heuristic';
				break;
			}
		}
	}

	if (!lastResult) {
		const fallback = extractHeuristics({ documentModel, contentTypeDef });
		const validation = validateContentData(contentTypeDef, fallback.data);
		lastResult = {
			...fallback,
			warnings: ['AI extraction failed; heuristic fallback applied.', ...fallback.warnings],
			issues: validation.issues
		};
		providerName = 'fallback-heuristic';
	}

	// Schema whitelist: drop any top-level properties not present in attributes
	const whitelistedData = {};
	const attributes = contentTypeDef?.attributes || {};
	lastResult.fieldNotes ||= [];
	applyBlogDefaults(lastResult.data, documentModel, contentTypeDef, lastResult.fieldNotes);
	for (const [key, val] of Object.entries(lastResult.data || {})) {
		if (attributes[key]) {
			whitelistedData[key] = val;
		}
	}

	const latencyMs = Date.now() - startTime;
	console.log(
		`[DocuFlow AI] Completed in ${latencyMs}ms using ${providerName} (${totalTokens} tokens)`
	);

	return {
		data: whitelistedData,
		fieldNotes: lastResult.fieldNotes || [],
		warnings: lastResult.warnings || [],
		unmapped: lastResult.unmapped || [],
		issues: lastResult.issues || [],
		latencyMs,
		tokensUsed: totalTokens,
		providerUsed: providerName
	};
}
