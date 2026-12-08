/**
 * Matches a clicked element descriptor from the website preview iframe
 * against the currently loaded Strapi entry's formData and schema.
 */

/**
 * Strips HTML tags, Strapi shortcode tags (e.g. [highlight]...[/highlight]),
 * and normalizes whitespace for text comparison.
 * @param {any} raw
 * @returns {string}
 */
function normalizeText(raw) {
	if (raw === null || raw === undefined) return '';
	return String(raw)
		.replace(/<[^>]+>/g, ' ')
		.replace(/\[\/?[a-z0-9_-]+(?:\s+[^\]]*)?\]/gi, ' ')
		.replace(/&nbsp;/gi, ' ')
		.replace(/&amp;/gi, '&')
		.replace(/\s+/g, ' ')
		.trim()
		.toLowerCase();
}

/**
 * Unwraps proxied media URLs (e.g. /api/content-manager/media/proxy?path=...)
 * to their underlying asset URL.
 * @param {string} url
 * @returns {string}
 */
function decodeMediaUrl(url) {
	if (!url || typeof url !== 'string') return '';
	try {
		if (url.includes('?')) {
			const qs = url.split('?')[1];
			const params = new URLSearchParams(qs);
			const inner = params.get('path') || params.get('url');
			if (inner) return decodeURIComponent(inner);
		}
	} catch {
		// ignore malformed URLs
	}
	return url;
}

/**
 * Extracts a filename from a URL or path.
 * @param {string} url
 * @returns {string}
 */
function extractFilename(url) {
	const decoded = decodeMediaUrl(url);
	if (!decoded) return '';
	try {
		const clean = decoded.split('?')[0].split('#')[0];
		const parts = clean.split('/');
		return (parts[parts.length - 1] || '').toLowerCase();
	} catch {
		return '';
	}
}

/**
 * Scores how well a candidate field value matches the clicked element descriptor.
 * @param {string} candidateText
 * @param {string} targetText
 * @param {string} contextText
 * @returns {number}
 */
function scoreTextMatch(candidateText, targetText, contextText) {
	if (!candidateText || !targetText) return 0;
	if (candidateText === targetText) return 100;
	if (targetText.length >= 3 && candidateText.includes(targetText)) {
		const ratio = targetText.length / candidateText.length;
		return Math.round(65 + Math.min(30, ratio * 30));
	}
	if (candidateText.length >= 3 && targetText.includes(candidateText)) {
		const ratio = candidateText.length / targetText.length;
		return Math.round(55 + Math.min(25, ratio * 25));
	}
	if (contextText && candidateText.includes(contextText)) {
		return 35;
	}
	return 0;
}

/**
 * Recursively finds Strapi formData fields matching a clicked preview element.
 *
 * @param {Record<string, any>} formData
 * @param {any} schema
 * @param {{ text?: string, src?: string, alt?: string, href?: string, contextText?: string }} selection
 * @returns {Array<{ path: string, topKey: string, label: string, preview: string, score: number }>}
 */
export function findMatchingFields(formData, schema, selection) {
	if (!formData || typeof formData !== 'object' || !selection) return [];

	const targetText = normalizeText(selection.text || '');
	const targetAlt = normalizeText(selection.alt || '');
	const targetSrc = decodeMediaUrl(String(selection.src || '').trim()).toLowerCase();
	const targetFile = extractFilename(targetSrc);
	const contextText = normalizeText(selection.contextText || '');

	if (!targetText && !targetAlt && !targetSrc) return [];

	/** @type {Array<{ path: string, topKey: string, label: string, preview: string, score: number }>} */
	const matches = [];
	const seenPaths = new Set();

	const addMatch = (path, topKey, preview, score) => {
		if (score <= 0 || seenPaths.has(path)) return;
		seenPaths.add(path);
		matches.push({
			path,
			topKey,
			label: path,
			preview: String(preview || '').slice(0, 140),
			score
		});
	};

	const walk = (val, path, topKey) => {
		if (val === null || val === undefined) return;

		if (typeof val === 'string' || typeof val === 'number') {
			const norm = normalizeText(val);
			if (!norm) return;
			let score = scoreTextMatch(norm, targetText, contextText);
			if (!score && targetAlt) {
				score = scoreTextMatch(norm, targetAlt, contextText);
			}
			if (!score && targetFile && norm.includes(targetFile)) {
				score = 85;
			}
			if (score > 0) {
				addMatch(path, topKey, norm, score);
			}
			return;
		}

		if (Array.isArray(val)) {
			val.forEach((item, idx) => {
				walk(item, `${path}[${idx}]`, topKey);
			});
			return;
		}

		if (typeof val === 'object') {
			// Media object check
			if (typeof val.url === 'string' || typeof val.alternativeText === 'string') {
				const mediaUrl = String(val.url || '').toLowerCase();
				const mediaFile = extractFilename(mediaUrl);
				const mediaAlt = normalizeText(val.alternativeText || '');
				if (targetSrc && mediaUrl && (targetSrc.includes(mediaUrl) || mediaUrl.includes(targetSrc))) {
					addMatch(path, topKey, val.name || val.url, 95);
					return;
				}
				if (targetFile && mediaFile && targetFile === mediaFile) {
					addMatch(path, topKey, val.name || val.url, 90);
					return;
				}
				if (targetAlt && mediaAlt && mediaAlt === targetAlt) {
					addMatch(path, topKey, val.alternativeText, 85);
					return;
				}
			}

			for (const [k, child] of Object.entries(val)) {
				if (k === '__component' || k === 'id' || k === 'documentId') continue;
				const nextPath = path ? `${path}.${k}` : k;
				walk(child, nextPath, topKey || k);
			}
		}
	};

	const attrs = schema?.attributes || {};
	const keys = Object.keys(attrs).length > 0 ? Object.keys(attrs) : Object.keys(formData);
	for (const key of keys) {
		if (formData[key] !== undefined) {
			walk(formData[key], key, key);
		}
	}

	return matches.sort((a, b) => b.score - a.score);
}

/**
 * Drills into a matched field path (e.g. "sections[4].features[1].title" or "Hero.Button.name")
 * and returns the innermost component/block object and its single-field (or component) schema
 * so the exact matched field can be edited immediately at the top without scrolling.
 *
 * @param {Record<string, any>} formData
 * @param {any} schema
 * @param {{ path: string, topKey: string }} match
 * @returns {{ targetSchema: any, targetData: any, scopeLabel: string } | null}
 */
export function resolvePinnedEditorTarget(formData, schema, match) {
	if (!formData || !schema?.attributes || !match?.path) return null;

	const tokens = [];
	const re = /([^.[\]]+)|\[(\d+)\]/g;
	let m;
	while ((m = re.exec(match.path)) !== null) {
		tokens.push(m[2] !== undefined ? Number(m[2]) : m[1]);
	}
	if (tokens.length === 0) return null;

	let currData = formData;
	let currSchema = schema;
	let lastContainerData = formData;
	let lastContainerSchema = schema;
	let lastFieldKey = String(tokens[0]);

	for (let i = 0; i < tokens.length; i++) {
		const tok = tokens[i];
		if (typeof tok === 'number') {
			if (!Array.isArray(currData) || currData[tok] === undefined) break;
			currData = currData[tok];
			// For dynamic zones, resolve the block's component schema via __component
			if (currSchema?.type === 'dynamiczone' && currData?.__component) {
				currSchema = currSchema.schemas?.[currData.__component] || null;
			} else if (currSchema?.type === 'component') {
				currSchema = currSchema.schema || null;
			}
			if (currSchema?.attributes && currData && typeof currData === 'object') {
				lastContainerData = currData;
				lastContainerSchema = currSchema;
			}
			continue;
		}

		const attr = currSchema?.attributes?.[tok];
		if (!attr) break;

		if (currSchema?.attributes && currData && typeof currData === 'object') {
			lastContainerData = currData;
			lastContainerSchema = currSchema;
			lastFieldKey = tok;
		}

		const isLast = i === tokens.length - 1;
		if (isLast) break;

		const nextVal = currData?.[tok];
		if (nextVal === undefined || nextVal === null) break;

		if (attr.type === 'component' && !attr.repeatable) {
			currData = nextVal;
			currSchema = attr.schema || null;
			if (currSchema?.attributes && currData && typeof currData === 'object') {
				lastContainerData = currData;
				lastContainerSchema = currSchema;
			}
		} else if (attr.type === 'component' && attr.repeatable) {
			currData = nextVal;
			currSchema = attr;
		} else if (attr.type === 'dynamiczone') {
			currData = nextVal;
			currSchema = attr;
		} else {
			break;
		}
	}

	const matchedAttr = lastContainerSchema?.attributes?.[lastFieldKey];
	if (!matchedAttr || !lastContainerData || typeof lastContainerData !== 'object') {
		return null;
	}

	return {
		targetSchema: {
			...lastContainerSchema,
			attributes: {
				[lastFieldKey]: matchedAttr
			}
		},
		targetData: lastContainerData,
		scopeLabel: match.path
	};
}
