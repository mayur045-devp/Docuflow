/* Load ONLY in an authenticated website preview, with data-editor-origin set. */
(() => {
	const origin = document.currentScript?.dataset.editorOrigin;
	const view = document.currentScript?.dataset.previewView;
	const renderMode = document.currentScript?.dataset.renderMode;
	if (!origin || window.parent === window) return;
	let allowed;
	try { allowed = new URL(origin).origin; } catch { return; }
	const get = (data, path) => path.split('.').reduce((value, key) => {
		if (['__proto__', 'constructor', 'prototype'].includes(key)) return undefined;
		return value && Object.hasOwn(value, key) ? value[key] : undefined;
	}, data);
	window.addEventListener('message', (event) => {
		if (event.origin !== allowed || event.source !== window.parent || event.data?.type !== 'docuflow:content') return;
		if (renderMode !== 'events') document.querySelectorAll('[data-docuflow-field]').forEach((el) => {
			const value = get(event.data.payload, el.dataset.docuflowField);
			if (typeof value === 'string' || typeof value === 'number') {
				// Safe plain text only. Website code can render structured fields itself.
				el.textContent = String(value);
			}
		});
		window.dispatchEvent(new CustomEvent('docuflow:preview-content', { detail: event.data.payload }));
	});
	document.addEventListener('click', (event) => {
		const el = event.target.closest('[data-docuflow-field]');
		if (!el) return;
		event.preventDefault(); event.stopPropagation();
		window.parent.postMessage({ type: 'docuflow:select', path: el.dataset.docuflowField }, allowed);
	}, true);
	window.parent.postMessage({ type: 'docuflow:ready', view }, allowed);
})();
