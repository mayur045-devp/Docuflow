/**
 * semantic-classifier.js
 *
 * Phase 2: AI Semantic Document Understanding Engine.
 *
 * Uses the existing Google Gemini integration (geminiProvider) to classify
 * extracted RichDocumentModel blocks by semantic role using source-block
 * references only (never rewriting original content).
 *
 * Never silently falls back to mock or heuristic results when Gemini is
 * unavailable; throws SemanticClassificationError with an explicit code.
 *
 * @module smart-blog/semantic-classifier
 */

import { getEnv } from '../env.js';
import { geminiProvider } from '../ai/gemini.js';
import { redact } from '../security/redact.js';
import { splitRichHtmlAtPrefix, sanitizeHtmlFragment } from '../document/html-split.js';
import { buildSemanticUnderstandingPrompt } from './semantic-prompt.js';
import {
	SEMANTIC_CLASSIFICATION_JSON_SCHEMA,
	validateSemanticResponse
} from './semantic-schema.js';

/**
 * Typed error for semantic classification failures.
 */
export class SemanticClassificationError extends Error {
	/**
	 * @param {'EMPTY_DOCUMENT'|'GEMINI_NOT_CONFIGURED'|'GEMINI_TIMEOUT'|'GEMINI_RATE_LIMIT'|'GEMINI_AUTH_ERROR'|'GEMINI_UNAVAILABLE'|'INVALID_AI_RESPONSE'} code
	 * @param {string} message
	 * @param {string[]} [details]
	 */
	constructor(code, message, details = []) {
		super(message);
		this.name = 'SemanticClassificationError';
		this.code = code;
		this.details = details;
	}
}

/**
 * Maps a heading role from a semantic splitRange to its paired body content role.
 * @param {string} headingRole
 * @returns {string}
 */
function pairedContentRoleFor(headingRole) {
	switch (headingRole) {
		case 'faq_question':
			return 'faq_answer';
		case 'cta_heading':
			return 'cta_description';
		case 'conclusion_heading':
			return 'conclusion_content';
		default:
			return 'section_content';
	}
}

/**
 * Classifies an error thrown by the AI provider into a SemanticClassificationError.
 * @param {unknown} err
 * @returns {SemanticClassificationError}
 */
function classifyProviderError(err) {
	if (err instanceof SemanticClassificationError) return err;
	const rawMsg = redact(err instanceof Error ? err.message : String(err));

	if (/abort|timeout|timed out/i.test(rawMsg)) {
		return new SemanticClassificationError(
			'GEMINI_TIMEOUT',
			`Gemini semantic classification timed out: ${rawMsg}`
		);
	}
	if (/quota|rate limit|429|resource_exhausted/i.test(rawMsg)) {
		return new SemanticClassificationError(
			'GEMINI_RATE_LIMIT',
			`Gemini API rate limit or quota exceeded: ${rawMsg}`
		);
	}
	if (/api_key_invalid|unauthenticated|api key/i.test(rawMsg)) {
		return new SemanticClassificationError(
			'GEMINI_AUTH_ERROR',
			`Gemini API authentication failed: ${rawMsg}`
		);
	}
	if (/invalid json/i.test(rawMsg)) {
		return new SemanticClassificationError(
			'INVALID_AI_RESPONSE',
			`Gemini returned malformed JSON: ${rawMsg}`
		);
	}
	return new SemanticClassificationError(
		'GEMINI_UNAVAILABLE',
		`Gemini service error: ${rawMsg}`
	);
}

/**
 * Runs a single provider call with timeout protection.
 * @param {object} params
 * @param {import('../ai/provider.js').AIProvider} params.provider
 * @param {string} params.prompt
 * @param {any} params.jsonSchema
 * @param {string} params.model
 * @param {number} params.timeoutMs
 */
async function callWithTimeout({ provider, prompt, jsonSchema, model, timeoutMs }) {
	const controller = new AbortController();
	let timer;
	try {
		const timeoutPromise = new Promise((_, reject) => {
			timer = setTimeout(() => {
				controller.abort();
				reject(new SemanticClassificationError('GEMINI_TIMEOUT', `Request exceeded ${timeoutMs}ms timeout.`));
			}, timeoutMs);
		});

		return await Promise.race([
			provider.generateStructured({
				prompt,
				jsonSchema,
				signal: controller.signal,
				model
			}),
			timeoutPromise
		]);
	} finally {
		if (timer) clearTimeout(timer);
	}
}

/**
 * Runs Phase 2 AI Semantic Document Understanding on a RichDocumentModel.
 *
 * @param {import('../document/rich-parser.js').RichDocumentModel} richModel
 * @param {object} [options]
 * @param {import('../ai/provider.js').AIProvider} [options.provider] - Optional injected provider for deterministic unit tests
 * @param {string} [options.model] - Override Gemini model name
 * @param {number} [options.maxRetries] - Max validation retries (default: env.AI_MAX_RETRIES ?? 2)
 * @param {number} [options.timeoutMs] - Per-request timeout in ms (default: 45000)
 * @returns {Promise<{
 *   mode: 'gemini' | 'custom-provider',
 *   model: string,
 *   tokensUsed: number,
 *   latencyMs: number,
 *   attempts: number,
 *   documentSignals: {
 *     hasExplicitTitle: boolean,
 *     hasFaq: boolean,
 *     hasCta: boolean,
 *     ambiguities: { blockIds: string[], question: string, candidates: string[] }[]
 *   },
 *   classifiedBlocks: {
 *     block: import('../document/rich-parser.js').RichBlock,
 *     role: string,
 *     headingLevel: number | null,
 *     isTocCandidate: boolean,
 *     faqGroupId: string | null,
 *     confidence: number,
 *     reason: string
 *   }[],
 *   semanticSplitBlocks: { parentBlockId: string, headingBlockId: string, contentBlockId: string }[],
 *   warnings: string[]
 * }>}
 */
export async function classifyDocumentSemantics(richModel, options = {}) {
	if (!richModel || !Array.isArray(richModel.blocks) || richModel.blocks.length === 0) {
		throw new SemanticClassificationError(
			'EMPTY_DOCUMENT',
			'Cannot classify an empty document with no extracted blocks.'
		);
	}

	const env = getEnv();
	const usingCustomProvider = Boolean(options.provider);
	const provider = options.provider || geminiProvider;
	const mode = usingCustomProvider ? 'custom-provider' : 'gemini';

	if (!usingCustomProvider && !env.GEMINI_API_KEY) {
		throw new SemanticClassificationError(
			'GEMINI_NOT_CONFIGURED',
			'GEMINI_API_KEY is not configured. Live Gemini semantic classification cannot run without a valid API key.'
		);
	}

	const model = options.model || env.GEMINI_MODEL || 'gemini-2.5-flash';
	const maxRetries = options.maxRetries ?? env.AI_MAX_RETRIES ?? 2;
	const timeoutMs = options.timeoutMs ?? 45000;

	const startTime = Date.now();
	let prompt = buildSemanticUnderstandingPrompt(richModel);
	let totalTokens = 0;
	let attempts = 0;
	/** @type {string[]} */
	let lastErrors = [];
	/** @type {any} */
	let validatedData = null;

	while (attempts <= maxRetries) {
		attempts += 1;
		try {
			const res = await callWithTimeout({
				provider,
				prompt,
				jsonSchema: SEMANTIC_CLASSIFICATION_JSON_SCHEMA,
				model,
				timeoutMs
			});
			totalTokens += res.tokensUsed || 0;

			const validation = validateSemanticResponse(res.data, richModel);
			if (validation.valid && validation.data) {
				validatedData = validation.data;
				break;
			}

			lastErrors = validation.errors;
			if (attempts > maxRetries) {
				throw new SemanticClassificationError(
					'INVALID_AI_RESPONSE',
					`AI semantic response failed validation after ${attempts} attempt(s): ${lastErrors.join('; ')}`,
					lastErrors
				);
			}

			prompt += `\n\n[RETRY NOTICE]: Your previous JSON response failed strict source-reference validation:\n${lastErrors
				.map((e) => `- ${e}`)
				.join('\n')}\nFix these exact issues and return ONLY valid JSON.`;
		} catch (err) {
			const classifiedErr = classifyProviderError(err);
			// Do not retry non-recoverable auth/config/rate-limit errors
			if (
				classifiedErr.code === 'GEMINI_AUTH_ERROR' ||
				classifiedErr.code === 'GEMINI_NOT_CONFIGURED' ||
				classifiedErr.code === 'GEMINI_RATE_LIMIT' ||
				attempts > maxRetries
			) {
				throw classifiedErr;
			}
			lastErrors = [classifiedErr.message];
		}
	}

	if (!validatedData) {
		throw new SemanticClassificationError(
			'INVALID_AI_RESPONSE',
			'AI semantic classification did not produce a valid response.',
			lastErrors
		);
	}

	// Reconstruct classified blocks in original document order using source blocks
	const classificationByBlockId = new Map(
		validatedData.classifications.map((c) => [c.blockId, c])
	);
	const warnings = [...(richModel.warnings || [])];
	const ambiguities = [...(validatedData.documentSignals?.ambiguities || [])];
	/** @type {any[]} */
	const classifiedBlocks = [];
	/** @type {{ parentBlockId: string, headingBlockId: string, contentBlockId: string }[]} */
	const semanticSplitBlocks = [];
	let semanticSplitCounter = 0;

	for (const block of richModel.blocks) {
		const cls = classificationByBlockId.get(block.id);
		if (!cls) {
			throw new SemanticClassificationError(
				'INVALID_AI_RESPONSE',
				`Missing classification for source block ${block.id}.`
			);
		}

		// Handle AI-requested semantic split on an unsplit block
		if (cls.splitRange) {
			const { headingEndOffset, splitText } = cls.splitRange;
			const actualPrefix = (block.text || '').slice(0, headingEndOffset).trim();
			const actualRest = (block.text || '').slice(headingEndOffset).trim();

			const richSplit = splitRichHtmlAtPrefix(
				block.html || block.text || '',
				actualPrefix || splitText.trim()
			);

			if (richSplit && actualPrefix && actualRest) {
				semanticSplitCounter += 1;
				const hId = `${block.id}-sh${semanticSplitCounter}`;
				const cId = `${block.id}-sc${semanticSplitCounter}`;

				const safeHeadingHtml = sanitizeHtmlFragment(richSplit.headingHtml);
				const safeContentHtml = sanitizeHtmlFragment(richSplit.contentHtml);

				const headingBlock = /** @type {import('../document/rich-parser.js').RichBlock} */ ({
					...block,
					id: hId,
					type: 'heading',
					level: cls.headingLevel ?? block.level ?? 2,
					text: actualPrefix,
					html: safeHeadingHtml,
					isCombinedBlock: true,
					parentBlockId: block.id,
					combinedHeadingText: actualPrefix,
					combinedContentText: actualRest
				});

				const contentBlock = /** @type {import('../document/rich-parser.js').RichBlock} */ ({
					...block,
					id: cId,
					type: 'paragraph',
					level: undefined,
					text: actualRest,
					html: safeContentHtml,
					isBold: false,
					isCombinedBlock: true,
					parentBlockId: block.id,
					combinedHeadingText: actualPrefix,
					combinedContentText: actualRest
				});

				semanticSplitBlocks.push({
					parentBlockId: block.id,
					headingBlockId: hId,
					contentBlockId: cId
				});

				classifiedBlocks.push({
					block: headingBlock,
					role: cls.role,
					headingLevel: cls.headingLevel ?? block.level ?? 2,
					isTocCandidate: Boolean(cls.isTocCandidate),
					faqGroupId: cls.faqGroupId ?? null,
					confidence: cls.confidence,
					reason: cls.reason || ''
				});

				classifiedBlocks.push({
					block: contentBlock,
					role: pairedContentRoleFor(cls.role),
					headingLevel: null,
					isTocCandidate: false,
					faqGroupId: cls.faqGroupId ?? null,
					confidence: cls.confidence,
					reason: `Paired content from semantic split of ${block.id}`
				});
				continue;
			} else {
				// Cannot safely split without risking text loss: preserve original & flag ambiguity
				const flaggedBlock = { ...block, needsSemanticSegmentation: true };
				warnings.push(
					`Semantic split requested for block ${block.id} could not preserve rich HTML safely; preserved original block as ambiguous.`
				);
				ambiguities.push({
					blockIds: [block.id],
					question: `Block ${block.id} may combine a heading and paragraph, but could not be split safely.`,
					candidates: [cls.role, 'section_content']
				});
				classifiedBlocks.push({
					block: flaggedBlock,
					role: 'ambiguous',
					headingLevel: null,
					isTocCandidate: false,
					faqGroupId: null,
					confidence: Math.min(cls.confidence, 0.5),
					reason: 'Safe rich-text split failed; preserved original block for review.'
				});
				continue;
			}
		}

		classifiedBlocks.push({
			block,
			role: cls.role,
			headingLevel: cls.headingLevel ?? block.level ?? null,
			isTocCandidate: Boolean(cls.isTocCandidate),
			faqGroupId: cls.faqGroupId ?? null,
			confidence: cls.confidence,
			reason: cls.reason || ''
		});
	}

	return {
		mode,
		model,
		tokensUsed: totalTokens,
		latencyMs: Date.now() - startTime,
		attempts,
		documentSignals: {
			hasExplicitTitle: validatedData.documentSignals?.hasExplicitTitle ?? true,
			hasFaq: validatedData.documentSignals?.hasFaq ?? false,
			hasCta: validatedData.documentSignals?.hasCta ?? false,
			ambiguities
		},
		classifiedBlocks,
		semanticSplitBlocks,
		warnings
	};
}
