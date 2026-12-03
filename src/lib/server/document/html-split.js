/**
 * html-split.js
 *
 * Run-level / DOM-level rich HTML splitting and sanitization for combined
 * heading+paragraph blocks.
 *
 * Preserves all inline formatting (<strong>, <em>, <u>, <a href>, <img>, etc.),
 * escapes text properly via Cheerio, sanitizes unsafe tags/attributes/URLs,
 * and verifies text conservation so no content is lost or duplicated.
 *
 * @module html-split
 */

import * as cheerio from 'cheerio';

const UNSAFE_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'form']);
const UNSAFE_URL_RE = /^\s*(javascript|vbscript|data:text\/html):/i;

/**
 * Sanitizes an HTML fragment to prevent XSS while preserving safe rich-text tags.
 *
 * @param {string} html
 * @returns {string}
 */
export function sanitizeHtmlFragment(html) {
	if (!html) return '';
	const $ = cheerio.load(`<div id="__san">${html}</div>`, null, false);
	const $root = $('#__san');

	$root.find('*').each((_, el) => {
		const tag = el.tagName?.toLowerCase();
		if (tag && UNSAFE_TAGS.has(tag)) {
			$(el).remove();
			return;
		}
		const attribs = /** @type {Record<string, string>} */ (el.attribs || {});
		for (const attr of Object.keys(attribs)) {
			const lower = attr.toLowerCase();
			if (lower.startsWith('on')) {
				$(el).removeAttr(attr);
				continue;
			}
			if ((lower === 'href' || lower === 'src') && UNSAFE_URL_RE.test(attribs[attr])) {
				$(el).removeAttr(attr);
			}
		}
	});

	return $root.html()?.trim() || '';
}

/**
 * Escapes HTML special characters in plain text.
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
	return str
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

/**
 * Builds an opening HTML tag string from a Cheerio element node.
 * @param {any} el
 * @returns {string}
 */
function openTag(el) {
	const tag = el.tagName;
	const attribs = el.attribs || {};
	const attrStr = Object.entries(attribs)
		.map(([k, v]) => ` ${k}="${escapeHtml(String(v))}"`)
		.join('');
	return `<${tag}${attrStr}>`;
}

/**
 * Splits a rich HTML fragment at the exact boundary of `headingText`,
 * preserving all formatting tags, hyperlinks, and inline images in both halves.
 *
 * Returns null if the split cannot be performed safely without losing/modifying text.
 *
 * @param {string} html
 * @param {string} headingText
 * @returns {{ headingHtml: string, contentHtml: string } | null}
 */
export function splitRichHtmlAtPrefix(html, headingText) {
	if (!html || !headingText) return null;

	const targetNonWs = headingText.replace(/\s+/g, '');
	if (!targetNonWs) return null;

	const sanitizedSource = sanitizeHtmlFragment(html);
	if (!sanitizedSource) return null;

	const $ = cheerio.load(`<div id="__root">${sanitizedSource}</div>`, null, false);
	const root = $('#__root')[0];
	if (!root) return null;

	const VOID_TAGS = new Set(['br', 'img', 'hr', 'wbr']);
	let consumedNonWs = 0;
	let aborted = false;

	/**
	 * Recursively partitions a DOM node into { before: string, after: string }.
	 * @param {any} node
	 * @returns {{ before: string, after: string }}
	 */
	function partitionNode(node) {
		if (aborted) return { before: '', after: '' };

		if (node.type === 'text') {
			const data = node.data || '';
			if (consumedNonWs >= targetNonWs.length) {
				return { before: '', after: escapeHtml(data) };
			}

			let splitIdx = data.length;
			for (let i = 0; i < data.length; i++) {
				const ch = data[i];
				if (/\s/.test(ch)) {
					continue;
				}
				if (ch !== targetNonWs[consumedNonWs]) {
					aborted = true;
					return { before: '', after: '' };
				}
				consumedNonWs += 1;
				if (consumedNonWs === targetNonWs.length) {
					splitIdx = i + 1;
					break;
				}
			}

			const beforeText = data.slice(0, splitIdx);
			const afterText = data.slice(splitIdx);
			return {
				before: beforeText ? escapeHtml(beforeText) : '',
				after: afterText ? escapeHtml(afterText) : ''
			};
		}

		if (node.type === 'tag') {
			const tag = node.tagName?.toLowerCase();
			if (tag && VOID_TAGS.has(tag)) {
				const attribs = node.attribs || {};
				const attrStr = Object.entries(attribs)
					.map(([k, v]) => ` ${k}="${escapeHtml(String(v))}"`)
					.join('');
				const selfClosing = `<${tag}${attrStr}>`;
				if (consumedNonWs >= targetNonWs.length) {
					return { before: '', after: selfClosing };
				}
				return { before: selfClosing, after: '' };
			}

			let beforeInner = '';
			let afterInner = '';
			for (const child of node.children || []) {
				const res = partitionNode(child);
				if (aborted) return { before: '', after: '' };
				beforeInner += res.before;
				afterInner += res.after;
			}

			return {
				before: beforeInner ? `${openTag(node)}${beforeInner}</${node.tagName}>` : '',
				after: afterInner ? `${openTag(node)}${afterInner}</${node.tagName}>` : ''
			};
		}

		return { before: '', after: '' };
	}

	let rawBefore = '';
	let rawAfter = '';
	for (const child of root.children || []) {
		const res = partitionNode(child);
		if (aborted) return null;
		rawBefore += res.before;
		rawAfter += res.after;
	}

	// Ensure the full headingText was matched
	if (consumedNonWs !== targetNonWs.length) return null;

	// Trim trailing <br> / whitespace from heading and leading <br> / whitespace from content
	const headingHtml = sanitizeHtmlFragment(
		rawBefore.replace(/(?:<br\s*\/?>|\s)+$/gi, '').trim()
	);
	const contentHtml = sanitizeHtmlFragment(
		rawAfter.replace(/^(?:<br\s*\/?>|\s)+/gi, '').trim()
	);

	if (!headingHtml || !contentHtml) return null;

	// Conservation check: combined text must match original text (normalized whitespace)
	const norm = (s) => s.replace(/\s+/g, '');
	const origText = norm(cheerio.load(`<div>${sanitizedSource}</div>`, null, false).text());
	const hText = norm(cheerio.load(`<div>${headingHtml}</div>`, null, false).text());
	const cText = norm(cheerio.load(`<div>${contentHtml}</div>`, null, false).text());

	if (hText + cText !== origText) {
		return null;
	}

	return { headingHtml, contentHtml };
}
