/**
 * semantic-schema.js
 *
 * Phase 2: Zod validation schemas, Gemini JSON Schema, and strict source-reference
 * validation for AI Semantic Document Understanding.
 *
 * @module smart-blog/semantic-schema
 */

import { z } from 'zod';
import { Type } from '@google/genai';

/**
 * All supported semantic roles for extracted document blocks.
 */
export const SEMANTIC_ROLES = [
	'title',
	'subtitle',
	'description',
	'introduction',
	'section_heading',
	'subheading',
	'section_content',
	'image_caption',
	'faq_heading',
	'faq_question',
	'faq_answer',
	'conclusion_heading',
	'conclusion_content',
	'cta_heading',
	'cta_description',
	'author_info',
	'references',
	'seo_metadata',
	'ambiguous',
	'excluded'
];

export const SemanticRoleEnum = z.enum(/** @type {[string, ...string[]]} */ (SEMANTIC_ROLES));

export const SplitRangeSchema = z.object({
	headingEndOffset: z.number().int().positive(),
	splitText: z.string().min(1)
});

export const BlockClassificationSchema = z.object({
	blockId: z.string().min(1),
	role: SemanticRoleEnum,
	headingLevel: z.number().int().min(1).max(6).nullable().optional(),
	isTocCandidate: z.boolean().optional().default(false),
	faqGroupId: z.string().nullable().optional(),
	splitRange: SplitRangeSchema.nullable().optional(),
	confidence: z.number().min(0).max(1),
	reason: z.string().optional().default('')
});

export const AmbiguityItemSchema = z.object({
	blockIds: z.array(z.string().min(1)),
	question: z.string().min(1),
	candidates: z.array(z.string()).optional().default([])
});

export const DocumentSignalsSchema = z.object({
	hasExplicitTitle: z.boolean().optional().default(true),
	hasFaq: z.boolean().optional().default(false),
	hasCta: z.boolean().optional().default(false),
	ambiguities: z.array(AmbiguityItemSchema).optional().default([])
});

export const SemanticClassificationResponseSchema = z.object({
	documentSignals: DocumentSignalsSchema.optional().default({
		hasExplicitTitle: true,
		hasFaq: false,
		hasCta: false,
		ambiguities: []
	}),
	classifications: z.array(BlockClassificationSchema).min(1)
});

/**
 * Gemini structured output JSON Schema using @google/genai Type constants.
 */
export const SEMANTIC_CLASSIFICATION_JSON_SCHEMA = {
	type: Type.OBJECT,
	properties: {
		documentSignals: {
			type: Type.OBJECT,
			properties: {
				hasExplicitTitle: { type: Type.BOOLEAN },
				hasFaq: { type: Type.BOOLEAN },
				hasCta: { type: Type.BOOLEAN },
				ambiguities: {
					type: Type.ARRAY,
					items: {
						type: Type.OBJECT,
						properties: {
							blockIds: {
								type: Type.ARRAY,
								items: { type: Type.STRING }
							},
							question: { type: Type.STRING },
							candidates: {
								type: Type.ARRAY,
								items: { type: Type.STRING }
							}
						},
						required: ['blockIds', 'question']
					}
				}
			},
			required: ['hasExplicitTitle', 'hasFaq', 'hasCta', 'ambiguities']
		},
		classifications: {
			type: Type.ARRAY,
			items: {
				type: Type.OBJECT,
				properties: {
					blockId: { type: Type.STRING },
					role: {
						type: Type.STRING,
						enum: SEMANTIC_ROLES
					},
					headingLevel: { type: Type.INTEGER, nullable: true },
					isTocCandidate: { type: Type.BOOLEAN },
					faqGroupId: { type: Type.STRING, nullable: true },
					splitRange: {
						type: Type.OBJECT,
						nullable: true,
						properties: {
							headingEndOffset: { type: Type.INTEGER },
							splitText: { type: Type.STRING }
						},
						required: ['headingEndOffset', 'splitText']
					},
					confidence: { type: Type.NUMBER },
					reason: { type: Type.STRING }
				},
				required: ['blockId', 'role', 'isTocCandidate', 'confidence', 'reason']
			}
		}
	},
	required: ['documentSignals', 'classifications']
};

/**
 * Validates a raw AI response against Zod schema AND against the actual extracted
 * RichDocumentModel blocks (no invalid blockIds, no duplicate blockIds, no invalid
 * or overlapping split ranges, and full source block coverage).
 *
 * @param {any} rawResponse
 * @param {import('../document/rich-parser.js').RichDocumentModel} richModel
 * @returns {{ valid: boolean, data: z.infer<typeof SemanticClassificationResponseSchema> | null, errors: string[] }}
 */
export function validateSemanticResponse(rawResponse, richModel) {
	/** @type {string[]} */
	const errors = [];

	const parsed = SemanticClassificationResponseSchema.safeParse(rawResponse);
	if (!parsed.success) {
		for (const issue of parsed.error.issues) {
			errors.push(`Schema error at ${issue.path.join('.') || 'root'}: ${issue.message}`);
		}
		return { valid: false, data: null, errors };
	}

	const data = parsed.data;
	const blockMap = new Map((richModel.blocks || []).map((b) => [b.id, b]));
	/** @type {Map<string, { start: number, end: number }[]>} */
	const seenRanges = new Map();
	/** @type {Set<string>} */
	const fullBlockSeen = new Set();

	for (const item of data.classifications) {
		const block = blockMap.get(item.blockId);
		if (!block) {
			errors.push(`Invalid source reference: blockId "${item.blockId}" does not exist.`);
			continue;
		}

		if (item.splitRange) {
			if (fullBlockSeen.has(item.blockId)) {
				errors.push(
					`Overlapping reference: blockId "${item.blockId}" has both full-block and splitRange entries.`
				);
				continue;
			}
			const { headingEndOffset, splitText } = item.splitRange;
			const blockText = block.text || '';
			if (headingEndOffset <= 0 || headingEndOffset >= blockText.length) {
				errors.push(
					`Invalid splitRange on "${item.blockId}": headingEndOffset (${headingEndOffset}) must be between 1 and ${Math.max(1, blockText.length - 1)}.`
				);
				continue;
			}
			const actualPrefix = blockText.slice(0, headingEndOffset).trim();
			const expectedPrefix = splitText.trim();
			if (
				actualPrefix.replace(/\s+/g, ' ') !== expectedPrefix.replace(/\s+/g, ' ')
			) {
				errors.push(
					`Invalid splitRange on "${item.blockId}": splitText does not match block text prefix.`
				);
				continue;
			}

			const prevRanges = seenRanges.get(item.blockId) || [];
			const newRange = { start: 0, end: headingEndOffset };
			const overlaps = prevRanges.some(
				(r) => newRange.start < r.end && newRange.end > r.start
			);
			if (overlaps) {
				errors.push(`Overlapping splitRange detected on blockId "${item.blockId}".`);
				continue;
			}
			prevRanges.push(newRange);
			seenRanges.set(item.blockId, prevRanges);
		} else {
			if (fullBlockSeen.has(item.blockId) || seenRanges.has(item.blockId)) {
				errors.push(`Duplicate source reference: blockId "${item.blockId}" classified multiple times.`);
				continue;
			}
			fullBlockSeen.add(item.blockId);
		}
	}

	// Validate ambiguity blockIds
	for (const amb of data.documentSignals?.ambiguities || []) {
		for (const bid of amb.blockIds) {
			if (!blockMap.has(bid)) {
				errors.push(`Invalid ambiguity reference: blockId "${bid}" does not exist.`);
			}
		}
	}

	// Check full coverage: every block in richModel must be classified
	const coveredIds = new Set([...fullBlockSeen, ...seenRanges.keys()]);
	const missingIds = (richModel.blocks || [])
		.map((b) => b.id)
		.filter((id) => !coveredIds.has(id));

	if (missingIds.length > 0) {
		errors.push(
			`Incomplete source coverage: missing classifications for blockIds [${missingIds.join(', ')}].`
		);
	}

	return {
		valid: errors.length === 0,
		data: errors.length === 0 ? data : null,
		errors
	};
}
