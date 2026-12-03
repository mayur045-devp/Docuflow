<script>
	import { onMount, untrack } from 'svelte';
	import AdvancedSmartPublishing from '$lib/components/AdvancedSmartPublishing.svelte';
	import PublishingFields from '$lib/components/PublishingFields.svelte';
	let { data } = $props();
	let tab = $state('upload'),
		website = $state('12thWonder');
	let schemas = $state(untrack(() => data.initialSchemas)),
		uid = $state(untrack(() => data.initialSchemas?.contentTypes?.[0]?.uid || ''));
	let file = $state(null),
		cover = $state(null),
		mode = $state('preview');
	let busy = $state(false),
		message = $state(''),
		error = $state('');
	let page = $state(null),
		fields = $state({}),
		pages = $state([]),
		dirty = $state(false);
	let device = $state('desktop'),
		showHistory = $state(false),
		preview = $state('editor');
	let frame = $state(null),
		bridgeReady = $state(false);
	let activePreviewUrl = $state(''),
		previewView = $state('article');
	const statuses = {
		prepared: 'Ready to review',
		draft: 'CMS draft',
		published: 'Published in Strapi',
		unpublished_changes: 'Unpublished changes'
	};
	function acceptPage(next) {
		page = next;
		fields = structuredClone(next.payload);
		dirty = false;
		bridgeReady = false;
		activePreviewUrl =
			previewView === 'section' ? next.sectionPreviewUrl || next.previewUrl : next.previewUrl;
	}
	async function loadPages() {
		const res = await fetch('/api/smart-publishing/pages'),
			body = await res.json();
		if (!res.ok) throw new Error(body.error || 'Could not load pages.');
		pages = body.pages;
	}
	onMount(() => {
		loadPages().catch((err) => (error = err.message));
		const id = new URL(window.location.href).searchParams.get('page');
		if (id) openPage(id);
	});
	async function chooseWebsite(next) {
		busy = true;
		error = '';
		try {
			const res = await fetch(`/api/smart-publishing/schemas?website=${encodeURIComponent(next)}`),
				body = await res.json();
			if (!res.ok) throw new Error(body.error || 'Could not load page types.');
			website = next;
			schemas = body;
			uid = body.contentTypes?.[0]?.uid || '';
		} catch (err) {
			error = err.message;
		} finally {
			busy = false;
		}
	}
	async function process() {
		if (!file || busy) return;
		if (dirty && !window.confirm('Discard unsaved edits and create another page?')) return;
		busy = true;
		message = '';
		error = '';
		try {
			const form = new FormData();
			form.set('website', website);
			form.set('contentTypeUid', uid);
			form.set('file', file);
			form.set('persist', 'true');
			form.set('publishMode', mode);
			if (cover) form.set('coverImage', cover);
			const res = await fetch('/api/smart-publishing/process', { method: 'POST', body: form }),
				body = await res.json();
			if (!res.ok) throw new Error(body.error || 'Could not prepare document.');
			acceptPage(body.page);
			tab = 'editor';
			preview = 'editor';
			error = body.publicationError || '';
			message =
				body.page.status === 'published'
					? 'Your content was published to Strapi.'
					: 'Your page is ready. Click the content to make changes.';
			await loadPages();
		} catch (err) {
			error = err.message;
		} finally {
			busy = false;
		}
	}
	async function openPage(id) {
		if (dirty && !window.confirm('Discard unsaved changes and open this page?')) return;
		busy = true;
		error = '';
		message = '';
		try {
			const res = await fetch(`/api/smart-publishing/pages/${encodeURIComponent(id)}`),
				body = await res.json();
			if (!res.ok) throw new Error(body.error || 'Could not open page.');
			acceptPage(body);
			tab = 'editor';
			preview = 'editor';
		} catch (err) {
			error = err.message;
		} finally {
			busy = false;
		}
	}
	async function openWebsitePreview(view = 'article') {
		if (!page || busy) return;
		busy = true;
		error = '';
		try {
			const res = await fetch(`/api/smart-publishing/pages/${page.id}`);
			const latest = await res.json();
			if (!res.ok) throw new Error(latest.error || 'Could not open website preview.');
			page.previewUrl = latest.previewUrl;
			page.sectionPreviewUrl = latest.sectionPreviewUrl;
			previewView = view;
			activePreviewUrl = view === 'section' ? latest.sectionPreviewUrl : latest.previewUrl;
			bridgeReady = false;
			preview = 'website';
		} catch (err) {
			error = err.message;
		} finally {
			busy = false;
		}
	}
	function update(path, value) {
		const parts = path.split('.');
		if (parts.some((part) => ['__proto__', 'prototype', 'constructor'].includes(part))) return;
		const next = structuredClone($state.snapshot(fields));
		let obj = next;
		for (let i = 0; i < parts.length - 1; i++) {
			if (obj[parts[i]] == null || typeof obj[parts[i]] !== 'object')
				obj[parts[i]] = /^\d+$/.test(parts[i + 1]) ? [] : {};
			obj = obj[parts[i]];
		}
		obj[parts.at(-1)] = value;
		fields = next;
		dirty = true;
		message = '';
		if (bridgeReady && frame?.contentWindow && activePreviewUrl)
			frame.contentWindow.postMessage(
				{ type: 'docuflow:content', payload: next },
				new URL(activePreviewUrl).origin
			);
	}
	async function save(action, restoreRevision) {
		if (!page || busy) return;
		busy = true;
		error = '';
		message = '';
		try {
			const res = await fetch(`/api/smart-publishing/pages/${page.id}`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action,
					revision: page.revision,
					payload: fields,
					approved: true,
					restoreRevision
				})
			});
			const body = await res.json();
			if (!res.ok) {
				if (body.page && body.page.revision > page.revision && !body.staleRevision)
					acceptPage(body.page);
				throw new Error(body.error || 'Could not save page.');
			}
			acceptPage(body);
			message = {
				publish: 'Published in Strapi.',
				draft: 'Saved as a CMS draft.',
				restore: 'Previous content restored. Publish when ready.',
				refresh: body.websiteRefresh?.message,
				save: 'Changes saved in DocuFlow.'
			}[action];
			await loadPages();
		} catch (err) {
			error = err.message;
		} finally {
			busy = false;
		}
	}
	async function uploadImage(file, path, multiple = false) {
		if (!file || busy) return;
		busy = true;
		error = '';
		try {
			const form = new FormData();
			form.set('file', file);
			form.set('revision', String(page.revision));
			const res = await fetch(`/api/smart-publishing/pages/${page.id}/media`, {
					method: 'POST',
					body: form
				}),
				body = await res.json();
			if (!res.ok) throw new Error(body.error || 'Could not upload image.');
			page = body.page;
			update(path, multiple ? [{ localAsset: body.assetId }] : { localAsset: body.assetId });
		} catch (err) {
			error = err.message;
		} finally {
			busy = false;
		}
	}
	function receivePreview(event) {
		if (
			!activePreviewUrl ||
			event.source !== frame?.contentWindow ||
			event.origin !== new URL(activePreviewUrl).origin
		)
			return;
		if (event.data?.type === 'docuflow:ready') {
			if (['article', 'section'].includes(event.data.view)) previewView = event.data.view;
			bridgeReady = true;
			frame.contentWindow.postMessage(
				{ type: 'docuflow:content', payload: $state.snapshot(fields) },
				event.origin
			);
		}
		if (event.data?.type === 'docuflow:select' && typeof event.data.path === 'string') {
			preview = 'editor';
			setTimeout(() => {
				const el = document.getElementById(`edit-${event.data.path}`);
				el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
				const input = el?.querySelector('textarea, input, select');
				if (input instanceof HTMLElement) input.focus();
			}, 0);
		}
	}
	function switchTab(next) {
		if (busy) return;
		tab = next;
		error = '';
		message = '';
		if (next === 'pages') loadPages().catch((err) => (error = err.message));
	}
	function beforeLeave(event) {
		if (dirty) {
			event.preventDefault();
			event.returnValue = '';
		}
	}
</script>

<svelte:head><title>Smart Publishing · DocuFlow</title></svelte:head>
<svelte:window onbeforeunload={beforeLeave} onmessage={receivePreview} />
<div class="workspace">
	<header>
		<div>
			<p class="eyebrow">DOCUFLOW / CONTENT WORKSPACE</p>
			<h1>From document to website.</h1>
			<p>Upload your content, make it yours, and publish.</p>
		</div>
		<span class="badge">Smart Publishing</span>
	</header>
	<nav aria-label="Publishing workspace">
		<button class:active={tab === 'upload'} onclick={() => switchTab('upload')}
			>Upload document</button
		><button class:active={tab === 'pages'} onclick={() => switchTab('pages')}
			>My pages ({pages.length})</button
		>{#if page}<button class:active={tab === 'editor'} onclick={() => switchTab('editor')}
				>Edit page{dirty ? ' •' : ''}</button
			>{/if}{#if data.session?.role === 'super_admin'}<button
				class="advanced"
				class:active={tab === 'advanced'}
				onclick={() => switchTab('advanced')}>Advanced</button
			>{/if}
	</nav>
	{#if error}<div class="notice error" role="alert">
			{error}{#if page && tab === 'editor'}<button disabled={busy} onclick={() => openPage(page.id)}
					>Reopen saved page</button
				>{/if}
		</div>{/if}
	{#if message}<div class="notice success" role="status">{message}</div>{/if}
	{#if busy}<p class="working" role="status">Working on your content…</p>{/if}
	{#if tab === 'advanced'}<AdvancedSmartPublishing {data} />
	{:else if tab === 'upload'}
		<div class="upload-layout">
			<form
				class="card"
				onsubmit={(event) => {
					event.preventDefault();
					process();
				}}
			>
				<h2>Create a page</h2>
				<p class="muted">Turn your Word document into editable website content.</p>
				<div class="two">
					<label
						>Website<select
							value={website}
							disabled={busy}
							onchange={(event) => chooseWebsite(event.currentTarget.value)}
							><option>12thWonder</option><option>TestLifecycle</option></select
						></label
					><label
						>Page type<select bind:value={uid} disabled={busy}
							>{#each schemas?.contentTypes || [] as type}<option value={type.uid}
									>{type.displayName}{type.isTestOnlySchema ? ' (example)' : ''}</option
								>{/each}</select
						></label
					>
				</div>
				<label class="drop"
					>Choose a Word document<span>.docx · up to 100 MB</span><input
						data-testid="document-upload"
						type="file"
						accept=".docx"
						required
						disabled={busy}
						onchange={(event) => (file = event.currentTarget.files?.[0])}
					/></label
				>
				<label
					>Cover image <span class="muted">(optional)</span><input
						type="file"
						accept="image/png,image/jpeg,image/webp,image/gif"
						disabled={busy}
						onchange={(event) => (cover = event.currentTarget.files?.[0])}
					/></label
				>
				<fieldset disabled={busy}>
					<legend>After upload</legend><label class="choice"
						><input type="radio" bind:group={mode} value="preview" />
						<div>
							<strong>Preview first</strong><span>Check and edit your page, then publish.</span>
						</div></label
					><label class="choice"
						><input type="radio" bind:group={mode} value="automatic" />
						<div>
							<strong>Publish automatically</strong><span
								>Publish to the connected CMS when all checks pass. Anything needing review opens in
								the editor.</span
							>
						</div></label
					>
				</fieldset>
				<button class="primary full" disabled={busy || !file || !uid}
					>{busy
						? 'Preparing your page…'
						: mode === 'automatic'
							? 'Upload and publish'
							: 'Create preview'}</button
				>
			</form>
			<aside>
				<div class="card guide">
					<p class="eyebrow">A SIMPLER WAY TO PUBLISH</p>
					<h2>Your content.<br />Your website.<br />One workspace.</h2>
					<ol>
						<li>
							<strong>Upload</strong>
							<p>Bring your Word document and cover image.</p>
						</li>
						<li>
							<strong>Edit</strong>
							<p>Click the page content to change text and images.</p>
						</li>
						<li>
							<strong>Publish</strong>
							<p>Save to Strapi and request a website refresh.</p>
						</li>
					</ol>
				</div>
				{#if schemas?.schemaWarning}<div class="notice warning">
						CMS discovery is unavailable. You can prepare a preview; publishing requires a matching
						connected CMS.
					</div>{/if}
			</aside>
		</div>
	{:else if tab === 'pages'}
		<div class="card">
			<div class="bar">
				<h2>My pages</h2>
				<button class="secondary" disabled={busy} onclick={() => switchTab('upload')}
					>Upload document</button
				>
			</div>
			<p class="muted">Pages created in this workspace. Open a page to continue editing.</p>
			{#if !pages.length}<div class="empty">
					<h2>Your next page starts here.</h2>
					<p>Upload a Word document to create your first page.</p>
				</div>{:else}<div class="page-list">
					{#each pages as item}<button
							class="page-row"
							disabled={busy}
							onclick={() => openPage(item.id)}
							><div>
								<strong>{item.title}</strong><span
									>{item.website} · {item.contentTypeDisplayName}</span
								>
							</div>
							<span class="badge">{statuses[item.status] || item.status}</span><span class="muted"
								>{new Date(item.updatedAt).toLocaleDateString()}</span
							></button
						>{/each}
				</div>{/if}
		</div>
	{:else if page}
		<div class="editor-bar card">
			<div>
				<h2>{page.contentTypeDisplayName} · {page.website}</h2>
				<p class="muted">
					{dirty ? 'Unsaved changes' : 'All changes saved'} · {statuses[page.status]} · Version {page.revision}
				</p>
			</div>
			<div class="actions">
				<button class="secondary" disabled={busy || !dirty} onclick={() => save('save')}
					>Save changes</button
				><button class="secondary" disabled={busy} onclick={() => save('draft')}
					>Save CMS draft</button
				><button class="primary" disabled={busy} onclick={() => save('publish')}
					>{page.entry ? 'Publish changes' : 'Publish page'}</button
				>
			</div>
		</div>
		{#if page.websiteRefresh}<div
				class="notice"
				class:warning={page.websiteRefresh.status !== 'requested'}
			>
				{page.websiteRefresh
					.message}{#if page.status === 'published' && page.websiteRefresh.status !== 'requested'}<button
						disabled={busy || dirty}
						onclick={() => save('refresh')}>Retry refresh</button
					>{/if}
			</div>{/if}
		<div class="preview-tools">
			<div>
				<button class:active={preview === 'editor'} onclick={() => (preview = 'editor')}
					>Editable content</button
				>{#if page.previewUrl}<button
						class:active={preview === 'website' && previewView === 'article'}
						onclick={() => openWebsitePreview('article')}>Website preview</button
					>{/if}
				{#if page.sectionPreviewUrl}<button
						class:active={preview === 'website' && previewView === 'section'}
						onclick={() => openWebsitePreview('section')}>Blog section preview</button
					>{/if}
			</div>
			<div>
				<button class:active={device === 'desktop'} onclick={() => (device = 'desktop')}
					>Desktop</button
				><button class:active={device === 'mobile'} onclick={() => (device = 'mobile')}
					>Mobile</button
				><button onclick={() => (showHistory = !showHistory)}>History</button
				>{#if page.websiteUrl}<a href={page.websiteUrl} target="_blank" rel="noreferrer"
						>View website</a
					>{/if}
			</div>
		</div>
		{#if showHistory}<div class="card history">
				<h2>Previous versions</h2>
				<p class="muted">Restoring changes the saved content. Publish to update Strapi.</p>
				{#each page.history as revision}<div class="bar">
						<span
							>Version {revision.revision} · {revision.action} · {new Date(
								revision.at
							).toLocaleString()}</span
						><button
							class="secondary"
							disabled={busy || dirty}
							onclick={() => save('restore', revision.revision)}>Restore</button
						>
					</div>{/each}{#if !page.history.length}<p>No previous versions yet.</p>{/if}
			</div>{/if}
		{#if page.errors?.length}<details class="notice warning">
				<summary>{page.errors.length} item(s) need attention before publishing</summary>
				<ul>
					{#each page.errors as issue}<li>{issue}</li>{/each}
				</ul>
				<p>Save your changes to check again.</p>
			</details>{/if}
		{#if page.validation?.publicationEligibility?.requiresReview}<details class="notice warning">
				<summary>Review the document mapping before publishing</summary>
				<ul>
					{#each page.validation.requiredUserActions || [] as issue}<li>{issue}</li>{/each}
				</ul>
				<p>Check that all document content is present. Publish page confirms your review.</p>
			</details>{/if}
		{#if preview === 'website'}<div class="notice">
				{bridgeReady
					? 'Click a marked field in the website preview to edit it here.'
					: 'Website preview. Click-to-edit requires the DocuFlow preview bridge on the website.'}
			</div>
			<iframe
				title="Website preview"
				bind:this={frame}
				src={activePreviewUrl}
				class:mobile={device === 'mobile'}
				sandbox="allow-scripts allow-same-origin allow-forms"
			></iframe>
		{:else}<p class="preview-note">
				Content preview · click text to edit. Your website’s exact layout appears when its preview
				is connected.
			</p>
			<article class:mobile={device === 'mobile'}>
				<div class="paper-brand">{page.website}<span>{page.contentTypeDisplayName}</span></div>
				<PublishingFields
					schema={page.schema}
					value={fields}
					onchange={update}
					assets={page.assets}
					onupload={uploadImage}
					disabled={busy}
				/>
			</article>{/if}
	{/if}
</div>

<style>
	.workspace {
		width: 100%;
		max-width: 1240px;
		margin: auto;
		padding: 1.5rem;
		color: #e2e8f0;
		font-size: 1rem;
	}
	header,
	.bar,
	.editor-bar,
	.preview-tools {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1.5rem;
	}
	header {
		margin-bottom: 2rem;
	}
	h1 {
		font-size: clamp(1.8rem, 3vw, 2.5rem);
		font-weight: 750;
		letter-spacing: -0.04em;
		line-height: 1.2;
		margin: 0.5rem 0;
	}
	h2 {
		font-size: 1.3rem;
		font-weight: 650;
		margin: 0 0 0.5rem;
	}
	p {
		line-height: 1.6;
	}
	header p,
	.muted {
		color: #94a3b8;
	}
	.eyebrow {
		font-size: 0.75rem !important;
		letter-spacing: 0.13em;
		font-weight: 650;
		color: #a5b4fc !important;
	}
	.badge {
		border: 1px solid #334155;
		border-radius: 2rem;
		padding: 0.4rem 0.8rem;
		font-size: 0.8rem;
		white-space: nowrap;
	}
	nav {
		display: flex;
		gap: 0.5rem;
		border-bottom: 1px solid #273449;
		margin-bottom: 1.7rem;
		padding-bottom: 0.7rem;
		flex-wrap: wrap;
	}
	button,
	a {
		transition: background 0.15s;
	}
	button {
		cursor: pointer;
		font: inherit;
	}
	button:disabled {
		opacity: 0.5;
		cursor: wait;
	}
	nav button,
	.preview-tools button,
	.preview-tools a {
		padding: 0.65rem 0.9rem;
		border-radius: 0.5rem;
		color: #94a3b8;
		font-size: 0.9rem;
	}
	nav .active,
	.preview-tools .active {
		background: #312e8180;
		color: #e0e7ff;
	}
	nav .advanced {
		margin-left: auto;
	}
	.upload-layout {
		display: grid;
		grid-template-columns: minmax(0, 1.3fr) minmax(0, 0.85fr);
		gap: 1.5rem;
	}
	.card {
		background: #111927;
		border: 1px solid #283449;
		border-radius: 1rem;
		padding: 1.6rem;
	}
	.two {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1rem;
	}
	form > label,
	form > .two,
	fieldset {
		margin-top: 1.3rem;
	}
	label {
		display: block;
		font-size: 0.9rem;
		font-weight: 550;
	}
	select,
	input[type='file'] {
		display: block;
		width: 100%;
		margin-top: 0.5rem;
		padding: 0.8rem;
		border: 1px solid #334155;
		border-radius: 0.55rem;
		background: #0b1321;
		color: #e2e8f0;
		font-size: 0.95rem;
	}
	input[type='file']::file-selector-button {
		background: #273449;
		color: #e2e8f0;
		border: 0;
		border-radius: 0.35rem;
		padding: 0.4rem 0.7rem;
		margin-right: 0.7rem;
	}
	.drop {
		padding: 1.6rem;
		border: 1px dashed #6366f1;
		border-radius: 0.7rem;
		background: #312e8120;
	}
	.drop span {
		display: block;
		font-size: 0.85rem;
		color: #94a3b8;
		margin-top: 0.3rem;
	}
	fieldset {
		border: 0;
		padding: 0;
	}
	legend {
		font-size: 0.9rem;
		font-weight: 600;
		margin-bottom: 0.6rem;
	}
	.choice {
		display: flex;
		align-items: start;
		gap: 0.7rem;
		padding: 0.9rem;
		border: 1px solid #334155;
		border-radius: 0.6rem;
		margin-bottom: 0.6rem;
	}
	.choice:has(input:checked) {
		border-color: #818cf8;
		background: #312e8120;
	}
	.choice input {
		margin-top: 0.3rem;
		accent-color: #818cf8;
	}
	.choice span {
		display: block;
		font-size: 0.85rem;
		color: #94a3b8;
		font-weight: 400;
		margin-top: 0.2rem;
	}
	.primary,
	.secondary {
		border-radius: 0.55rem;
		padding: 0.7rem 1rem;
		font-weight: 600;
		font-size: 0.9rem;
		white-space: nowrap;
	}
	.primary {
		background: #818cf8;
		color: #101329;
		border: 1px solid #a5b4fc;
	}
	.primary:hover {
		background: #a5b4fc;
	}
	.secondary {
		border: 1px solid #475569;
		color: #e2e8f0;
		background: #1e293b;
	}
	.full {
		width: 100%;
		margin-top: 1rem;
	}
	.guide {
		background: linear-gradient(145deg, #1e2450, #111927);
		padding: 2rem;
	}
	.guide h2 {
		font-size: 2.3rem;
		letter-spacing: -0.035em;
		margin: 1rem 0 2rem;
		line-height: 1.25;
	}
	.guide ol {
		padding-left: 1.3rem;
	}
	.guide li {
		padding-left: 0.5rem;
		margin: 1.2rem 0;
	}
	.guide li p {
		font-size: 0.9rem;
		color: #94a3b8;
		margin-top: 0.3rem;
	}
	.notice {
		padding: 1rem 1.2rem;
		margin: 1rem 0;
		border-radius: 0.65rem;
		border: 1px solid #334155;
		background: #172237;
		font-size: 0.9rem;
		white-space: pre-line;
	}
	.notice button {
		margin-left: 0.8rem;
		text-decoration: underline;
		font-weight: 600;
	}
	.notice ul {
		padding-left: 1.3rem;
		list-style: disc;
	}
	.error {
		background: #88133730;
		border-color: #9f1239;
		color: #fecdd3;
	}
	.success {
		background: #064e3b40;
		border-color: #047857;
		color: #a7f3d0;
	}
	.warning {
		background: #78350f25;
		border-color: #92400e70;
		color: #fde68a;
	}
	.working {
		color: #c7d2fe;
		margin: 1rem 0;
	}
	.empty {
		text-align: center;
		padding: 4rem 1rem;
		color: #94a3b8;
	}
	.page-list {
		margin-top: 1rem;
	}
	.page-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		gap: 1rem;
		text-align: left;
		padding: 1.1rem 0;
		border-bottom: 1px solid #283449;
	}
	.page-row:hover {
		background: #1e293b;
	}
	.page-row div {
		flex: 1;
	}
	.page-row div span {
		display: block;
		font-size: 0.85rem;
		color: #94a3b8;
		margin-top: 0.3rem;
	}
	.page-row > .muted {
		font-size: 0.85rem;
	}
	.editor-bar {
		position: sticky;
		top: 0;
		z-index: 5;
	}
	.editor-bar h2 {
		font-size: 1.1rem;
	}
	.editor-bar p {
		font-size: 0.85rem;
	}
	.actions,
	.preview-tools > div {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.preview-tools {
		margin: 1rem 0;
	}
	.preview-note {
		font-size: 0.85rem;
		color: #94a3b8;
		margin: 1rem 0;
	}
	article {
		max-width: 940px;
		margin: auto;
		padding: 2.5rem 3rem;
		background: white;
		color: #1e293b;
		border-radius: 0.9rem;
		box-shadow: 0 16px 50px #0003;
	}
	article.mobile {
		max-width: 390px;
		padding: 1.2rem;
	}
	iframe.mobile {
		max-width: 390px;
	}
	.paper-brand {
		display: flex;
		justify-content: space-between;
		border-bottom: 2px solid #e2e8f0;
		padding-bottom: 1rem;
		margin-bottom: 1rem;
		font-weight: 750;
		color: #4f46e5;
	}
	.paper-brand span {
		font-weight: 400;
		color: #64748b;
	}
	.history {
		margin: 1rem 0;
	}
	.history .bar {
		padding: 0.7rem 0;
		border-bottom: 1px solid #334155;
		font-size: 0.85rem;
	}
	iframe {
		display: block;
		background: white;
		width: 100%;
		height: 75vh;
		margin: auto;
		border: 1px solid #475569;
		border-radius: 0.8rem;
	}
	summary {
		cursor: pointer;
	}
	button:focus-visible,
	a:focus-visible {
		outline: 2px solid #c7d2fe;
		outline-offset: 3px;
	}
	@media (max-width: 800px) {
		.workspace {
			padding: 1rem;
		}
		.upload-layout {
			grid-template-columns: 1fr;
		}
		.guide,
		header .badge {
			display: none;
		}
		.editor-bar,
		.preview-tools {
			align-items: stretch;
			flex-direction: column;
			gap: 0.8rem;
		}
		.editor-bar {
			position: static;
		}
		article {
			padding: 1.2rem;
		}
		.page-row {
			flex-wrap: wrap;
		}
		.two {
			grid-template-columns: 1fr;
		}
		.card {
			padding: 1.1rem;
		}
		.page-row > .muted {
			display: none;
		}
	}
</style>
