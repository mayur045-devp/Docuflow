<script>
	let { value = '', path, onchange, assets = [], disabled = false } = $props();
	function clean(input) {
		const doc = new DOMParser().parseFromString(input, 'text/html');
		doc
			.querySelectorAll('script,style,iframe,object,embed,form,svg,math')
			.forEach((node) => node.remove());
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
			'IMG'
		]);
		doc.body.querySelectorAll('*').forEach((node) => {
			if (!allowed.has(node.tagName)) {
				node.replaceWith(...node.childNodes);
				return;
			}
			for (const attr of [...node.attributes]) {
				const permitted =
					attr.name === 'alt' ||
					(['href', 'src'].includes(attr.name) &&
						/^(https?:\/\/|docimg:\/\/|\/(?!\/)|#)/i.test(attr.value));
				if (!permitted) node.removeAttribute(attr.name);
			}
		});
		return doc.body.innerHTML;
	}
	function editor(node, input) {
		const display = (text) => {
			let result = clean(text || '');
			for (const asset of assets) result = result.replaceAll(`docimg://${asset.id}`, asset.url);
			return result;
		};
		node.innerHTML = display(input);
		return {
			update(next) {
				if (document.activeElement !== node) node.innerHTML = display(next);
			}
		};
	}
	function changed(input) {
		let result = clean(input);
		for (const asset of assets) result = result.replaceAll(asset.url, `docimg://${asset.id}`);
		onchange(path, result);
	}
</script>

<div class="rich" id={`edit-${path}`}>
	<div
		role="textbox"
		onkeydown={(event) => { if (event.key === 'Enter' && event.target instanceof HTMLAnchorElement) event.preventDefault(); }}
		tabindex="0"
		aria-label="Edit formatted content"
		aria-multiline="true"
		contenteditable={!disabled}
		use:editor={value}
		oninput={(event) => changed(event.currentTarget.innerHTML)}
		onclick={(event) => {
			if (event.target instanceof Element && event.target.closest('a')) event.preventDefault();
		}}
	></div>
	<p>Select text to format it with your usual keyboard shortcuts.</p>
</div>

<style>
	.rich {
		line-height: 1.8;
		font-size: 1rem;
	}
	.rich > [role='textbox'] {
		min-height: 7rem;
		padding: 0.8rem;
		border: 1px solid #e2e8f0;
		border-radius: 0.5rem;
		outline-color: #818cf8;
	}
	.rich p {
		font-size: 0.8rem;
		color: #64748b;
		margin-top: 0.5rem;
	}
	.rich :global(h2) {
		font-size: 1.5rem;
		font-weight: 700;
		margin: 1rem 0;
	}
	.rich :global(p) {
		margin: 0.6rem 0;
	}
	.rich :global(ul) {
		list-style: disc;
		padding-left: 1.5rem;
	}
	.rich :global(ol) {
		list-style: decimal;
		padding-left: 1.5rem;
	}
</style>
