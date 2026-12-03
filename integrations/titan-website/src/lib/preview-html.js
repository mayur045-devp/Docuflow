// Browser-side sanitization for live preview updates; server-rendered HTML is sanitized separately.
export function previewHtml(payload, assets) {
	const result = {};
	const allowed = new Set([
		'P',
		'BR',
		'STRONG',
		'B',
		'EM',
		'I',
		'U',
		'S',
		'H1',
		'H2',
		'H3',
		'H4',
		'UL',
		'OL',
		'LI',
		'BLOCKQUOTE',
		'PRE',
		'CODE',
		'A',
		'TABLE',
		'THEAD',
		'TBODY',
		'TR',
		'TH',
		'TD',
		'SPAN',
		'IMG',
		'HR'
	]);
	function visit(value, path = '') {
		if (typeof value === 'string' && /<[a-z]/i.test(value)) {
			let source = value;
			for (const asset of assets) source = source.replaceAll(`docimg://${asset.id}`, asset.url);
			const doc = new DOMParser().parseFromString(source, 'text/html');
			doc
				.querySelectorAll('script,style,iframe,object,embed,form,svg,math')
				.forEach((node) => node.remove());
			doc.body.querySelectorAll('*').forEach((node) => {
				if (!allowed.has(node.tagName)) {
					node.replaceWith(...node.childNodes);
					return;
				}
				for (const attr of [...node.attributes]) {
					if (
						!['alt', 'title'].includes(attr.name) &&
						(!['src', 'href'].includes(attr.name) || !/^(https?:\/\/|\/(?!\/)|#)/i.test(attr.value))
					)
						node.removeAttribute(attr.name);
				}
			});
			result[path] = doc.body.innerHTML;
		} else if (value && typeof value === 'object')
			Object.entries(value).forEach(([key, item]) => visit(item, path ? `${path}.${key}` : key));
	}
	visit(payload);
	return result;
}
