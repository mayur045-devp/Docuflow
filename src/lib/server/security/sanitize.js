import * as cheerio from 'cheerio';

const DANGEROUS_TAGS = 'script, iframe, object, embed, form, input, button, textarea, select, style, link, meta, base';

/**
 * Sanitizes HTML strings from rich-text editors or Strapi entries to prevent XSS.
 * Removes dangerous tags, inline event handlers (on*), and javascript: URLs.
 *
 * @param {string} html
 * @returns {string}
 */
export function sanitizeHtml(html) {
	if (!html || typeof html !== 'string') return '';
	if (!html.includes('<')) return html;

	const $ = cheerio.load(html, null, false);
	$(DANGEROUS_TAGS).remove();

	$('*').each((_, el) => {
		const attribs = el.attribs || {};
		for (const attrName of Object.keys(attribs)) {
			const lower = attrName.toLowerCase();
			if (lower.startsWith('on')) {
				$(el).removeAttr(attrName);
				continue;
			}
			if (lower === 'href' || lower === 'src' || lower === 'xlink:href') {
				const val = String(attribs[attrName] || '')
					.replace(/[\u0000-\u0020]+/g, '')
					.toLowerCase();
				if (
					val.startsWith('javascript:') ||
					val.startsWith('vbscript:') ||
					val.startsWith('data:text/html')
				) {
					$(el).removeAttr(attrName);
				}
			}
		}
	});

	return $.html();
}

/**
 * Recursively sanitizes rich-text and string HTML fields in an object according to schema.
 *
 * @param {any} data
 * @param {any} schema
 * @returns {any}
 */
export function sanitizePayloadBySchema(data, schema) {
	if (!data || typeof data !== 'object' || !schema?.attributes) return data;
	const out = Array.isArray(data) ? [...data] : { ...data };

	for (const [key, attr] of Object.entries(schema.attributes)) {
		const val = out[key];
		if (val === undefined || val === null) continue;

		if ((attr.type === 'richtext' || attr.type === 'blocks') && typeof val === 'string') {
			out[key] = sanitizeHtml(val);
		} else if (attr.type === 'component' && attr.schema) {
			if (attr.repeatable && Array.isArray(val)) {
				out[key] = val.map((item) => sanitizePayloadBySchema(item, attr.schema));
			} else if (typeof val === 'object') {
				out[key] = sanitizePayloadBySchema(val, attr.schema);
			}
		} else if (attr.type === 'dynamiczone' && Array.isArray(val) && attr.schemas) {
			out[key] = val.map((item) => {
				if (item && item.__component && attr.schemas[item.__component]) {
					return sanitizePayloadBySchema(item, attr.schemas[item.__component]);
				}
				return item;
			});
		}
	}

	return out;
}
