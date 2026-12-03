/**
 * examples-store.js
 *
 * Phase 9: Approved Mapping Examples & Continuous Improvement (Model-Free).
 *
 * Stores reusable, authorized user-approved mapping examples and corrections
 * separately from document extraction logic using persistent JSON files in DATA_DIR.
 *
 * Retrieves relevant examples by website, contentTypeUid, and schemaVersion,
 * and applies approved heading/field corrections deterministically to recognition
 * profiles (not model retraining, no vector database).
 *
 * @module recognition/examples-store
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { z } from 'zod';
import { getEnv } from '../env.js';
import { canAccessContentType } from '../security/permissions.js';

const HeadingCorrectionSchema = z.object({
	headingText: z.string().min(1),
	semanticRole: z.string().min(1),
	isTocCandidate: z.boolean().optional()
});

const FieldOverrideSchema = z.object({
	destinationField: z.string().min(1),
	sourceRole: z.string().min(1)
});

export const ApprovedMappingExampleSchema = z.object({
	id: z.string().min(1).optional(),
	website: z.string().min(1),
	contentTypeUid: z.string().min(1),
	schemaVersion: z.string().min(1),
	documentHash: z.string().optional(),
	documentTitle: z.string().optional().default(''),
	strapiEntryId: z.union([z.string(), z.number()]).nullable().optional().default(null),
	headingCorrections: z.array(HeadingCorrectionSchema).optional().default([]),
	fieldOverrides: z.array(FieldOverrideSchema).optional().default([]),
	notes: z.string().optional().default('')
});

function escapeRegex(str) {
	return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Computes a deterministic schema version hash from a normalized ContentTypeDef.
 * @param {any} contentTypeDef
 * @returns {string}
 */
export function computeSchemaVersion(contentTypeDef) {
	const attrs = contentTypeDef?.attributes || {};
	const signature = Object.keys(attrs)
		.sort()
		.map((k) => `${k}:${attrs[k]?.type || ''}:${Boolean(attrs[k]?.required)}`)
		.join('|');
	return crypto.createHash('sha256').update(signature).digest('hex').slice(0, 12);
}

/**
 * Resolves the directory used to store approved mapping examples.
 * @param {string} [customDir]
 * @returns {string}
 */
function getExamplesDir(customDir) {
	if (customDir) return customDir;
	const dataDir = getEnv().DATA_DIR || '.data';
	return path.resolve(dataDir, 'approved-mapping-examples');
}

/**
 * Approves and persists a mapping correction/example.
 * Enforces server-side authorization (user must have access to contentTypeUid).
 *
 * @param {z.infer<typeof ApprovedMappingExampleSchema>} input
 * @param {{ username?: string, role?: string } | null} session
 * @param {{ storeDir?: string }} [options]
 */
export function approveAndSaveExample(input, session, options = {}) {
	if (!session || !session.role) {
		throw new Error('Unauthorized: authentication is required to approve mapping examples.');
	}
	if (!canAccessContentType(session, input.contentTypeUid)) {
		throw new Error(
			`Forbidden: role "${session.role}" cannot approve mapping examples for "${input.contentTypeUid}".`
		);
	}

	const parsed = ApprovedMappingExampleSchema.parse(input);
	const id = parsed.id || crypto.randomUUID();
	const record = {
		...parsed,
		id,
		approvedBy: {
			username: session.username || session.role,
			role: session.role
		},
		approvedAt: new Date().toISOString()
	};

	const dir = getExamplesDir(options.storeDir);
	fs.mkdirSync(dir, { recursive: true });
	const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
	fs.writeFileSync(path.join(dir, `${safeId}.json`), JSON.stringify(record, null, 2), 'utf8');

	return record;
}

/**
 * Lists and retrieves relevant approved mapping examples filtered by website,
 * contentTypeUid, and (prioritized) schemaVersion.
 *
 * @param {object} query
 * @param {string} query.website
 * @param {string} query.contentTypeUid
 * @param {string} [query.schemaVersion]
 * @param {string} [query.storeDir]
 * @returns {any[]}
 */
export function retrieveApprovedExamples({ website, contentTypeUid, schemaVersion, storeDir }) {
	const dir = getExamplesDir(storeDir);
	if (!fs.existsSync(dir)) return [];

	const results = [];
	for (const file of fs.readdirSync(dir)) {
		if (!file.endsWith('.json')) continue;
		try {
			const data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
			if (
				data.website?.toLowerCase() === website.toLowerCase() &&
				data.contentTypeUid?.toLowerCase() === contentTypeUid.toLowerCase()
			) {
				results.push(data);
			}
		} catch {
			// Skip unreadable/corrupted file
		}
	}

	// Prioritize exact schemaVersion matches first, then most recently approved
	results.sort((a, b) => {
		const aMatch = schemaVersion && a.schemaVersion === schemaVersion ? 1 : 0;
		const bMatch = schemaVersion && b.schemaVersion === schemaVersion ? 1 : 0;
		if (aMatch !== bMatch) return bMatch - aMatch;
		return String(b.approvedAt || '').localeCompare(String(a.approvedAt || ''));
	});

	return results;
}

const UNSAFE_EXAMPLE_RE = /<\s*script\b|javascript:|vbscript:|on\w+\s*=/i;
const SYSTEM_FIELDS = new Set(['id', 'documentId', 'createdAt', 'updatedAt', 'publishedAt']);

/**
 * Validates approved mapping examples against website, contentTypeUid, schemaVersion,
 * destination schema attributes, XSS safety, and inter-example conflicts before
 * applying them to a cloned recognition profile.
 *
 * @param {object} params
 * @param {any} params.baseProfile
 * @param {any[]} [params.examples]
 * @param {any} [params.contentTypeDef]
 * @param {string} [params.website]
 * @param {string} [params.contentTypeUid]
 * @param {string} [params.schemaVersion]
 */
export function validateAndApplyApprovedExamples({
	baseProfile,
	examples = [],
	contentTypeDef = null,
	website,
	contentTypeUid,
	schemaVersion
}) {
	const targetSite = (website || baseProfile?.website || '').toLowerCase();
	const targetUid = (contentTypeUid || baseProfile?.contentTypeUid || '').toLowerCase();
	const activeSchemaVersion =
		schemaVersion || (contentTypeDef ? computeSchemaVersion(contentTypeDef) : null);
	const attrs = contentTypeDef?.attributes || null;

	/** @type {any[]} */
	const appliedExamples = [];
	/** @type {{ exampleId: string, reason: string }[]} */
	const rejectedExamples = [];
	/** @type {{ type: 'heading_conflict' | 'field_conflict', key: string, values: string[], exampleIds: string[] }[]} */
	const conflicts = [];

	const seenHeadings = new Map(); // normHeading -> { role, exampleId }
	const seenFieldOverrides = new Map(); // destField -> { sourceRole, exampleId }

	const clonedRolePatterns = { ...(baseProfile.rolePatterns || {}) };
	for (const key of Object.keys(clonedRolePatterns)) {
		clonedRolePatterns[key] = [...clonedRolePatterns[key]];
	}
	const fieldMappingOverrides = { ...(baseProfile.fieldMappingOverrides || {}) };

	for (const ex of examples || []) {
		const exId = ex?.id || 'unknown';

		// 1. Website & content-type isolation
		if (targetSite && ex.website?.toLowerCase() !== targetSite) {
			rejectedExamples.push({
				exampleId: exId,
				reason: `Website mismatch: example belongs to "${ex.website}", target is "${website || baseProfile?.website}".`
			});
			continue;
		}
		if (targetUid && ex.contentTypeUid?.toLowerCase() !== targetUid) {
			rejectedExamples.push({
				exampleId: exId,
				reason: `Content type mismatch: example belongs to "${ex.contentTypeUid}", target is "${contentTypeUid || baseProfile?.contentTypeUid}".`
			});
			continue;
		}

		// 2. Schema version compatibility
		if (activeSchemaVersion && ex.schemaVersion && ex.schemaVersion !== activeSchemaVersion) {
			rejectedExamples.push({
				exampleId: exId,
				reason: `Incompatible schemaVersion "${ex.schemaVersion}" (active schema is "${activeSchemaVersion}").`
			});
			continue;
		}

		// 3. Validate headingCorrections & fieldOverrides safety + schema existence
		let exampleInvalid = false;
		for (const hc of ex.headingCorrections || []) {
			if (UNSAFE_EXAMPLE_RE.test(hc.headingText) || UNSAFE_EXAMPLE_RE.test(hc.semanticRole)) {
				rejectedExamples.push({
					exampleId: exId,
					reason: `Unsafe content detected in headingCorrection "${hc.headingText}".`
				});
				exampleInvalid = true;
				break;
			}
			const normH = hc.headingText.trim().toLowerCase();
			const prev = seenHeadings.get(normH);
			if (prev && prev.role !== hc.semanticRole) {
				conflicts.push({
					type: 'heading_conflict',
					key: hc.headingText.trim(),
					values: [prev.role, hc.semanticRole],
					exampleIds: [prev.exampleId, exId]
				});
			} else {
				seenHeadings.set(normH, { role: hc.semanticRole, exampleId: exId });
			}
		}
		if (exampleInvalid) continue;

		for (const fo of ex.fieldOverrides || []) {
			if (UNSAFE_EXAMPLE_RE.test(fo.destinationField) || UNSAFE_EXAMPLE_RE.test(fo.sourceRole)) {
				rejectedExamples.push({
					exampleId: exId,
					reason: `Unsafe content detected in fieldOverride "${fo.destinationField}".`
				});
				exampleInvalid = true;
				break;
			}
			if (SYSTEM_FIELDS.has(fo.destinationField)) {
				rejectedExamples.push({
					exampleId: exId,
					reason: `Field override cannot target system field "${fo.destinationField}".`
				});
				exampleInvalid = true;
				break;
			}
			if (attrs) {
				const targetAttr = attrs[fo.destinationField];
				if (!targetAttr || targetAttr.manualOnly) {
					rejectedExamples.push({
						exampleId: exId,
						reason: `Field override targets nonexistent or unmappable CMS field "${fo.destinationField}".`
					});
					exampleInvalid = true;
					break;
				}
			}

			const prev = seenFieldOverrides.get(fo.destinationField);
			if (prev && prev.sourceRole !== fo.sourceRole) {
				conflicts.push({
					type: 'field_conflict',
					key: fo.destinationField,
					values: [prev.sourceRole, fo.sourceRole],
					exampleIds: [prev.exampleId, exId]
				});
			} else {
				seenFieldOverrides.set(fo.destinationField, { sourceRole: fo.sourceRole, exampleId: exId });
			}
		}
		if (exampleInvalid) continue;

		// Apply only if no conflicts block it
		appliedExamples.push(ex);
	}

	// Only apply non-conflicting rules
	const conflictedHeadings = new Set(
		conflicts.filter((c) => c.type === 'heading_conflict').map((c) => c.key.toLowerCase())
	);
	const conflictedFields = new Set(
		conflicts.filter((c) => c.type === 'field_conflict').map((c) => c.key)
	);

	for (const ex of appliedExamples) {
		for (const hc of ex.headingCorrections || []) {
			if (conflictedHeadings.has(hc.headingText.trim().toLowerCase())) continue;
			if (!clonedRolePatterns[hc.semanticRole]) {
				clonedRolePatterns[hc.semanticRole] = [];
			}
			const exactRe = new RegExp(`^${escapeRegex(hc.headingText.trim())}$`, 'i');
			clonedRolePatterns[hc.semanticRole].push(exactRe);
		}
		for (const fo of ex.fieldOverrides || []) {
			if (conflictedFields.has(fo.destinationField)) continue;
			fieldMappingOverrides[fo.destinationField] = fo.sourceRole;
		}
	}

	const profile = {
		...baseProfile,
		rolePatterns: clonedRolePatterns,
		fieldMappingOverrides,
		appliedExampleIds: appliedExamples.map((e) => e.id)
	};

	return {
		profile,
		appliedExamples,
		rejectedExamples,
		conflicts,
		safe: conflicts.length === 0 && rejectedExamples.length === 0
	};
}

/**
 * Applies approved mapping examples to a recognition profile without mutating
 * the base profile definition.
 *
 * @param {any} baseProfile
 * @param {any[]} examples
 */
export function applyApprovedExamplesToProfile(baseProfile, examples = []) {
	if (!examples || examples.length === 0) return baseProfile;
	return validateAndApplyApprovedExamples({
		baseProfile,
		examples,
		website: baseProfile?.website,
		contentTypeUid: baseProfile?.contentTypeUid
	}).profile;
}
