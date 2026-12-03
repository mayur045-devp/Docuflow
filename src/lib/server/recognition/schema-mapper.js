/**
 * schema-mapper.js
 *
 * Phase 4, 5 & 8: Dynamic Schema-Aware Universal Strapi Mapper & Payload Validator.
 *
 * Maps a UniversalStructuredDocument + MetadataReport + MediaUploadPlan onto ANY
 * normalized Strapi ContentTypeDef (discovered from Strapi or local/fixture schemas)
 * without hardcoding content types, document text, or nonexistent CMS fields.
 *
 * @module recognition/schema-mapper
 */

import { htmlToStrapiBlocks } from '../mapping/blocks.js';
import { htmlToMarkdown } from '../mapping/richtext.js';
import { generateDeterministicMetadata } from './metadata-generator.js';
import { buildMediaUploadPlan } from './media-planner.js';

function normKey(s) {
	return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Reconstructs clean HTML from an ordered list of RichBlocks, preserving headings,
 * paragraphs, lists, tables, blockquotes, and hyperlinks.
 *
 * @param {any[]} blocks
 * @returns {string}
 */
export function blocksToRichHtml(blocks) {
	const parts = [];
	for (const b of blocks || []) {
		if (!b) continue;
		if (b.type === 'heading') {
			const lvl = Math.min(6, Math.max(2, b.level || 2));
			parts.push(`<h${lvl}>${b.html || b.text}</h${lvl}>`);
		} else if (b.type === 'list') {
			const tag = b.ordered ? 'ol' : 'ul';
			if (b.html && (b.html.includes('<li') || b.html.includes('<ul') || b.html.includes('<ol'))) {
				const inner = /^<(ul|ol)\b/i.test(b.html.trim()) ? b.html : `<${tag}>${b.html}</${tag}>`;
				parts.push(inner);
			} else if (Array.isArray(b.items)) {
				const lis = b.items.map((it) => `<li>${it.html || it.text}</li>`).join('');
				parts.push(`<${tag}>${lis}</${tag}>`);
			}
		} else if (b.type === 'table') {
			if (b.html && b.html.includes('<table')) {
				parts.push(b.html);
			} else if (Array.isArray(b.rows) && b.rows.length > 0) {
				const trs = b.rows
					.map((r, idx) => {
						const cellTag = idx === 0 && b.headerRow ? 'th' : 'td';
						return `<tr>${r.map((c) => `<${cellTag}>${c}</${cellTag}>`).join('')}</tr>`;
					})
					.join('');
				parts.push(`<table>${trs}</table>`);
			}
		} else if (b.type === 'quote') {
			parts.push(`<blockquote>${b.html || b.text}</blockquote>`);
		} else if (b.type === 'image') {
			parts.push(`<p>${b.html || `[Image: ${b.imageId || 'embedded'}]`}</p>`);
		} else {
			const inner = b.html || b.text || '';
			parts.push(/^<p\b/i.test(inner.trim()) ? inner : `<p>${inner}</p>`);
		}
	}
	return parts.join('\n');
}

/**
 * Formats an HTML fragment for a specific Strapi attribute type.
 * @param {string} html
 * @param {string} plainText
 * @param {any} attr
 */
function formatForAttrType(html, plainText, attr) {
	if (!attr) return plainText;
	switch (attr.type) {
		case 'blocks':
			return htmlToStrapiBlocks(html || `<p>${plainText}</p>`);
		case 'richtext':
			return htmlToMarkdown(html || `<p>${plainText}</p>`);
		case 'string':
		case 'text': {
			const text = html && html.includes('<') ? htmlToMarkdown(html) : plainText;
			if (attr.maxLength && text.length > attr.maxLength) {
				return text.slice(0, Math.max(1, attr.maxLength - 3)).trimEnd() + '...';
			}
			return text;
		}
		default:
			return plainText;
	}
}

/**
 * Finds the first CTA link in CTA blocks if present.
 * @param {any} cta
 * @returns {{ label: string, url: string } | null}
 */
function extractCtaLinkFromDoc(cta) {
	if (!cta) return null;
	const all = [...(cta.headingBlock ? [cta.headingBlock] : []), ...(cta.descriptionBlocks || [])];
	for (const b of all) {
		if (Array.isArray(b.hyperlinks) && b.hyperlinks.length > 0) {
			return { label: b.hyperlinks[0].text || 'Learn More', url: b.hyperlinks[0].href };
		}
	}
	return null;
}

/**
 * Maps a UniversalStructuredDocument onto a normalized Strapi ContentTypeDef.
 *
 * @param {object} params
 * @param {ReturnType<import('./structured-doc.js').buildUniversalStructuredDocument>} params.universalDoc
 * @param {any} params.contentTypeDef
 * @param {any} params.profile
 * @param {string} [params.website]
 * @param {{ buffer: Buffer, filename: string, mimeType?: string } | null} [params.coverImage]
 * @param {any[]} [params.embeddedImages]
 */
export function mapDocumentToSchemaPayload({
	universalDoc,
	contentTypeDef,
	profile,
	website,
	coverImage = null,
	embeddedImages = []
}) {
	const attrs = contentTypeDef?.attributes || {};
	const payload = /** @type {Record<string, any>} */ ({});
	/** @type {{ destinationPath: string, sourceBlockIds: string[], value: any, mappingMethod: string, validationStatus: 'valid'|'invalid'|'unresolved', issues: string[] }[]} */
	const fieldMappings = [];
	/** @type {{ field: string, type: string, required: boolean, reason: string }[]} */
	const unresolvedFields = [];
	const validationErrors = /** @type {string[]} */ ([]);
	const validationWarnings = /** @type {string[]} */ ([]);
	const mappedSourceIds = new Set();

	// 1. Website / Content-Type Isolation Check
	const docSite = normKey(universalDoc?.contentType?.website);
	const reqSite = normKey(website || profile?.website);
	if (docSite && reqSite && docSite !== 'generic' && docSite !== reqSite) {
		validationErrors.push(
			`Website mismatch: recognized document belongs to "${universalDoc.contentType.website}" but target website is "${website || profile?.website}".`
		);
	}
	const docUid = normKey(universalDoc?.contentType?.contentTypeUid);
	const schemaUid = normKey(contentTypeDef?.uid);
	if (docUid && schemaUid && docUid !== 'generic' && docUid !== schemaUid) {
		validationErrors.push(
			`Content-type mismatch: recognized "${universalDoc.contentType.contentTypeUid}" cannot map onto schema "${contentTypeDef.uid}".`
		);
	}

	// 2. Metadata Generation (Phase 6) with schema constraints
	const titleAttr = attrs.title || attrs.name || attrs.headline;
	const slugAttr = attrs.slug;
	const descAttr = attrs.description || attrs.summary || attrs.excerpt;
	const seoCompAttrs = attrs.seo?.schema?.attributes || {};

	const metadataReport = generateDeterministicMetadata(universalDoc, profile, {
		titleMaxLength: titleAttr?.maxLength || 200,
		slugMaxLength: slugAttr?.maxLength || 120,
		descriptionMaxLength: descAttr?.maxLength || 300,
		seoTitleMaxLength: seoCompAttrs.metaTitle?.maxLength || 60,
		seoDescriptionMaxLength: seoCompAttrs.metaDescription?.maxLength || 160
	});

	// 3. Dry-run Media Upload Plan (Phase 7)
	const mediaPlan = buildMediaUploadPlan({
		contentTypeDef,
		profile,
		coverImage,
		embeddedImages,
		documentTitle: metadataReport.title.value || ''
	});
	if (mediaPlan.hasErrors) {
		for (const err of mediaPlan.coverImagePlan?.errors || []) {
			validationErrors.push(err);
		}
	}

	// Helper to record a mapped field
	function recordField(destinationPath, value, sourceBlockIds, mappingMethod, issues = []) {
		for (const id of sourceBlockIds || []) mappedSourceIds.add(id);
		fieldMappings.push({
			destinationPath,
			sourceBlockIds: [...(sourceBlockIds || [])],
			value,
			mappingMethod,
			validationStatus: issues.length > 0 ? 'invalid' : 'valid',
			issues
		});
	}

	// Track whether FAQ, CTA, and specialized sections have dedicated schema targets
	const hasFaqAttr = Object.keys(attrs).some((k) => /^faqs?$/i.test(k) || normKey(k).includes('faq'));
	const hasContentNew = Boolean(attrs.contentNew?.type === 'component' && attrs.contentNew?.repeatable);
	const hasTocAttr = Object.keys(attrs).some((k) => /^(toc|tocelements|tableofcontents)$/i.test(normKey(k)));
	const hasCtaFields = Boolean(
		attrs.buttonTitle ||
			attrs.buttonSubtitle ||
			attrs.cta ||
			(attrs.sections?.type === 'dynamiczone' &&
				(attrs.sections.components || []).some((c) => c.toLowerCase().includes('cta')))
	);

	// Helper: collect all body blocks in original order (including unsupported FAQ/CTA if no dedicated field)
	function collectBodyBlocks({ includeIntro = true, includeSections = true, includeSpecialized = true } = {}) {
		const blocks = [];
		if (includeIntro) {
			blocks.push(...(universalDoc.introduction?.blocks || []));
		}
		for (const sec of universalDoc.sections || []) {
			const isSpecialized = sec.semanticRole && sec.semanticRole !== 'section_heading';
			if (isSpecialized && !includeSpecialized) continue;
			if (!isSpecialized && !includeSections) continue;

			blocks.push({ ...sec.heading, id: sec.heading.blockId, type: 'heading', level: sec.heading.level || 2 });
			blocks.push(...sec.contentBlocks);
			for (const sub of sec.subsections || []) {
				blocks.push({ ...sub.heading, id: sub.heading.blockId, type: 'heading', level: sub.heading.level || 3 });
				blocks.push(...sub.contentBlocks);
			}
		}
		if (universalDoc.conclusion) {
			if (universalDoc.conclusion.headingBlock) {
				blocks.push({ ...universalDoc.conclusion.headingBlock, type: 'heading', level: 2 });
			}
			blocks.push(...universalDoc.conclusion.contentBlocks);
		}
		// Preserve FAQ in body if schema has no FAQ component
		if (!hasFaqAttr && universalDoc.faq && universalDoc.faq.items.length > 0) {
			if (universalDoc.faq.headingBlock) {
				blocks.push({ ...universalDoc.faq.headingBlock, type: 'heading', level: 2 });
			}
			for (const item of universalDoc.faq.items) {
				blocks.push({ ...item.questionBlock, type: 'heading', level: 3 });
				blocks.push(...item.answerBlocks);
			}
		}
		// Preserve CTA in body if schema has no CTA fields
		if (!hasCtaFields && universalDoc.cta) {
			if (universalDoc.cta.headingBlock) {
				blocks.push({ ...universalDoc.cta.headingBlock, type: 'heading', level: 2 });
			}
			blocks.push(...universalDoc.cta.descriptionBlocks);
		}
		return blocks;
	}

	// Specialized role -> candidate schema attribute name aliases
	const SPECIALIZED_FIELD_ALIASES = {
		client_overview: ['clientoverview', 'client', 'aboutclient', 'clientbackground'],
		business_challenges: ['businesschallenges', 'challenges', 'challenge', 'problemstatement'],
		objectives: ['objectives', 'goals', 'projectscope'],
		solution: ['solution', 'solutions', 'approach'],
		implementation: ['implementation', 'execution', 'deployment'],
		results: ['results', 'outcomes', 'impact'],
		benefits: ['benefits', 'advantages'],
		performance_metrics: ['performancemetrics', 'metrics', 'kpis'],
		testimonials: ['testimonials', 'testimonial', 'clientquote'],
		event_highlights: ['eventhighlights', 'highlights', 'agenda'],
		speakers: ['speakers', 'presenters'],
		registration_details: ['registrationdetails', 'registration', 'rsvp']
	};

	// Determine which specialized roles actually have dedicated fields in this schema
	const mappedSpecializedRoles = new Set();
	for (const role of Object.keys(universalDoc.specializedSections || {})) {
		const aliases = SPECIALIZED_FIELD_ALIASES[role] || [normKey(role)];
		const matchedField = Object.keys(attrs).find((f) => aliases.includes(normKey(f)));
		if (matchedField) {
			mappedSpecializedRoles.add(role);
		}
	}

	// 4. Iterate dynamically over every attribute in destination schema
	for (const [fieldName, attr] of Object.entries(attrs)) {
		if (!attr || attr.manualOnly) continue;
		const nk = normKey(fieldName);

		// A. Title / Headline
		if (['title', 'headline', 'eventname'].includes(nk)) {
			if (metadataReport.title.value) {
				payload[fieldName] = metadataReport.title.value;
				recordField(fieldName, payload[fieldName], metadataReport.title.sourceBlockIds, metadataReport.title.source);
			} else {
				payload[fieldName] = null;
				unresolvedFields.push({
					field: fieldName,
					type: attr.type,
					required: Boolean(attr.required),
					reason: 'Title could not be resolved from document.'
				});
			}
			continue;
		}

		// B. Slug / UID
		if (attr.type === 'uid' || nk === 'slug') {
			if (metadataReport.slug.value) {
				payload[fieldName] = metadataReport.slug.value;
				recordField(fieldName, payload[fieldName], metadataReport.slug.sourceBlockIds, metadataReport.slug.source);
			} else {
				payload[fieldName] = null;
				unresolvedFields.push({
					field: fieldName,
					type: attr.type,
					required: Boolean(attr.required),
					reason: 'Slug could not be generated without title.'
				});
			}
			continue;
		}

		// C. Description / Summary / Excerpt
		if (['description', 'summary', 'excerpt', 'shortdescription'].includes(nk)) {
			if (metadataReport.description.value) {
				const val = formatForAttrType(
					`<p>${metadataReport.description.value}</p>`,
					metadataReport.description.value,
					attr
				);
				payload[fieldName] = val;
				recordField(fieldName, val, metadataReport.description.sourceBlockIds, metadataReport.description.source);
			} else {
				payload[fieldName] = null;
				unresolvedFields.push({
					field: fieldName,
					type: attr.type,
					required: Boolean(attr.required),
					reason: 'No description extracted or generated.'
				});
			}
			continue;
		}

		// D. Reading time ("Time", "readingTime")
		if (['time', 'readingtime', 'readtime'].includes(nk)) {
			payload[fieldName] =
				attr.type === 'number' || attr.type === 'integer'
					? metadataReport.readingTime.minutes
					: metadataReport.readingTime.value;
			recordField(fieldName, payload[fieldName], [], 'generated');
			continue;
		}

		// E. Date / Event Date / Venue / Location
		if (nk === 'date' || nk === 'publishdate' || nk === 'publisheddate') {
			if (metadataReport.date.value) {
				payload[fieldName] = metadataReport.date.value;
				recordField(fieldName, payload[fieldName], metadataReport.date.sourceBlockIds, metadataReport.date.source);
			} else {
				payload[fieldName] = null;
				unresolvedFields.push({
					field: fieldName,
					type: attr.type,
					required: Boolean(attr.required),
					reason: 'No explicit publish date in document.'
				});
			}
			continue;
		}
		if (nk === 'eventdate') {
			const b = universalDoc.metadata.eventDate?.[0];
			if (b) {
				payload[fieldName] = b.text.replace(/^(?:event\s+date|when)\s*:\s*/i, '').trim();
				recordField(fieldName, payload[fieldName], [b.id], 'extracted');
			} else {
				payload[fieldName] = null;
				unresolvedFields.push({
					field: fieldName,
					type: attr.type,
					required: Boolean(attr.required),
					reason: 'No event date found.'
				});
			}
			continue;
		}
		if (nk === 'venue') {
			const b = universalDoc.metadata.venue?.[0];
			if (b) {
				payload[fieldName] = b.text.replace(/^venue\s*:\s*/i, '').trim();
				recordField(fieldName, payload[fieldName], [b.id], 'extracted');
			} else {
				payload[fieldName] = null;
			}
			continue;
		}
		if (nk === 'location') {
			const b = universalDoc.metadata.location?.[0];
			if (b) {
				payload[fieldName] = b.text.replace(/^(?:location|where)\s*:\s*/i, '').trim();
				recordField(fieldName, payload[fieldName], [b.id], 'extracted');
			} else {
				payload[fieldName] = null;
			}
			continue;
		}

		// F. Author string or AuthorData component
		if (nk === 'authorname' || (nk === 'author' && attr.type === 'string')) {
			if (metadataReport.author.value) {
				payload[fieldName] = metadataReport.author.value;
				recordField(fieldName, payload[fieldName], metadataReport.author.sourceBlockIds, metadataReport.author.source);
			} else {
				payload[fieldName] = null;
				unresolvedFields.push({
					field: fieldName,
					type: attr.type,
					required: Boolean(attr.required),
					reason: metadataReport.author.reason
				});
			}
			continue;
		}
		if (nk === 'authordata' && attr.type === 'component' && attr.schema?.attributes) {
			if (metadataReport.author.value) {
				const comp = /** @type {Record<string, any>} */ ({});
				if (attr.schema.attributes.AuthorName) comp.AuthorName = metadataReport.author.value;
				if (attr.schema.attributes.title) comp.title = 'Author';
				payload[fieldName] = comp;
				recordField(fieldName, comp, metadataReport.author.sourceBlockIds, metadataReport.author.source);
			} else {
				payload[fieldName] = null;
				unresolvedFields.push({
					field: fieldName,
					type: 'component',
					required: Boolean(attr.required),
					reason: metadataReport.author.reason
				});
			}
			continue;
		}

		// G. Category / Tag string or relation
		if (nk === 'categoryname' || nk === 'category') {
			if (metadataReport.category.value) {
				payload[fieldName] = metadataReport.category.value;
				recordField(fieldName, payload[fieldName], [], metadataReport.category.source);
			} else {
				payload[fieldName] = null;
				unresolvedFields.push({
					field: fieldName,
					type: attr.type,
					required: Boolean(attr.required),
					reason: metadataReport.category.reason
				});
			}
			continue;
		}

		// H. Media fields
		if (attr.type === 'media') {
			if (mediaPlan.coverImagePlan && mediaPlan.coverImagePlan.destinationField === fieldName) {
				// Dry-run: never invent numeric IDs
				payload[fieldName] = attr.multiple ? [] : null;
				recordField(
					fieldName,
					{ dryRunPlan: mediaPlan.coverImagePlan },
					[],
					'dry_run_media',
					mediaPlan.coverImagePlan.errors
				);
			} else {
				payload[fieldName] = attr.multiple ? [] : null;
				unresolvedFields.push({
					field: fieldName,
					type: 'media',
					required: Boolean(attr.required),
					reason: 'No media asset mapped to this media field.'
				});
			}
			continue;
		}

		// I. SEO nested component
		if (nk === 'seo' && attr.type === 'component' && attr.schema?.attributes) {
			const seoAttrs = attr.schema.attributes;
			const seoObj = /** @type {Record<string, any>} */ ({});
			const seoSrcIds = new Set();

			if (seoAttrs.metaTitle && metadataReport.seoTitle.value) {
				seoObj.metaTitle = metadataReport.seoTitle.value;
				metadataReport.seoTitle.sourceBlockIds.forEach((id) => seoSrcIds.add(id));
			}
			if (seoAttrs.metaDescription && metadataReport.seoDescription.value) {
				seoObj.metaDescription = metadataReport.seoDescription.value;
				metadataReport.seoDescription.sourceBlockIds.forEach((id) => seoSrcIds.add(id));
			}
			if (seoAttrs.keywords && metadataReport.keywords.value) {
				seoObj.keywords = metadataReport.keywords.value;
			}
			payload[fieldName] = Object.keys(seoObj).length > 0 ? seoObj : null;
			recordField(fieldName, payload[fieldName], [...seoSrcIds], 'generated');
			continue;
		}

		// J. Repeatable contentNew / contentSections component ({ title, content, image })
		if (nk === 'contentnew' && attr.type === 'component' && attr.repeatable && attr.schema?.attributes) {
			const compAttrs = attr.schema.attributes;
			const items = [];
			const secSrcIds = [];

			for (const sec of universalDoc.sections || []) {
				const secBlocks = [
					...sec.contentBlocks,
					...sec.subsections.flatMap((sub) => [
						{ ...sub.heading, type: 'heading', level: sub.heading.level || 3 },
						...sub.contentBlocks
					])
				];
				const html = blocksToRichHtml(secBlocks);
				const plain = secBlocks.map((b) => b.text).join('\n\n');
				const item = /** @type {Record<string, any>} */ ({});
				if (compAttrs.title) item.title = sec.heading.text;
				if (compAttrs.content) item.content = formatForAttrType(html, plain, compAttrs.content);
				if (compAttrs.image) item.image = compAttrs.image.multiple ? [] : null;
				items.push(item);
				secSrcIds.push(...sec.blockIds);
			}

			// Also preserve FAQ & Conclusion in contentNew if schema has no dedicated FAQ/Conclusion fields
			if (!hasFaqAttr && universalDoc.faq && universalDoc.faq.items.length > 0) {
				const faqBlocks = universalDoc.faq.items.flatMap((it) => [
					{ ...it.questionBlock, type: 'heading', level: 3 },
					...it.answerBlocks
				]);
				const item = /** @type {Record<string, any>} */ ({});
				if (compAttrs.title) item.title = universalDoc.faq.headingBlock?.text || 'Frequently Asked Questions';
				if (compAttrs.content) {
					item.content = formatForAttrType(
						blocksToRichHtml(faqBlocks),
						faqBlocks.map((b) => b.text).join('\n\n'),
						compAttrs.content
					);
				}
				items.push(item);
				secSrcIds.push(...universalDoc.faq.blockIds);
			}

			payload[fieldName] = items;
			recordField(fieldName, items, secSrcIds, 'component_assembled');
			continue;
		}

		// K. Dedicated TOC repeatable component
		if (['toc', 'tocelements', 'tableofcontents'].includes(nk) && attr.type === 'component' && attr.repeatable) {
			const compAttrs = attr.schema?.attributes || {};
			const tocItems = (universalDoc.toc || []).map((t) => {
				const obj = /** @type {Record<string, any>} */ ({});
				if (compAttrs.title) obj.title = t.title;
				if (compAttrs.label) obj.label = t.title;
				if (compAttrs.anchorId) obj.anchorId = t.anchorId;
				if (compAttrs.anchor) obj.anchor = t.anchorId;
				if (compAttrs.slug) obj.slug = t.anchorId;
				if (compAttrs.level) obj.level = t.level;
				return obj;
			});
			payload[fieldName] = tocItems;
			recordField(
				fieldName,
				tocItems,
				(universalDoc.toc || []).map((t) => t.headingBlockId),
				'component_assembled'
			);
			continue;
		}

		// L. Dedicated FAQ repeatable component
		if (/^faqs?$/.test(nk) && attr.type === 'component' && attr.repeatable && attr.schema?.attributes) {
			const compAttrs = attr.schema.attributes;
			const faqItems = (universalDoc.faq?.items || []).map((it) => {
				const obj = /** @type {Record<string, any>} */ ({});
				if (compAttrs.question) obj.question = it.question;
				if (compAttrs.answer) {
					obj.answer = formatForAttrType(it.answerHtml, it.answerText, compAttrs.answer);
				}
				return obj;
			});
			payload[fieldName] = faqItems;
			recordField(
				fieldName,
				faqItems,
				universalDoc.faq?.blockIds || [],
				'component_assembled'
			);
			continue;
		}

		// M. CTA fields (buttonTitle, buttonSubtitle, button, cta component)
		if (nk === 'buttontitle') {
			payload[fieldName] = universalDoc.cta?.headingText || null;
			recordField(
				fieldName,
				payload[fieldName],
				universalDoc.cta?.headingBlock ? [universalDoc.cta.headingBlock.id] : [],
				universalDoc.cta?.headingText ? 'extracted' : 'unresolved'
			);
			continue;
		}
		if (nk === 'buttonsubtitle') {
			payload[fieldName] = universalDoc.cta?.descriptionText || null;
			recordField(
				fieldName,
				payload[fieldName],
				(universalDoc.cta?.descriptionBlocks || []).map((b) => b.id),
				universalDoc.cta?.descriptionText ? 'extracted' : 'unresolved'
			);
			continue;
		}
		if (nk === 'button' && attr.type === 'component' && attr.schema?.attributes) {
			const link = extractCtaLinkFromDoc(universalDoc.cta) || profile?.defaults?.ctaButton || null;
			if (link) {
				const btn = /** @type {Record<string, any>} */ ({});
				if (attr.schema.attributes.name) btn.name = link.label;
				if (attr.schema.attributes.link) btn.link = link.url;
				payload[fieldName] = btn;
				recordField(fieldName, btn, universalDoc.cta?.blockIds || [], link === profile?.defaults?.ctaButton ? 'default' : 'extracted');
			} else {
				payload[fieldName] = null;
				unresolvedFields.push({
					field: fieldName,
					type: 'component',
					required: Boolean(attr.required),
					reason: 'No CTA button label/URL found in document or profile defaults.'
				});
			}
			continue;
		}
		if (nk === 'cta' && attr.type === 'component' && attr.schema?.attributes) {
			if (universalDoc.cta) {
				const ca = attr.schema.attributes;
				const ctaObj = /** @type {Record<string, any>} */ ({});
				if (ca.title) ctaObj.title = universalDoc.cta.headingText;
				if (ca.description) ctaObj.description = universalDoc.cta.descriptionText;
				payload[fieldName] = ctaObj;
				recordField(fieldName, ctaObj, universalDoc.cta.blockIds, 'extracted');
			} else {
				payload[fieldName] = null;
			}
			continue;
		}

		// N. Dynamic Zone (e.g. sections / blocks)
		if (attr.type === 'dynamiczone') {
			const allowed = attr.components || [];
			const dzItems = [];
			const dzSrc = [];
			const ctaComp = allowed.find((c) => c.toLowerCase().includes('cta'));
			if (ctaComp && universalDoc.cta) {
				dzItems.push({
					__component: ctaComp,
					title: universalDoc.cta.headingText,
					description: universalDoc.cta.descriptionText
				});
				dzSrc.push(...universalDoc.cta.blockIds);
			}
			payload[fieldName] = dzItems;
			recordField(fieldName, dzItems, dzSrc, 'component_assembled');
			continue;
		}

		// O. Case Study & News/Events Specialized Fields
		let matchedSpecialized = false;
		for (const role of mappedSpecializedRoles) {
			const aliases = SPECIALIZED_FIELD_ALIASES[role] || [normKey(role)];
			if (aliases.includes(nk)) {
				const secs = universalDoc.specializedSections[role] || [];
				const blocks = secs.flatMap((s) => s.contentBlocks);
				const html = blocksToRichHtml(blocks);
				const plain = blocks.map((b) => b.text).join('\n\n');
				payload[fieldName] = formatForAttrType(html, plain, attr);
				recordField(
					fieldName,
					payload[fieldName],
					secs.flatMap((s) => s.blockIds),
					'extracted'
				);
				matchedSpecialized = true;
				break;
			}
		}
		if (matchedSpecialized) continue;

		// P. Main Body Content ("content", "body")
		if (['content', 'body', 'maincontent'].includes(nk)) {
			// If contentNew is also present on the schema, main content holds introduction (or full body if no contentNew)
			const bodyBlocks = hasContentNew
				? universalDoc.introduction?.blocks || []
				: collectBodyBlocks({
						includeIntro: true,
						includeSections: true,
						includeSpecialized: mappedSpecializedRoles.size === 0
					});

			// If schema has contentNew AND there are specialized sections not mapped elsewhere, include them
			const html = blocksToRichHtml(bodyBlocks);
			const plain = bodyBlocks.map((b) => b.text).join('\n\n');
			payload[fieldName] = formatForAttrType(html, plain, attr);
			recordField(
				fieldName,
				payload[fieldName],
				bodyBlocks.map((b) => b.id).filter(Boolean),
				'extracted'
			);
			continue;
		}

		// Q. Enumeration with default
		if (attr.type === 'enumeration') {
			if (attr.default && Array.isArray(attr.enum) && attr.enum.includes(attr.default)) {
				payload[fieldName] = attr.default;
				recordField(fieldName, attr.default, [], 'default');
			} else {
				payload[fieldName] = null;
				unresolvedFields.push({
					field: fieldName,
					type: 'enumeration',
					required: Boolean(attr.required),
					reason: `No value extracted for enumeration "${fieldName}" (${(attr.enum || []).join(', ')}).`
				});
			}
			continue;
		}

		// Q2. Approved fieldMappingOverrides from Phase 9 reference examples
		const overrideRole = profile?.fieldMappingOverrides?.[fieldName];
		if (overrideRole) {
			let overrideBlocks = [];
			if (universalDoc.specializedSections?.[overrideRole]) {
				overrideBlocks = universalDoc.specializedSections[overrideRole].flatMap(
					(s) => s.contentBlocks
				);
			} else if (overrideRole === 'conclusion' && universalDoc.conclusion) {
				overrideBlocks = universalDoc.conclusion.contentBlocks;
			} else if (overrideRole === 'introduction' && universalDoc.introduction) {
				overrideBlocks = universalDoc.introduction.blocks;
			} else if (overrideRole === 'cta' && universalDoc.cta) {
				overrideBlocks = universalDoc.cta.descriptionBlocks;
			}

			if (overrideBlocks.length > 0) {
				const html = blocksToRichHtml(overrideBlocks);
				const plain = overrideBlocks.map((b) => b.text).join('\n\n');
				payload[fieldName] = formatForAttrType(html, plain, attr);
				recordField(
					fieldName,
					payload[fieldName],
					overrideBlocks.map((b) => b.id),
					'approved_override'
				);
				continue;
			}
		}

		// R. Any other unknown / unconfigured schema field
		payload[fieldName] = attr.repeatable ? [] : null;
		unresolvedFields.push({
			field: fieldName,
			type: attr.type,
			required: Boolean(attr.required),
			reason: `Field "${fieldName}" (${attr.type}) has no automatic mapping rule for profile "${profile?.id}".`
		});
		fieldMappings.push({
			destinationPath: fieldName,
			sourceBlockIds: [],
			value: payload[fieldName],
			mappingMethod: 'unresolved',
			validationStatus: attr.required ? 'unresolved' : 'valid',
			issues: attr.required ? [`Required field "${fieldName}" is unresolved.`] : []
		});
	}

	// 5. Payload Validation against actual schema
	const missingRequiredFields = [];
	for (const [fieldName, attr] of Object.entries(attrs)) {
		if (!attr || attr.manualOnly || !attr.required) continue;
		const val = payload[fieldName];
		const isEmpty =
			val === null ||
			val === undefined ||
			val === '' ||
			(Array.isArray(val) && val.length === 0);
		if (isEmpty) {
			missingRequiredFields.push(fieldName);
			validationErrors.push(`Required CMS field "${fieldName}" (${attr.type}) is missing or empty.`);
		}
		if (typeof val === 'string' && attr.minLength && val.length < attr.minLength) {
			validationErrors.push(
				`Field "${fieldName}" length (${val.length}) is below minLength (${attr.minLength}).`
			);
		}
		if (typeof val === 'string' && attr.maxLength && val.length > attr.maxLength) {
			validationErrors.push(
				`Field "${fieldName}" length (${val.length}) exceeds maxLength (${attr.maxLength}).`
			);
		}
		if (attr.type === 'enumeration' && val !== null && Array.isArray(attr.enum) && !attr.enum.includes(val)) {
			validationErrors.push(
				`Field "${fieldName}" value "${val}" is not in allowed enum [${attr.enum.join(', ')}].`
			);
		}
	}

	// Verify unique TOC anchors
	const tocAnchors = (universalDoc.toc || []).map((t) => t.anchorId);
	if (new Set(tocAnchors).size !== tocAnchors.length) {
		validationErrors.push('Duplicate TOC anchor IDs detected.');
	}

	// Verify source coverage (all recognized non-excluded blocks accounted for)
	const allRecognizedIds = [
		...(universalDoc.metadata.title ? [universalDoc.metadata.title.blockId] : []),
		...(universalDoc.introduction?.blockIds || []),
		...(universalDoc.sections || []).flatMap((s) => s.blockIds),
		...(universalDoc.conclusion?.blockIds || []),
		...(universalDoc.faq?.blockIds || []),
		...(universalDoc.cta?.blockIds || [])
	];
	const unmappedBodyIds = allRecognizedIds.filter((id) => !mappedSourceIds.has(id));
	if (unmappedBodyIds.length > 0) {
		validationWarnings.push(
			`Some source blocks were not mapped to a schema field: [${unmappedBodyIds.join(', ')}].`
		);
	}

	const recognitionEligible = Boolean(universalDoc?.validationStatus?.eligibleForAutoPublish);
	const payloadReady = validationErrors.length === 0 && missingRequiredFields.length === 0;
	const finalPublicationEligible = recognitionEligible && payloadReady;

	const blockingReasons = [
		...(!recognitionEligible ? universalDoc?.validationStatus?.reviewReasons || ['Recognition requires review.'] : []),
		...validationErrors
	];

	return {
		contentType: {
			uid: contentTypeDef?.uid || profile?.contentTypeUid,
			displayName: contentTypeDef?.displayName || profile?.displayName,
			website: website || profile?.website
		},
		payload,
		metadataReport,
		mediaPlan,
		fieldMappings,
		unresolvedFields,
		coverage: {
			totalRecognizedBlocks: new Set(allRecognizedIds).size,
			mappedSourceBlocks: mappedSourceIds.size,
			unmappedBlockIds: unmappedBodyIds,
			isComplete: unmappedBodyIds.length === 0 && Boolean(universalDoc?.coverage?.isComplete)
		},
		validation: {
			valid: payloadReady,
			errors: validationErrors,
			warnings: validationWarnings,
			missingRequiredFields
		},
		eligibility: {
			recognitionEligible,
			payloadReady,
			finalPublicationEligible,
			blockingReasons
		}
	};
}
