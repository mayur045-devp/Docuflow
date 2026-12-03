/**
 * validator.js
 *
 * Phase 10: Centralized Validation & Content Completeness Engine.
 *
 * Evaluates the complete processed document (RichDocumentModel, UniversalStructuredDocument,
 * mapped Strapi payload, media plan, duplicate checks, approved example safety, and
 * security constraints) before publication.
 *
 * Reuses existing DocuFlow validation, permissions, and destination-security modules.
 *
 * @module recognition/validator
 */

import { validateContentData } from '../schema/to-zod.js';
import { canAccessContentType } from '../security/permissions.js';
import { validateStrapiBaseUrl } from '../strapi/destination.js';
import { listJobs } from '../jobs/store.js';

const UNSAFE_HTML_RE = /<\s*(script|iframe|object|embed|form)\b|on[a-z]+\s*=|javascript:|vbscript:|data:text\/html/i;
const SAFE_URL_RE = /^(https?:\/\/|\/|#)/i;

function normText(s) {
	return String(s || '')
		.replace(/<[^>]*>/g, ' ')
		.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
		.replace(/[*_`~]/g, '')
		.toLowerCase()
		.replace(/\s+/g, ' ')
		.trim();
}

function normKey(s) {
	return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Recursively collects all string values from a payload object for XSS / content scanning.
 * @param {any} val
 * @param {string} [pathPrefix]
 * @returns {{ path: string, text: string }[]}
 */
function collectPayloadStrings(val, pathPrefix = '', { includeUrls = true } = {}) {
	if (val === null || val === undefined) return [];
	if (typeof val === 'string') return [{ path: pathPrefix, text: val }];
	if (Array.isArray(val)) {
		return val.flatMap((item, idx) =>
			collectPayloadStrings(item, `${pathPrefix}[${idx}]`, { includeUrls })
		);
	}
	if (typeof val === 'object') {
		// Handle Strapi blocks node { type, children, url, text }
		if (val.type && (Array.isArray(val.children) || typeof val.text === 'string')) {
			const res = [];
			if (includeUrls && typeof val.url === 'string') {
				res.push({ path: `${pathPrefix}.url`, text: val.url });
			}
			if (typeof val.text === 'string') {
				res.push({ path: `${pathPrefix}.text`, text: val.text });
			}
			if (Array.isArray(val.children)) {
				const childItems = collectPayloadStrings(val.children, `${pathPrefix}.children`, {
					includeUrls
				});
				if (!includeUrls) {
					// Concatenate inline children text cleanly without extra spaces between runs
					const inlineJoined = childItems.map((c) => c.text).join('');
					if (inlineJoined) res.push({ path: `${pathPrefix}.children`, text: inlineJoined });
				} else {
					res.push(...childItems);
				}
			}
			return res;
		}
		return Object.entries(val).flatMap(([k, v]) =>
			collectPayloadStrings(v, pathPrefix ? `${pathPrefix}.${k}` : k, { includeUrls })
		);
	}
	return [];
}

/**
 * Collects serialized text from main body fields only (excluding description/summary/seo
 * so legitimate extractive summary reuse is not flagged as body duplication).
 * @param {Record<string, any>} payload
 * @returns {string}
 */
function collectMainBodyText(payload) {
	const EXCLUDED_SUMMARY_KEYS = new Set([
		'title', 'slug', 'description', 'summary', 'excerpt', 'shortdescription',
		'seo', 'readingtime', 'time', 'date', 'eventdate', 'venue', 'location',
		'authorname', 'authordata', 'categoryname', 'category', 'coverimage', 'featuredimage', 'status'
	]);
	const chunks = [];
	for (const [k, v] of Object.entries(payload || {})) {
		if (EXCLUDED_SUMMARY_KEYS.has(normKey(k))) continue;
		for (const item of collectPayloadStrings(v, k)) {
			chunks.push(item.text);
		}
	}
	return chunks.join('\n');
}

/**
 * Validates the complete processed document before publication.
 *
 * @param {object} params
 * @param {import('../document/rich-parser.js').RichDocumentModel | null} params.richModel
 * @param {ReturnType<import('./structured-doc.js').buildUniversalStructuredDocument> | null} params.universalDoc
 * @param {ReturnType<import('./schema-mapper.js').mapDocumentToSchemaPayload> | null} params.mappingResult
 * @param {any} params.contentTypeDef
 * @param {any} params.profile
 * @param {{ username?: string, role?: string } | null} [params.session]
 * @param {string} [params.website]
 * @param {string} [params.documentSha256]
 * @param {any[]} [params.existingJobs]
 * @param {boolean} [params.checkStoredJobs=false]
 * @param {string[]} [params.existingSlugs]
 * @param {{ id?: string|number, slug?: string, status?: string }[]} [params.existingStrapiEntries]
 * @param {any} [params.exampleSafetyReport]
 * @param {string} [params.strapiDestinationUrl]
 */
export function validateProcessedDocument({
	richModel,
	universalDoc,
	mappingResult,
	contentTypeDef,
	profile,
	session = null,
	website,
	documentSha256,
	existingJobs,
	checkStoredJobs = false,
	existingSlugs = [],
	existingStrapiEntries = [],
	exampleSafetyReport = null,
	strapiDestinationUrl
}) {
	const errors = /** @type {string[]} */ ([]);
	const warnings = /** @type {string[]} */ ([]);
	const requiredUserActions = /** @type {string[]} */ ([]);

	// 1. Processing Status
	const hasBlocks = Boolean(richModel && Array.isArray(richModel.blocks) && richModel.blocks.length > 0);
	const processingErrors = [];
	if (!hasBlocks) {
		processingErrors.push('Document contains no extractable blocks (empty or corrupted document).');
	}
	errors.push(...processingErrors);
	const processingStatus = {
		ok: processingErrors.length === 0,
		hasBlocks,
		errors: processingErrors
	};

	// 2. Recognition Status & Ambiguity
	const ambiguities = [...(universalDoc?.ambiguities || [])];
	const ambiguousBlocksCount = universalDoc?.ambiguousBlocks?.length || 0;
	const recognitionErrors = [];
	if (!universalDoc) {
		recognitionErrors.push('Document recognition output is missing.');
	} else {
		if (!universalDoc.metadata?.title?.text) {
			recognitionErrors.push('Document title could not be recognized.');
			requiredUserActions.push('Provide or select the document title.');
		}
		if (ambiguousBlocksCount > 0) {
			recognitionErrors.push(`${ambiguousBlocksCount} block(s) have ambiguous semantic classification.`);
			requiredUserActions.push('Review and resolve ambiguous block classifications.');
		}
		if (ambiguities.length > 0) {
			for (const amb of ambiguities) {
				if (!recognitionErrors.some((e) => e.includes(amb.question))) {
					warnings.push(`Ambiguity: ${amb.question}`);
				}
			}
			requiredUserActions.push('Resolve flagged semantic ambiguities before automatic publishing.');
		}
	}
	errors.push(...recognitionErrors);
	const recognitionStatus = {
		ok: recognitionErrors.length === 0 && ambiguities.length === 0,
		hasTitle: Boolean(universalDoc?.metadata?.title?.text),
		ambiguities,
		ambiguousBlocksCount,
		errors: recognitionErrors
	};

	// 3. Schema Validation Status (reusing validateContentData + extra constraints)
	const schemaErrors = [];
	const payload = mappingResult?.payload || {};
	const attrs = contentTypeDef?.attributes || {};

	if (!contentTypeDef || Object.keys(attrs).length === 0) {
		schemaErrors.push('Destination Strapi schema is missing or has no attributes.');
	} else if (!mappingResult) {
		schemaErrors.push('Mapped payload is missing.');
	} else {
		// Detect unknown/nonexistent fields in payload
		for (const key of Object.keys(payload)) {
			if (!attrs[key]) {
				schemaErrors.push(`Payload contains nonexistent CMS field "${key}".`);
			}
		}

		// Reuse existing Zod schema validator (checks types, required, min/max, enum, components, dynamic zones)
		// Note: to-zod expects string for `blocks` in legacy mode, whereas Strapi 5 blocks can be array of block nodes.
		const zodCompatiblePayload = { ...payload };
		for (const [k, attr] of Object.entries(attrs)) {
			if (attr?.type === 'blocks' && Array.isArray(zodCompatiblePayload[k])) {
				zodCompatiblePayload[k] = JSON.stringify(zodCompatiblePayload[k]);
			}
		}
		const zodRes = validateContentData(contentTypeDef, zodCompatiblePayload);
		if (!zodRes.valid) {
			for (const issue of zodRes.issues) {
				schemaErrors.push(`Schema validation (${issue.path}): ${issue.message}`);
			}
		}

		// Additional checks: date formats, dynamiczone __component membership, mapper validation errors
		for (const [k, attr] of Object.entries(attrs)) {
			const val = payload[k];
			if (val !== null && val !== undefined && attr?.type === 'date') {
				if (typeof val !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(val)) {
					schemaErrors.push(`Field "${k}" has invalid date format "${val}" (expected YYYY-MM-DD).`);
				}
			}
			if (attr?.type === 'dynamiczone' && Array.isArray(val)) {
				const allowed = new Set(attr.components || []);
				for (const item of val) {
					if (!item?.__component || !allowed.has(item.__component)) {
						schemaErrors.push(
							`Dynamic zone "${k}" contains unsupported component "${item?.__component || 'missing'}".`
						);
					}
				}
			}
		}

		for (const err of mappingResult.validation?.errors || []) {
			if (!schemaErrors.includes(err)) schemaErrors.push(err);
		}
	}
	errors.push(...schemaErrors);
	const schemaValidationStatus = {
		ok: schemaErrors.length === 0,
		missingRequiredFields: mappingResult?.validation?.missingRequiredFields || [],
		unresolvedFields: mappingResult?.unresolvedFields || [],
		errors: schemaErrors
	};

	// 4. Content Completeness Validation (actual content preservation, not just IDs!)
	const completenessErrors = [];
	const missingParagraphs = [];
	const duplicatedParagraphs = [];
	const missingHeadings = [];
	const missingListItems = [];
	const missingTableCells = [];
	const missingHyperlinks = [];
	const missingImages = [];

	if (richModel && mappingResult) {
		const fullPayloadText = normText(
			collectPayloadStrings(payload, '', { includeUrls: false })
				.map((s) => s.text)
				.join(' ')
		);
		const mainBodyRaw = collectMainBodyText(payload);
		const mainBodyNorm = normText(mainBodyRaw);

		const titleId = universalDoc?.metadata?.title?.blockId;
		const excludedIds = new Set((universalDoc?.excludedBlocks || []).map((e) => e.block?.id));

		// Structural container/label headings whose content is mapped into dedicated CMS fields
		const containerLabelIds = new Set();
		if (universalDoc?.faq?.headingBlock?.id && universalDoc?.faq?.items?.length > 0) {
			containerLabelIds.add(universalDoc.faq.headingBlock.id);
		}
		for (const secs of Object.values(universalDoc?.specializedSections || {})) {
			for (const s of secs) {
				if (s.heading?.blockId) containerLabelIds.add(s.heading.blockId);
			}
		}

		// Metadata label blocks (e.g. "Event Date: October 14, 2026" -> "October 14, 2026")
		const metadataLabelBlocks = [
			...(universalDoc?.metadata?.author || []),
			...(universalDoc?.metadata?.date || []),
			...(universalDoc?.metadata?.eventDate || []),
			...(universalDoc?.metadata?.venue || []),
			...(universalDoc?.metadata?.location || []),
			...(universalDoc?.metadata?.description ? [{ id: universalDoc.metadata.description.blockId, text: universalDoc.metadata.description.text }] : [])
		];
		const metadataLabelIdSet = new Set(metadataLabelBlocks.map((m) => m.id));
		const splitChildrenByParent = new Map();
		for (const sec of universalDoc?.sections || []) {
			if (sec.heading?.parentBlockId) {
				const arr = splitChildrenByParent.get(sec.heading.parentBlockId) || [];
				arr.push(sec.heading.text);
				splitChildrenByParent.set(sec.heading.parentBlockId, arr);
			}
			for (const cb of sec.contentBlocks || []) {
				if (cb.parentBlockId) {
					const arr = splitChildrenByParent.get(cb.parentBlockId) || [];
					arr.push(cb.text);
					splitChildrenByParent.set(cb.parentBlockId, arr);
				}
			}
		}
		for (const item of universalDoc?.faq?.items || []) {
			if (item.questionBlock?.parentBlockId) {
				const arr = splitChildrenByParent.get(item.questionBlock.parentBlockId) || [];
				arr.push(item.questionBlock.text);
				splitChildrenByParent.set(item.questionBlock.parentBlockId, arr);
			}
			for (const ab of item.answerBlocks || []) {
				if (ab.parentBlockId) {
					const arr = splitChildrenByParent.get(ab.parentBlockId) || [];
					arr.push(ab.text);
					splitChildrenByParent.set(ab.parentBlockId, arr);
				}
			}
		}
		if (universalDoc?.cta?.headingBlock?.parentBlockId) {
			const arr = splitChildrenByParent.get(universalDoc.cta.headingBlock.parentBlockId) || [];
			arr.push(universalDoc.cta.headingBlock.text);
			splitChildrenByParent.set(universalDoc.cta.headingBlock.parentBlockId, arr);
		}
		for (const db of universalDoc?.cta?.descriptionBlocks || []) {
			if (db.parentBlockId) {
				const arr = splitChildrenByParent.get(db.parentBlockId) || [];
				arr.push(db.text);
				splitChildrenByParent.set(db.parentBlockId, arr);
			}
		}

		for (const b of richModel.blocks || []) {
			if (excludedIds.has(b.id) || containerLabelIds.has(b.id)) continue;

			if (b.type === 'paragraph' && (b.text || '').trim().length >= 25) {
				const nt = normText(b.text);
				const splitParts = splitChildrenByParent.get(b.id);
				if (splitParts && splitParts.length > 0) {
					const allPartsPresent = splitParts.every((p) => fullPayloadText.includes(normText(p)));
					if (!allPartsPresent) {
						missingParagraphs.push({ blockId: b.id, preview: b.text.slice(0, 80) });
					}
				} else if (metadataLabelIdSet.has(b.id)) {
					const stripped = normText(b.text.replace(/^[^:]{2,30}:\s*/, ''));
					if (stripped && !fullPayloadText.includes(stripped)) {
						missingParagraphs.push({ blockId: b.id, preview: b.text.slice(0, 80) });
					}
				} else {
					if (nt && !fullPayloadText.includes(nt)) {
						missingParagraphs.push({ blockId: b.id, preview: b.text.slice(0, 80) });
					}
				}
				// Check accidental duplication inside main body (for single-occurrence long paragraphs)
				if (nt.length >= 45) {
					const sourceCount = (richModel.blocks || []).filter(
						(x) => normText(x.text) === nt
					).length;
					if (sourceCount === 1) {
						const firstIdx = mainBodyNorm.indexOf(nt);
						if (firstIdx !== -1 && mainBodyNorm.indexOf(nt, firstIdx + nt.length) !== -1) {
							duplicatedParagraphs.push({ blockId: b.id, preview: b.text.slice(0, 80) });
						}
					}
				}
			} else if (b.type === 'heading' && b.id !== titleId) {
				const nt = normText(b.text);
				if (nt && !fullPayloadText.includes(nt)) {
					missingHeadings.push({ blockId: b.id, text: b.text });
				}
			} else if (b.type === 'list') {
				for (const it of b.items || []) {
					const nt = normText(it.text);
					if (nt && !fullPayloadText.includes(nt)) {
						missingListItems.push({ blockId: b.id, text: it.text.slice(0, 80) });
					}
				}
			} else if (b.type === 'table') {
				for (const row of b.rows || []) {
					for (const cell of row) {
						const nt = normText(cell);
						if (nt && !fullPayloadText.includes(nt)) {
							missingTableCells.push({ blockId: b.id, cell: cell.slice(0, 80) });
						}
					}
				}
			}

			for (const link of b.hyperlinks || []) {
				if (link.href && !JSON.stringify(payload).includes(link.href)) {
					missingHyperlinks.push({ blockId: b.id, href: link.href });
				}
			}
		}

		// Embedded images accounted for in mediaPlan
		const plannedImgIds = new Set(
			(mappingResult.mediaPlan?.embeddedImagePlans || []).map((p) => p.imageId)
		);
		for (const img of richModel.images || []) {
			if (!plannedImgIds.has(img.id)) {
				missingImages.push(img.id);
			}
		}

		// Check document order of main sections in contentNew if present
		if (Array.isArray(payload.contentNew) && universalDoc?.sections?.length > 0) {
			const expectedOrder = universalDoc.sections.map((s) => normText(s.heading.text));
			const actualOrder = payload.contentNew.map((c) => normText(c.title));
			let lastPos = -1;
			for (const expTitle of expectedOrder) {
				const pos = actualOrder.indexOf(expTitle);
				if (pos === -1 || pos < lastPos) {
					completenessErrors.push(
						`Section order or presence mismatch in contentNew for heading "${expTitle}".`
					);
					break;
				}
				lastPos = pos;
			}
		}

		if (missingParagraphs.length > 0) {
			completenessErrors.push(`${missingParagraphs.length} original paragraph(s) missing from mapped payload.`);
		}
		if (duplicatedParagraphs.length > 0) {
			completenessErrors.push(`${duplicatedParagraphs.length} paragraph(s) accidentally duplicated in main body.`);
		}
		if (missingHeadings.length > 0) {
			completenessErrors.push(`${missingHeadings.length} original heading(s) missing from mapped payload.`);
		}
		if (missingListItems.length > 0) {
			completenessErrors.push(`${missingListItems.length} original list item(s) missing from mapped payload.`);
		}
		if (missingTableCells.length > 0) {
			completenessErrors.push(`${missingTableCells.length} original table cell(s) missing from mapped payload.`);
		}
		if (missingHyperlinks.length > 0) {
			completenessErrors.push(`${missingHyperlinks.length} original hyperlink(s) missing from mapped payload.`);
		}
		if (missingImages.length > 0) {
			completenessErrors.push(`${missingImages.length} embedded image(s) missing from media plan.`);
		}
		if (!mappingResult.coverage?.isComplete) {
			completenessErrors.push(
				`Incomplete source block coverage: unmapped [${(mappingResult.coverage?.unmappedBlockIds || []).join(', ')}].`
			);
		}
	}

	errors.push(...completenessErrors);
	const contentCoverageStatus = {
		ok: completenessErrors.length === 0,
		missingParagraphs,
		duplicatedParagraphs,
		missingHeadings,
		missingListItems,
		missingTableCells,
		missingHyperlinks,
		missingImages,
		errors: completenessErrors
	};

	// 5. TOC & Section Validation
	const tocErrors = [];
	if (profile?.tocEnabled && universalDoc) {
		const toc = universalDoc.toc || [];
		const sections = universalDoc.sections || [];
		const secMap = new Map(sections.map((s) => [s.id, s]));
		const anchors = new Set();

		for (const item of toc) {
			if (!item.anchorId || anchors.has(item.anchorId)) {
				tocErrors.push(`Invalid or duplicate TOC anchor "${item.anchorId}".`);
			}
			anchors.add(item.anchorId);
			const sec = secMap.get(item.sectionId);
			if (!sec) {
				tocErrors.push(`Orphan TOC element "${item.title}" references missing section "${item.sectionId}".`);
			}
		}

		for (const sec of sections) {
			if (sec.heading.level < 2) {
				tocErrors.push(`Invalid section heading level ${sec.heading.level} for "${sec.heading.text}".`);
			}
			for (const sub of sec.subsections || []) {
				if (sub.heading.level <= sec.heading.level) {
					tocErrors.push(`Invalid subsection hierarchy for "${sub.heading.text}".`);
				}
			}
		}
	}
	errors.push(...tocErrors);
	const tocAndSectionStatus = {
		ok: tocErrors.length === 0,
		skippedNotRequired: !profile?.tocEnabled,
		tocCount: universalDoc?.toc?.length || 0,
		errors: tocErrors
	};

	// 6. FAQ & CTA Validation
	const faqCtaErrors = [];
	if (universalDoc?.faq?.items?.length > 0) {
		const seenQuestions = new Set();
		for (const item of universalDoc.faq.items) {
			const nq = normText(item.question);
			if (!nq) {
				faqCtaErrors.push('FAQ item has an empty question.');
			} else if (seenQuestions.has(nq)) {
				faqCtaErrors.push(`Duplicate FAQ question detected: "${item.question}".`);
			}
			seenQuestions.add(nq);
			if (!normText(item.answerText)) {
				faqCtaErrors.push(`FAQ question "${item.question}" is missing an answer.`);
			}
		}
	}
	if (universalDoc?.cta) {
		const ctaUrl = payload.button?.link;
		if (ctaUrl && !SAFE_URL_RE.test(String(ctaUrl))) {
			faqCtaErrors.push(`Unsafe or invalid CTA button URL "${ctaUrl}".`);
		}
		if (attrs.button?.required && (!payload.button?.name || !payload.button?.link)) {
			faqCtaErrors.push('Required CTA button label or URL is missing.');
		}
	}
	errors.push(...faqCtaErrors);
	const faqAndCtaStatus = {
		ok: faqCtaErrors.length === 0,
		faqCount: universalDoc?.faq?.items?.length || 0,
		hasCta: Boolean(universalDoc?.cta),
		errors: faqCtaErrors
	};

	// 7. Media Validation Status
	const mediaPlan = mappingResult?.mediaPlan || null;
	const mediaErrors = [];
	if (mediaPlan?.hasErrors) {
		for (const err of mediaPlan.coverImagePlan?.errors || []) mediaErrors.push(err);
		for (const ep of mediaPlan.embeddedImagePlans || []) {
			for (const err of ep.errors || []) mediaErrors.push(err);
		}
	}
	if (mediaPlan?.ambiguities?.length > 0) {
		for (const amb of mediaPlan.ambiguities) {
			warnings.push(`Media ambiguity: ${amb.reason}`);
		}
		requiredUserActions.push('Clarify destination media field assignment.');
	}
	// Do not re-add coverImagePlan errors if already in schemaErrors
	for (const err of mediaErrors) {
		if (!errors.includes(err)) errors.push(err);
	}
	const mediaValidationStatus = {
		ok: mediaErrors.length === 0 && (mediaPlan?.ambiguities?.length || 0) === 0,
		dryRun: true,
		uploadedToProduction: false,
		coverImageValid: mediaPlan?.coverImagePlan ? mediaPlan.coverImagePlan.valid : null,
		errors: mediaErrors
	};

	// 8. Duplicate Detection Status
	const duplicateErrors = [];
	let jobsToCheck = existingJobs || [];
	if (!existingJobs && checkStoredJobs) {
		try {
			jobsToCheck = listJobs();
		} catch {
			jobsToCheck = [];
		}
	}
	const duplicateDocJob = documentSha256
		? jobsToCheck.find((j) => j.sha256 === documentSha256)
		: null;
	if (duplicateDocJob) {
		duplicateErrors.push(
			`Duplicate document detected: identical SHA-256 already processed in job "${duplicateDocJob.id}".`
		);
	}

	const slug = payload.slug;
	const duplicateSlugMatch =
		slug &&
		(existingSlugs.includes(slug) ||
			existingStrapiEntries.find((e) => e.slug === slug));

	let operationMode = 'create_new';
	if (duplicateSlugMatch) {
		operationMode = 'duplicate_slug_conflict';
		duplicateErrors.push(
			`Duplicate slug "${slug}" already exists in destination CMS; automatic overwrite is blocked.`
		);
		requiredUserActions.push('Change slug or explicitly choose update workflow.');
	}
	errors.push(...duplicateErrors);
	const duplicateDetectionStatus = {
		ok: duplicateErrors.length === 0,
		isDuplicateDocument: Boolean(duplicateDocJob),
		isDuplicateSlug: Boolean(duplicateSlugMatch),
		operationMode,
		errors: duplicateErrors
	};

	// 9. Approved Mapping Examples Safety Status
	const exampleErrors = [];
	if (exampleSafetyReport) {
		if (exampleSafetyReport.conflicts?.length > 0) {
			exampleErrors.push(
				`${exampleSafetyReport.conflicts.length} conflicting approved mapping rule(s) detected.`
			);
			requiredUserActions.push('Resolve conflicting approved mapping examples.');
		}
		if (exampleSafetyReport.rejectedExamples?.length > 0) {
			warnings.push(
				`${exampleSafetyReport.rejectedExamples.length} incompatible or unsafe approved example(s) were rejected.`
			);
		}
	}
	errors.push(...exampleErrors);
	const approvedExamplesStatus = {
		ok: exampleErrors.length === 0,
		appliedCount: exampleSafetyReport?.appliedExamples?.length || 0,
		rejectedExamples: exampleSafetyReport?.rejectedExamples || [],
		conflicts: exampleSafetyReport?.conflicts || [],
		errors: exampleErrors
	};

	// 10. Security Validation Status
	const securityErrors = [];
	if (session !== null && contentTypeDef?.uid) {
		if (!canAccessContentType(session, contentTypeDef.uid)) {
			securityErrors.push(
				`Unauthorized: role "${session?.role || 'anonymous'}" cannot publish to "${contentTypeDef.uid}".`
			);
		}
	}
	if (strapiDestinationUrl) {
		try {
			validateStrapiBaseUrl(strapiDestinationUrl);
		} catch (err) {
			securityErrors.push(
				`Untrusted CMS destination: ${err instanceof Error ? err.message : String(err)}`
			);
		}
	}
	for (const { path: fieldPath, text } of collectPayloadStrings(payload)) {
		if (UNSAFE_HTML_RE.test(text)) {
			securityErrors.push(`Unsafe HTML or script vector detected in field "${fieldPath}".`);
		}
	}
	for (const b of richModel?.blocks || []) {
		for (const link of b.hyperlinks || []) {
			if (link.href && /^\s*(javascript|vbscript|data:text\/html):/i.test(link.href)) {
				securityErrors.push(`Unsafe hyperlink "${link.href}" detected in block "${b.id}".`);
			}
		}
	}
	errors.push(...securityErrors);
	const securityValidationStatus = {
		ok: securityErrors.length === 0,
		authorized: session ? Boolean(contentTypeDef?.uid && canAccessContentType(session, contentTypeDef.uid)) : null,
		errors: securityErrors
	};

	// Deduplicate errors/warnings/actions
	const uniqueErrors = [...new Set(errors)];
	const uniqueWarnings = [...new Set(warnings)];
	const uniqueActions = [...new Set(requiredUserActions)];

	const payloadReady =
		processingStatus.ok &&
		schemaValidationStatus.ok &&
		contentCoverageStatus.ok &&
		tocAndSectionStatus.ok &&
		faqAndCtaStatus.ok &&
		mediaValidationStatus.ok &&
		securityValidationStatus.ok;

	const dryRunEligible =
		payloadReady &&
		recognitionStatus.ok &&
		duplicateDetectionStatus.ok &&
		approvedExamplesStatus.ok;

	return {
		processingStatus,
		recognitionStatus,
		schemaValidationStatus,
		contentCoverageStatus,
		tocAndSectionStatus,
		faqAndCtaStatus,
		mediaValidationStatus,
		duplicateDetectionStatus,
		approvedExamplesStatus,
		securityValidationStatus,
		errors: uniqueErrors,
		warnings: uniqueWarnings,
		ambiguities,
		unresolvedFields: mappingResult?.unresolvedFields || [],
		requiredUserActions: uniqueActions,
		sourceReferences: mappingResult?.fieldMappings?.map((f) => ({
			destinationPath: f.destinationPath,
			sourceBlockIds: f.sourceBlockIds,
			mappingMethod: f.mappingMethod
		})) || [],
		payloadReadiness: {
			ready: payloadReady,
			dryRunOnly: true,
			reasons: payloadReady ? [] : uniqueErrors
		},
		publicationEligibility: {
			dryRunEligible,
			requiresReview: !dryRunEligible,
			blockingReasons: uniqueErrors,
			finalChecksRequiredAtPublishTime: [
				'live_media_upload',
				'remote_slug_uniqueness_recheck',
				'server_side_auth_recheck',
				'strapi_schema_recheck'
			]
		}
	};
}
