import * as cheerio from 'cheerio';

/**
 * Converts inline HTML nodes into Strapi Blocks inline children.
 *
 * @param {any} el
 * @param {any} $
 * @param {object} formatting
 * @returns {any[]}
 */
function parseInlineNodes(el, $, formatting = {}) {
	const children = [];

	$(el)
		.contents()
		.each((_, node) => {
			if (node.type === 'text') {
				const text = node.data;
				if (text) {
					children.push({
						type: 'text',
						text,
						...formatting
					});
				}
				return;
			}

			if (node.type === 'tag') {
				const tag = node.tagName.toLowerCase();

				if (tag === 'strong' || tag === 'b') {
					children.push(...parseInlineNodes(node, $, { ...formatting, bold: true }));
					return;
				}

				if (tag === 'em' || tag === 'i') {
					children.push(...parseInlineNodes(node, $, { ...formatting, italic: true }));
					return;
				}

				if (tag === 'u') {
					children.push(...parseInlineNodes(node, $, { ...formatting, underline: true }));
					return;
				}

				if (tag === 's' || tag === 'del' || tag === 'strike') {
					children.push(...parseInlineNodes(node, $, { ...formatting, strikethrough: true }));
					return;
				}

				if (tag === 'code') {
					children.push(...parseInlineNodes(node, $, { ...formatting, code: true }));
					return;
				}

				if (tag === 'br') {
					children.push({ type: 'text', text: '\n', ...formatting });
					return;
				}

				if (tag === 'a') {
					const url = $(node).attr('href') || '#';
					const linkChildren = parseInlineNodes(node, $, formatting);
					children.push({
						type: 'link',
						url,
						rel: $(node).attr('rel') || '',
						target: $(node).attr('target') || '_self',
						children: linkChildren.length > 0 ? linkChildren : [{ type: 'text', text: url }]
					});
					return;
				}

				// Generic container/span
				children.push(...parseInlineNodes(node, $, formatting));
			}
		});

	return children;
}

/**
 * Converts an HTML string into Strapi Blocks JSON format.
 *
 * @param {string|any} html
 * @returns {any[]} Array of Strapi Block nodes
 */
export function htmlToStrapiBlocks(html) {
	if (!html || typeof html !== 'string') {
		if (Array.isArray(html)) return html; // already blocks
		return [{ type: 'paragraph', children: [{ type: 'text', text: '' }] }];
	}

	const trimmed = html.trim();
	if (!trimmed) {
		return [{ type: 'paragraph', children: [{ type: 'text', text: '' }] }];
	}

	// If plain text with no tags, wrap in single paragraph
	if (!trimmed.includes('<')) {
		const paragraphs = trimmed.split(/\n+/).map((paragraph) => paragraph.trim()).filter(Boolean);
		return paragraphs.map((p) => ({
			type: 'paragraph',
			children: [{ type: 'text', text: p.trim() }]
		}));
	}

	const $ = cheerio.load(trimmed, null, false);
	const blocks = [];

	const rootEls = $('body').length > 0 ? $('body').children() : $.root().children();

	// If root has text nodes without wrapper tags
	if (rootEls.length === 0 && trimmed) {
		const inlineChildren = parseInlineNodes($.root(), $);
		return [
			{
				type: 'paragraph',
				children: inlineChildren.length > 0 ? inlineChildren : [{ type: 'text', text: trimmed }]
			}
		];
	}

	rootEls.each((_, el) => {
		const tag = el.tagName?.toLowerCase();

		if (tag === 'img') {
			blocks.push({
				type: 'image',
				image: {
					url: $(el).attr('src') || '',
					alternativeText: $(el).attr('alt') || ''
				},
				children: [{ type: 'text', text: '' }]
			});
			return;
		}

		if (/^h[1-6]$/.test(tag)) {
			const level = parseInt(tag.replace('h', ''), 10);
			const children = parseInlineNodes(el, $);
			blocks.push({
				type: 'heading',
				level,
				children: children.length > 0 ? children : [{ type: 'text', text: $(el).text() }]
			});
			return;
		}

		if (tag === 'blockquote') {
			const children = parseInlineNodes(el, $);
			blocks.push({
				type: 'quote',
				children: children.length > 0 ? children : [{ type: 'text', text: $(el).text() }]
			});
			return;
		}

		if (tag === 'pre') {
			const codeText = $(el).text();
			blocks.push({
				type: 'code',
				children: [{ type: 'text', text: codeText }]
			});
			return;
		}

		if (tag === 'ul' || tag === 'ol') {
			const format = tag === 'ol' ? 'ordered' : 'unordered';
			const listItems = [];

			$(el)
				.children('li')
				.each((__, li) => {
					const liChildren = parseInlineNodes(li, $);
					listItems.push({
						type: 'list-item',
						children: liChildren.length > 0 ? liChildren : [{ type: 'text', text: $(li).text() }]
					});
				});

			if (listItems.length > 0) {
				blocks.push({
					type: 'list',
					format,
					children: listItems
				});
			}
			return;
		}

		if (tag === 'table') {
			const $table = $(el);
			const $trs = $table.find('tr');
			/** @type {string[]} */
			let headers = [];

			$trs.each((rIdx, tr) => {
				const $cells = $(tr).find('th, td');
				if (rIdx === 0 && ($(tr).find('th').length > 0 || $trs.length > 1)) {
					headers = $cells.map((_, c) => $(c).text().trim()).get();
					const headerText = headers.join(' | ');
					blocks.push({
						type: 'paragraph',
						children: [{ type: 'text', text: headerText, bold: true }]
					});
				} else {
					const rowChildren = [];
					$cells.each((cIdx, cell) => {
						const label = headers[cIdx] ? `${headers[cIdx]}: ` : '';
						const val = $(cell).text().trim();
						if (label) {
							rowChildren.push({ type: 'text', text: label, bold: true });
						}
						rowChildren.push({
							type: 'text',
							text: cIdx < $cells.length - 1 ? `${val} | ` : val
						});
					});
					if (rowChildren.length > 0) {
						blocks.push({
							type: 'paragraph',
							children: rowChildren
						});
					}
				}
			});
			return;
		}

		// Paragraph or generic block container
		const children = parseInlineNodes(el, $);
		if (children.length > 0) {
			blocks.push({
				type: 'paragraph',
				children
			});
		}
	});

	if (blocks.length === 0) {
		blocks.push({
			type: 'paragraph',
			children: [{ type: 'text', text: $($.root()).text() || '' }]
		});
	}

	return blocks;
}

function escapeHtmlText(str) {
	return String(str || '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

function renderInlineBlocks(children = []) {
	return (Array.isArray(children) ? children : [])
		.map((node) => {
			if (!node) return '';
			if (node.type === 'link') {
				const href = escapeHtmlText(node.url || '#');
				return `<a href="${href}">${renderInlineBlocks(node.children)}</a>`;
			}
			let text = escapeHtmlText(node.text || '');
			if (node.code) text = `<code>${text}</code>`;
			if (node.strikethrough) text = `<s>${text}</s>`;
			if (node.underline) text = `<u>${text}</u>`;
			if (node.italic) text = `<em>${text}</em>`;
			if (node.bold) text = `<strong>${text}</strong>`;
			return text;
		})
		.join('');
}

/**
 * Converts Strapi Blocks JSON array back to clean HTML for editing in RichTextEditor.
 *
 * @param {any} blocks
 * @returns {string}
 */
export function strapiBlocksToHtml(blocks) {
	if (!Array.isArray(blocks) || blocks.length === 0) return '';
	return blocks
		.map((block) => {
			if (!block || typeof block !== 'object') return '';
			switch (block.type) {
				case 'heading': {
					const level = Math.min(6, Math.max(1, Number(block.level) || 2));
					return `<h${level}>${renderInlineBlocks(block.children)}</h${level}>`;
				}
				case 'list': {
					const tag = block.format === 'ordered' ? 'ol' : 'ul';
					const items = (block.children || [])
						.map((li) => `<li>${renderInlineBlocks(li.children)}</li>`)
						.join('');
					return `<${tag}>${items}</${tag}>`;
				}
				case 'quote':
					return `<blockquote>${renderInlineBlocks(block.children)}</blockquote>`;
				case 'code':
					return `<pre><code>${renderInlineBlocks(block.children)}</code></pre>`;
				case 'image': {
					const src = escapeHtmlText(block.image?.url || '');
					const alt = escapeHtmlText(block.image?.alternativeText || block.image?.name || '');
					return src ? `<img src="${src}" alt="${alt}" />` : '';
				}
				case 'paragraph':
				default:
					return `<p>${renderInlineBlocks(block.children)}</p>`;
			}
		})
		.filter(Boolean)
		.join('\n');
}
