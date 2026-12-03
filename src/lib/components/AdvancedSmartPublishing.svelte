<script>
	import { onDestroy } from 'svelte';

	let { data } = $props();

	const WEBSITES = [
		{ id: '12thWonder', label: '12thWonder', subtitle: 'Blogs, Articles & Case Studies' },
		{ id: 'TestLifecycle', label: 'TestLifecycle', subtitle: 'Titan Blogs, Case Studies & News/Events' }
	];

	const PIPELINE_STAGES = [
		{ id: 'guard', label: 'Security & DOCX Validation' },
		{ id: 'extract', label: 'Universal DOCX Rich Extraction' },
		{ id: 'recognize', label: 'Model-Free Semantic Recognition' },
		{ id: 'structure', label: 'Structured Content & TOC Assembly' },
		{ id: 'map', label: 'Dynamic Strapi Schema Mapping' },
		{ id: 'validate', label: 'Phase 10 Completeness & Security Validation' }
	];

	// Website & Schema State
	let selectedWebsite = $state('12thWonder');
	let schemaOverride = $state(null);
	const schemaData = $derived(
		schemaOverride ?? data?.initialSchemas ?? { source: '', schemaWarning: '', contentTypes: [] }
	);
	let selectedContentTypeUidOverride = $state('');
	const selectedContentTypeUid = $derived(
		selectedContentTypeUidOverride || schemaData?.contentTypes?.[0]?.uid || ''
	);
	let loadingSchemas = $state(false);
	let schemaError = $state('');

	// Upload State
	let docxFile = $state(null);
	let coverImageFile = $state(null);
	let coverImagePreviewUrl = $state('');
	let selectedCoverField = $state('');
	let isDraggingDocx = $state(false);

	// Processing State
	let isProcessing = $state(false);
	let processError = $state('');
	let result = $state(null);

	// Review & Edit State
	let activeTab = $state('fields'); // 'fields' | 'preview' | 'validation' | 'source'
	let editablePayload = $state({});
	let jsonDrafts = $state({});
	let jsonErrors = $state({});
	let focusedField = $state('');
	let isRevalidating = $state(false);
	let revalidateMessage = $state('');

	// Approve Reusable Rule State
	let showRuleForm = $state(false);
	let ruleType = $state('heading'); // 'heading' | 'field'
	let ruleHeadingText = $state('');
	let ruleSemanticRole = $state('section_heading');
	let ruleDestField = $state('');
	let ruleSourceRole = $state('description');
	let ruleNotes = $state('');
	let isSavingRule = $state(false);
	let ruleFeedback = $state('');

	const selectedContentType = $derived(
		(schemaData?.contentTypes || []).find((ct) => ct.uid === selectedContentTypeUid) || null
	);

	const mediaFields = $derived.by(() => {
		const attrs = selectedContentType?.schema?.attributes || {};
		return Object.entries(attrs)
			.filter(([, attr]) => attr?.type === 'media')
			.map(([name]) => name);
	});

	const highlightedBlockIds = $derived.by(() => {
		if (!focusedField || !result?.mappingResult?.fieldMappings) return new Set();
		const fm = result.mappingResult.fieldMappings.find((m) => m.destinationPath === focusedField);
		return new Set(fm?.sourceBlockIds || []);
	});

	onDestroy(() => {
		if (coverImagePreviewUrl) URL.revokeObjectURL(coverImagePreviewUrl);
	});

	async function switchWebsite(siteId) {
		if (siteId === selectedWebsite && !schemaError) return;
		selectedWebsite = siteId;
		// Clear incompatible state on website switch
		result = null;
		editablePayload = {};
		jsonDrafts = {};
		jsonErrors = {};
		focusedField = '';
		processError = '';
		revalidateMessage = '';
		ruleFeedback = '';
		selectedCoverField = '';
		await fetchSchemas(siteId, false);
	}

	async function fetchSchemas(siteId, forceRefresh = false) {
		loadingSchemas = true;
		schemaError = '';
		try {
			const res = await fetch(
				`/api/smart-publishing/schemas?website=${encodeURIComponent(siteId)}${forceRefresh ? '&refresh=1' : ''}`
			);
			const json = await res.json();
			if (!res.ok) {
				schemaError = json.error || 'Failed to load schemas';
				return;
			}
			schemaOverride = json;
			const list = json.contentTypes || [];
			if (!list.some((c) => c.uid === selectedContentTypeUid)) {
				selectedContentTypeUidOverride = list[0]?.uid || '';
			}
		} catch (err) {
			schemaError = err?.message || 'Network error while loading schemas';
		} finally {
			loadingSchemas = false;
		}
	}

	function handleContentTypeChange(uid) {
		selectedContentTypeUidOverride = uid;
		selectedCoverField = '';
		result = null;
		editablePayload = {};
		jsonDrafts = {};
		jsonErrors = {};
		focusedField = '';
		processError = '';
		revalidateMessage = '';
	}

	function onDocxSelected(file) {
		if (!file) return;
		docxFile = file;
		processError = '';
	}

	function onCoverSelected(file) {
		if (coverImagePreviewUrl) {
			URL.revokeObjectURL(coverImagePreviewUrl);
			coverImagePreviewUrl = '';
		}
		coverImageFile = file || null;
		if (file) {
			coverImagePreviewUrl = URL.createObjectURL(file);
		}
	}

	function syncEditableState(processed) {
		const payload = structuredClone(processed?.mappingResult?.payload || {});
		editablePayload = payload;
		const drafts = {};
		const attrs = processed?.schema?.attributes || {};
		for (const [k, attr] of Object.entries(attrs)) {
			if (['blocks', 'component', 'dynamiczone', 'json'].includes(attr?.type)) {
				drafts[k] = JSON.stringify(payload[k] ?? null, null, 2);
			}
		}
		jsonDrafts = drafts;
		jsonErrors = {};
		focusedField = '';
	}

	async function processDocument() {
		if (isProcessing || !docxFile || !selectedContentTypeUid) return;
		isProcessing = true;
		processError = '';
		revalidateMessage = '';
		ruleFeedback = '';
		result = null;

		try {
			const fd = new FormData();
			fd.append('website', selectedWebsite);
			fd.append('contentTypeUid', selectedContentTypeUid);
			fd.append('file', docxFile);
			if (coverImageFile) {
				fd.append('coverImage', coverImageFile);
			}
			if (selectedCoverField) {
				fd.append('coverImageField', selectedCoverField);
			}

			const res = await fetch('/api/smart-publishing/process', {
				method: 'POST',
				body: fd
			});
			const dataJson = await res.json();
			if (!res.ok) {
				processError = dataJson.error || `Processing failed (${res.status})`;
				return;
			}
			result = dataJson;
			syncEditableState(dataJson);
			activeTab = 'fields';
		} catch (err) {
			processError = err?.message || 'Unexpected error during document processing';
		} finally {
			isProcessing = false;
		}
	}

	function updateJsonField(fieldName, rawText) {
		jsonDrafts = { ...jsonDrafts, [fieldName]: rawText };
		try {
			const parsed = JSON.parse(rawText);
			editablePayload = { ...editablePayload, [fieldName]: parsed };
			const nextErr = { ...jsonErrors };
			delete nextErr[fieldName];
			jsonErrors = nextErr;
		} catch (err) {
			jsonErrors = { ...jsonErrors, [fieldName]: err?.message || 'Invalid JSON' };
		}
	}

	async function revalidateEdits() {
		if (!result || isRevalidating) return;
		if (Object.keys(jsonErrors).length > 0) {
			revalidateMessage = 'Fix JSON syntax errors before revalidating.';
			return;
		}
		isRevalidating = true;
		revalidateMessage = '';
		try {
			const res = await fetch('/api/smart-publishing/revalidate', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					website: result.website,
					contentTypeUid: result.contentTypeUid,
					payload: editablePayload,
					richModel: result.richModel,
					universalDoc: result.universalDoc,
					mappingResult: result.mappingResult,
					documentSha256: result.documentSha256
				})
			});
			const json = await res.json();
			if (!res.ok) {
				revalidateMessage = json.error || 'Revalidation failed';
				return;
			}
			result = {
				...result,
				mappingResult: json.mappingResult,
				universalDoc: json.universalDoc || result.universalDoc,
				validation: json.validation
			};
			revalidateMessage = json.validation?.payloadReadiness?.ready
				? 'Revalidated: payload is dry-run ready.'
				: 'Revalidated: review remaining validation items.';
		} catch (err) {
			revalidateMessage = err?.message || 'Network error during revalidation';
		} finally {
			isRevalidating = false;
		}
	}

	async function saveApprovedRule() {
		if (!result || isSavingRule) return;
		isSavingRule = true;
		ruleFeedback = '';

		const payload = {
			website: result.website,
			contentTypeUid: result.contentTypeUid,
			schemaVersion: result.schemaVersion,
			documentHash: result.documentSha256,
			documentTitle: result.universalDoc?.metadata?.title?.text || '',
			headingCorrections:
				ruleType === 'heading' && ruleHeadingText.trim()
					? [{ headingText: ruleHeadingText.trim(), semanticRole: ruleSemanticRole }]
					: [],
			fieldOverrides:
				ruleType === 'field' && ruleDestField.trim()
					? [{ destinationField: ruleDestField.trim(), sourceRole: ruleSourceRole }]
					: [],
			notes: ruleNotes.trim()
		};

		try {
			const res = await fetch('/api/smart-publishing/approve-example', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload)
			});
			const json = await res.json();
			if (!res.ok) {
				ruleFeedback = json.error || 'Failed to save rule';
				return;
			}
			ruleFeedback = `Saved approved rule (${json.example?.id?.slice(0, 8)}). Re-process to apply.`;
			ruleHeadingText = '';
			ruleNotes = '';
		} catch (err) {
			ruleFeedback = err?.message || 'Network error saving rule';
		} finally {
			isSavingRule = false;
		}
	}

	function getFieldMappingMeta(fieldName) {
		return result?.mappingResult?.fieldMappings?.find((m) => m.destinationPath === fieldName) || null;
	}

	function badgeClassForMethod(method) {
		switch (method) {
			case 'extracted':
			case 'component_assembled':
				return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
			case 'generated':
				return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30';
			case 'approved_override':
				return 'bg-violet-500/15 text-violet-300 border-violet-500/30';
			case 'manually_edited':
				return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
			case 'dry_run_media':
				return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';
			default:
				return 'bg-slate-500/15 text-slate-300 border-slate-500/30';
		}
	}
</script>

<svelte:head>
	<title>Smart Publishing — DocuFlow</title>
</svelte:head>

<div class="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
	<!-- Header -->
	<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
		<div>
			<div class="flex items-center gap-2.5">
				<h1 class="text-2xl font-bold tracking-tight text-white">Smart Publishing</h1>
				<span class="rounded-full border border-indigo-500/30 bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-300">
					Model-Free Universal Engine
				</span>
				<span class="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-medium text-cyan-300">
					Dry-Run Only (Phase 11)
				</span>
			</div>
			<p class="mt-1 text-sm text-slate-400">
				Upload unformatted Word documents and cover imagery to deterministically extract, classify, map, and validate CMS payloads.
			</p>
		</div>

		<button
			type="button"
			onclick={() => fetchSchemas(selectedWebsite, true)}
			disabled={loadingSchemas}
			class="inline-flex items-center gap-2 self-start rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-50"
		>
			<svg class="h-3.5 w-3.5 {loadingSchemas ? 'animate-spin' : ''}" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
			</svg>
			{loadingSchemas ? 'Refreshing Schemas...' : 'Refresh Schemas'}
		</button>
	</div>

	<!-- Schema Warning Banner -->
	{#if schemaData?.schemaWarning}
		<div class="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-start gap-3">
			<svg class="h-4 w-4 shrink-0 text-amber-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
				<path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
			</svg>
			<div>
				<span class="font-semibold text-amber-100">Schema Discovery Notice:</span>
				<span> {schemaData.schemaWarning}</span>
			</div>
		</div>
	{/if}

	{#if schemaError}
		<div class="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
			{schemaError}
		</div>
	{/if}

	<!-- Step 1 & 2: Website Switcher, Content Type & Upload -->
	<div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
		<!-- Left Config Column -->
		<div class="lg:col-span-5 space-y-5">
			<!-- Website Switcher -->
			<div class="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 space-y-4">
				<div class="flex items-center justify-between">
					<h2 class="text-sm font-semibold text-white">1. Destination Website</h2>
					<span class="text-[11px] text-slate-400">Role: {data?.session?.role || 'user'}</span>
				</div>
				<div class="grid grid-cols-2 gap-2.5">
					{#each WEBSITES as site}
						<button
							type="button"
							onclick={() => switchWebsite(site.id)}
							class="rounded-xl border p-3 text-left transition-all {selectedWebsite === site.id
								? 'border-indigo-500/50 bg-indigo-500/15 text-white shadow-sm'
								: 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'}"
						>
							<div class="text-xs font-semibold">{site.label}</div>
							<div class="mt-0.5 text-[11px] opacity-75">{site.subtitle}</div>
						</button>
					{/each}
				</div>

				<!-- Content Type Selector -->
				<div class="space-y-2 pt-1">
					<label for="ct-select" class="block text-sm font-semibold text-white">
						2. Authorized Content Type
					</label>
					<select
						id="ct-select"
						value={selectedContentTypeUid}
						onchange={(e) => handleContentTypeChange(e.currentTarget.value)}
						class="w-full rounded-xl border border-white/[0.1] bg-[#0b0b1a] px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
					>
						{#each schemaData?.contentTypes || [] as ct}
							<option value={ct.uid}>{ct.displayName} ({ct.uid})</option>
						{/each}
					</select>

					{#if selectedContentType}
						<div class="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
							<span class="rounded-md border px-2 py-0.5 {selectedContentType.isTestOnlySchema
								? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
								: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'}">
								{selectedContentType.schemaOrigin === 'live_strapi'
									? 'Live Strapi Schema'
									: selectedContentType.isTestOnlySchema
										? 'Test-Only Fixture Schema'
										: 'Verified Local CMS Schema'}
							</span>
							{#if selectedContentType.tocEnabled}
								<span class="rounded-md border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-indigo-300">TOC Supported</span>
							{/if}
							{#if selectedContentType.faqEnabled}
								<span class="rounded-md border border-violet-500/25 bg-violet-500/10 px-2 py-0.5 text-violet-300">FAQ Supported</span>
							{/if}
						</div>
					{/if}
				</div>
			</div>

			<!-- Upload Card -->
			<div class="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 space-y-4">
				<h2 class="text-sm font-semibold text-white">3. Document & Media Upload</h2>

				<!-- DOCX Dropzone -->
				<div
					role="region"
					aria-label="DOCX upload area"
					ondragover={(e) => {
						e.preventDefault();
						isDraggingDocx = true;
					}}
					ondragleave={() => (isDraggingDocx = false)}
					ondrop={(e) => {
						e.preventDefault();
						isDraggingDocx = false;
						const f = e.dataTransfer?.files?.[0];
						if (f) onDocxSelected(f);
					}}
					class="rounded-xl border-2 border-dashed p-5 text-center transition {isDraggingDocx
						? 'border-indigo-400 bg-indigo-500/10'
						: 'border-white/[0.12] bg-white/[0.02] hover:border-white/[0.2]'}"
				>
					<input
						id="docx-input"
						type="file"
						accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
						class="hidden"
						onchange={(e) => onDocxSelected(e.currentTarget.files?.[0])}
					/>
					{#if docxFile}
						<div class="flex items-center justify-between gap-3 text-left">
							<div class="min-w-0">
								<p class="truncate text-sm font-medium text-white">{docxFile.name}</p>
								<p class="text-xs text-slate-400">{(docxFile.size / 1024).toFixed(1)} KB</p>
							</div>
							<button
								type="button"
								onclick={() => (docxFile = null)}
								class="rounded-lg border border-white/[0.1] px-2.5 py-1 text-xs text-slate-300 hover:bg-white/[0.08]"
							>
								Clear
							</button>
						</div>
					{:else}
						<label for="docx-input" class="cursor-pointer block space-y-1.5">
							<div class="text-sm font-medium text-indigo-300">Choose .docx file or drag & drop</div>
							<div class="text-xs text-slate-400">Works with both unformatted and styled Word documents</div>
						</label>
					{/if}
				</div>

				<!-- Optional Cover Image -->
				<div class="space-y-2">
					<div class="flex items-center justify-between">
						<label for="cover-input" class="text-xs font-medium text-slate-300">
							Cover Image (Optional — Dry-Run Validated)
						</label>
						{#if coverImageFile}
							<button
								type="button"
								onclick={() => onCoverSelected(null)}
								class="text-[11px] text-slate-400 hover:text-white"
							>
								Remove image
							</button>
						{/if}
					</div>
					<input
						id="cover-input"
						type="file"
						accept="image/jpeg,image/png,image/webp,image/gif"
						onchange={(e) => onCoverSelected(e.currentTarget.files?.[0])}
						class="block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-white/[0.08] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-white/[0.14]"
					/>

					{#if coverImagePreviewUrl}
						<div class="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-2.5">
							<img
								src={coverImagePreviewUrl}
								alt="Cover preview"
								class="h-14 w-20 rounded-lg object-cover border border-white/[0.1]"
							/>
							<div class="min-w-0 flex-1 text-xs">
								<div class="truncate font-medium text-white">{coverImageFile?.name}</div>
								<div class="text-slate-400">{((coverImageFile?.size || 0) / 1024).toFixed(1)} KB</div>
							</div>
						</div>
					{/if}

					{#if mediaFields.length > 1}
						<div class="pt-1">
							<label for="cover-field-select" class="block text-[11px] text-slate-400 mb-1">
								Destination Media Field
							</label>
							<select
								id="cover-field-select"
								bind:value={selectedCoverField}
								class="w-full rounded-lg border border-white/[0.1] bg-[#0b0b1a] px-3 py-1.5 text-xs text-white"
							>
								<option value="">Auto-detect primary cover field</option>
								{#each mediaFields as mf}
									<option value={mf}>{mf}</option>
								{/each}
							</select>
						</div>
					{/if}
				</div>

				<!-- Process Button -->
				<button
					type="button"
					onclick={processDocument}
					disabled={isProcessing || !docxFile || !selectedContentTypeUid}
					class="w-full rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 transition hover:from-indigo-400 hover:to-violet-500 disabled:cursor-not-allowed disabled:opacity-45"
				>
					{isProcessing ? 'Processing & Mapping Content...' : 'Process & Map Content'}
				</button>

				{#if processError}
					<div class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
						{processError}
					</div>
				{/if}

				<!-- Real Processing Stages -->
				<div class="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5 space-y-2">
					<div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
						Pipeline Stages
					</div>
					{#each PIPELINE_STAGES as stage}
						{@const doneStep = result?.processingSteps?.find((s) => s.id === stage.id)}
						<div class="flex items-center justify-between text-xs">
							<span class="{doneStep ? 'text-emerald-300' : isProcessing ? 'text-indigo-300' : 'text-slate-400'}">
								{doneStep ? '✓' : isProcessing ? '•' : '○'} {stage.label}
							</span>
							{#if doneStep}
								<span class="text-[11px] text-slate-500">{doneStep.durationMs} ms</span>
							{/if}
						</div>
					{/each}
				</div>
			</div>

			<!-- Phase 12 Publishing Controls (Disabled in Phase 11) -->
			<div class="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-3">
				<div class="flex items-center justify-between">
					<h3 class="text-xs font-semibold uppercase tracking-wider text-slate-300">
						Publishing Mode
					</h3>
					<span class="rounded-full border border-slate-600/50 bg-slate-800/60 px-2 py-0.5 text-[10px] text-slate-300">
						Disabled in Phase 11
					</span>
				</div>
				<div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
					<button type="button" disabled class="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs text-slate-500 cursor-not-allowed">
						Automatically publish
					</button>
					<button type="button" disabled class="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs text-slate-500 cursor-not-allowed">
						Preview and publish
					</button>
					<button type="button" disabled class="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs text-slate-500 cursor-not-allowed">
						Save as draft
					</button>
				</div>
				<p class="text-[11px] text-slate-500">
					Live CMS writes and production media uploads are disabled until Phase 12.
				</p>
			</div>
		</div>

		<!-- Right Results Workspace -->
		<div class="lg:col-span-7 space-y-5">
			{#if !result}
				<div class="flex h-full min-h-[420px] flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.02] p-8 text-center">
					<div class="rounded-2xl border border-indigo-500/20 bg-indigo-500/10 p-4 text-indigo-300">
						<svg class="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
							<path stroke-linecap="round" stroke-linejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
						</svg>
					</div>
					<h3 class="mt-4 text-base font-semibold text-white">Ready to Process Document</h3>
					<p class="mt-1.5 max-w-md text-xs text-slate-400">
						Select your destination website and content type, upload a Word document (and optional cover image), then click <strong>Process & Map Content</strong>.
					</p>
				</div>
			{:else}
				<!-- Summary Status Strip -->
				<div class="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 flex flex-wrap items-center justify-between gap-3">
					<div class="flex flex-wrap items-center gap-2 text-xs">
						<span class="font-semibold text-white">{result.website} → {result.contentTypeDisplayName}</span>
						<span class="rounded-full border px-2.5 py-0.5 font-medium {result.validation?.payloadReadiness?.ready
							? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
							: 'border-rose-500/30 bg-rose-500/15 text-rose-300'}">
							{result.validation?.payloadReadiness?.ready ? 'Dry-Run Payload Ready' : 'Needs Review'}
						</span>
						<span class="rounded-full border px-2.5 py-0.5 {result.validation?.publicationEligibility?.dryRunEligible
							? 'border-cyan-500/30 bg-cyan-500/15 text-cyan-300'
							: 'border-amber-500/30 bg-amber-500/15 text-amber-300'}">
							{result.validation?.publicationEligibility?.dryRunEligible ? 'Dry-Run Eligible' : 'Review Required'}
						</span>
						{#if result.appliedExamplesCount > 0}
							<span class="rounded-full border border-violet-500/30 bg-violet-500/15 px-2.5 py-0.5 text-violet-300">
								{result.appliedExamplesCount} Approved Rule(s) Applied
							</span>
						{/if}
					</div>
					<div class="text-[11px] text-slate-400">
						SHA: <span class="font-mono">{result.documentSha256?.slice(0, 12)}</span>
					</div>
				</div>

				<!-- Tabs -->
				<div class="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-1">
					{#each [
						{ id: 'fields', label: 'Mapped Fields' },
						{ id: 'preview', label: 'Structured Preview' },
						{ id: 'source', label: `Source Blocks (${result.richModel?.blocks?.length || 0})` },
						{ id: 'validation', label: `Validation (${result.validation?.errors?.length || 0} errors)` }
					] as tab}
						<button
							type="button"
							onclick={() => (activeTab = tab.id)}
							class="rounded-lg px-3.5 py-2 text-xs font-medium transition {activeTab === tab.id
								? 'bg-indigo-500/20 text-white ring-1 ring-indigo-500/30'
								: 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'}"
						>
							{tab.label}
						</button>
					{/each}
				</div>

				<!-- Tab 1: Mapped Fields -->
				{#if activeTab === 'fields'}
					<div class="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 space-y-4">
						<div class="flex flex-wrap items-center justify-between gap-3">
							<div>
								<h3 class="text-sm font-semibold text-white">Destination Schema Fields</h3>
								<p class="text-xs text-slate-400">
									Click any field to inspect its source blocks or edit values and revalidate.
								</p>
							</div>
							<div class="flex items-center gap-2">
								<button
									type="button"
									onclick={() => (showRuleForm = !showRuleForm)}
									class="rounded-lg border border-violet-500/30 bg-violet-500/15 px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-500/25"
								>
									{showRuleForm ? 'Close Rule Form' : 'Approve Reusable Rule'}
								</button>
								<button
									type="button"
									onclick={revalidateEdits}
									disabled={isRevalidating}
									class="rounded-lg bg-indigo-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
								>
									{isRevalidating ? 'Revalidating...' : 'Revalidate Edits'}
								</button>
							</div>
						</div>

						{#if revalidateMessage}
							<div class="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2 text-xs text-indigo-200">
								{revalidateMessage}
							</div>
						{/if}

						{#if showRuleForm}
							<div class="rounded-xl border border-violet-500/30 bg-violet-500/10 p-4 space-y-3">
								<div class="text-xs font-semibold text-violet-100">
									Save Approved Mapping Rule ({result.website} / {result.contentTypeUid})
								</div>
								<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
									<div>
										<label for="rule-type" class="block text-[11px] text-slate-300 mb-1">Rule Type</label>
										<select id="rule-type" bind:value={ruleType} class="w-full rounded-lg border border-white/[0.1] bg-[#0b0b1a] px-3 py-1.5 text-xs text-white">
											<option value="heading">Heading Semantic Role</option>
											<option value="field">Field Mapping Override</option>
										</select>
									</div>
									{#if ruleType === 'heading'}
										<div>
											<label for="rule-role" class="block text-[11px] text-slate-300 mb-1">Semantic Role</label>
											<select id="rule-role" bind:value={ruleSemanticRole} class="w-full rounded-lg border border-white/[0.1] bg-[#0b0b1a] px-3 py-1.5 text-xs text-white">
												<option value="section_heading">section_heading</option>
												<option value="faq_heading">faq_heading</option>
												<option value="conclusion_heading">conclusion_heading</option>
												<option value="cta_heading">cta_heading</option>
											</select>
										</div>
										<div class="sm:col-span-2">
											<label for="rule-heading" class="block text-[11px] text-slate-300 mb-1">Heading Text</label>
											<input id="rule-heading" type="text" bind:value={ruleHeadingText} placeholder="e.g. Key Takeaways" class="w-full rounded-lg border border-white/[0.1] bg-[#0b0b1a] px-3 py-1.5 text-xs text-white" />
										</div>
									{:else}
										<div>
											<label for="rule-dest" class="block text-[11px] text-slate-300 mb-1">Destination Field</label>
											<input id="rule-dest" type="text" bind:value={ruleDestField} placeholder="e.g. summary" class="w-full rounded-lg border border-white/[0.1] bg-[#0b0b1a] px-3 py-1.5 text-xs text-white" />
										</div>
										<div class="sm:col-span-2">
											<label for="rule-source" class="block text-[11px] text-slate-300 mb-1">Source Role</label>
											<input id="rule-source" type="text" bind:value={ruleSourceRole} placeholder="e.g. description" class="w-full rounded-lg border border-white/[0.1] bg-[#0b0b1a] px-3 py-1.5 text-xs text-white" />
										</div>
									{/if}
									<div class="sm:col-span-2">
										<label for="rule-notes" class="block text-[11px] text-slate-300 mb-1">Notes</label>
										<input id="rule-notes" type="text" bind:value={ruleNotes} placeholder="Why this rule should be reused" class="w-full rounded-lg border border-white/[0.1] bg-[#0b0b1a] px-3 py-1.5 text-xs text-white" />
									</div>
								</div>
								<div class="flex items-center justify-between gap-3">
									<span class="text-xs text-violet-200">{ruleFeedback}</span>
									<button
										type="button"
										onclick={saveApprovedRule}
										disabled={isSavingRule}
										class="rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
									>
										{isSavingRule ? 'Saving...' : 'Save Approved Rule'}
									</button>
								</div>
							</div>
						{/if}

						<div class="space-y-3">
							{#each Object.entries(result.schema?.attributes || {}).filter(([, a]) => a && !a.manualOnly) as [fieldName, attr]}
								{@const meta = getFieldMappingMeta(fieldName)}
								{@const isUnresolved = (result.mappingResult?.unresolvedFields || []).some((u) => u.field === fieldName)}
								<div
									role="button"
									tabindex="0"
									onclick={() => (focusedField = fieldName)}
									onkeydown={(e) => e.key === 'Enter' && (focusedField = fieldName)}
									class="rounded-xl border p-3.5 transition {focusedField === fieldName
										? 'border-indigo-500/50 bg-indigo-500/[0.06]'
										: 'border-white/[0.07] bg-white/[0.02] hover:border-white/[0.14]'}"
								>
									<div class="flex flex-wrap items-center justify-between gap-2 mb-2">
										<div class="flex items-center gap-2">
											<span class="text-xs font-semibold text-white">{fieldName}</span>
											<span class="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
												{attr.type}
											</span>
											{#if attr.required}
												<span class="text-[10px] font-semibold text-rose-400">required</span>
											{/if}
										</div>
										<div class="flex items-center gap-1.5">
											{#if meta?.sourceBlockIds?.length}
												<span class="text-[10px] text-slate-400">
													Blocks: {meta.sourceBlockIds.slice(0, 4).join(', ')}{meta.sourceBlockIds.length > 4 ? '…' : ''}
												</span>
											{/if}
											<span class="rounded-full border px-2 py-0.5 text-[10px] font-medium {isUnresolved
												? 'border-rose-500/30 bg-rose-500/15 text-rose-300'
												: badgeClassForMethod(meta?.mappingMethod)}">
												{isUnresolved ? 'unresolved' : meta?.mappingMethod || 'mapped'}
											</span>
										</div>
									</div>

									{#if attr.type === 'media'}
										<div class="rounded-lg border border-white/[0.06] bg-[#0b0b1a] px-3 py-2 text-xs text-slate-300">
											{#if meta?.value?.dryRunPlan}
												{@const plan = meta.value.dryRunPlan}
												<div class="flex flex-wrap items-center gap-3">
													<span class="font-medium text-cyan-300">Dry-Run Plan: {plan.filename}</span>
													<span>{plan.format?.toUpperCase()} {plan.width}×{plan.height}</span>
													<span>{plan.valid ? 'Valid' : 'Invalid'}</span>
												</div>
											{:else}
												<span class="text-slate-400">No media assigned (dry-run null)</span>
											{/if}
										</div>
									{:else if attr.type === 'enumeration' && Array.isArray(attr.enum)}
										<select
											aria-label={fieldName}
											value={editablePayload[fieldName] ?? ''}
											onchange={(e) => (editablePayload = { ...editablePayload, [fieldName]: e.currentTarget.value || null })}
											class="w-full rounded-lg border border-white/[0.1] bg-[#0b0b1a] px-3 py-1.5 text-xs text-white"
										>
											<option value="">(unset)</option>
											{#each attr.enum as opt}
												<option value={opt}>{opt}</option>
											{/each}
										</select>
									{:else if attr.type === 'boolean'}
										<label class="inline-flex items-center gap-2 text-xs text-slate-200">
											<input
												type="checkbox"
												checked={Boolean(editablePayload[fieldName])}
												onchange={(e) => (editablePayload = { ...editablePayload, [fieldName]: e.currentTarget.checked })}
												class="rounded border-white/20 bg-[#0b0b1a]"
											/>
											<span>{editablePayload[fieldName] ? 'true' : 'false'}</span>
										</label>
									{:else if ['integer', 'biginteger', 'float', 'decimal'].includes(attr.type)}
										<input
											aria-label={fieldName}
											type="number"
											value={editablePayload[fieldName] ?? ''}
											oninput={(e) => {
												const v = e.currentTarget.value;
												editablePayload = { ...editablePayload, [fieldName]: v === '' ? null : Number(v) };
											}}
											class="w-full rounded-lg border border-white/[0.1] bg-[#0b0b1a] px-3 py-1.5 text-xs text-white"
										/>
									{:else if ['blocks', 'component', 'dynamiczone', 'json'].includes(attr.type)}
										<textarea
											aria-label={fieldName}
											rows="4"
											value={jsonDrafts[fieldName] ?? JSON.stringify(editablePayload[fieldName] ?? null, null, 2)}
											oninput={(e) => updateJsonField(fieldName, e.currentTarget.value)}
											class="w-full rounded-lg border border-white/[0.1] bg-[#0b0b1a] px-3 py-2 font-mono text-[11px] text-slate-200"
										></textarea>
										{#if jsonErrors[fieldName]}
											<p class="mt-1 text-[11px] text-rose-400">JSON Error: {jsonErrors[fieldName]}</p>
										{/if}
									{:else if attr.type === 'richtext' || attr.type === 'text'}
										<textarea
											aria-label={fieldName}
											rows="3"
											value={editablePayload[fieldName] ?? ''}
											oninput={(e) => (editablePayload = { ...editablePayload, [fieldName]: e.currentTarget.value })}
											class="w-full rounded-lg border border-white/[0.1] bg-[#0b0b1a] px-3 py-2 text-xs text-white"
										></textarea>
									{:else}
										<input
											aria-label={fieldName}
											type="text"
											value={editablePayload[fieldName] ?? ''}
											oninput={(e) => (editablePayload = { ...editablePayload, [fieldName]: e.currentTarget.value })}
											class="w-full rounded-lg border border-white/[0.1] bg-[#0b0b1a] px-3 py-1.5 text-xs text-white"
										/>
									{/if}
								</div>
							{/each}
						</div>
					</div>
				{/if}

				<!-- Tab 2: Structured Preview -->
				{#if activeTab === 'preview'}
					{@const udoc = result.universalDoc}
					<div class="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 space-y-5">
						<div>
							<h2 class="text-lg font-bold text-white">{udoc?.metadata?.title?.text || 'Untitled Document'}</h2>
							{#if udoc?.metadata?.subtitle?.text}
								<p class="mt-1 text-sm text-indigo-300">{udoc.metadata.subtitle.text}</p>
							{/if}
							{#if udoc?.metadata?.description?.text}
								<p class="mt-2 text-xs text-slate-300">{udoc.metadata.description.text}</p>
							{/if}
						</div>

						{#if udoc?.toc?.items?.length}
							<div class="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
								<h3 class="text-xs font-semibold uppercase tracking-wider text-indigo-300 mb-2">
									Table of Contents ({udoc.toc.items.length})
								</h3>
								<ul class="space-y-1 text-xs text-slate-300">
									{#each udoc.toc.items as item, idx}
										<li>{idx + 1}. {item.text}</li>
									{/each}
								</ul>
							</div>
						{/if}

						{#if udoc?.sections?.length}
							<div class="space-y-3">
								<h3 class="text-xs font-semibold uppercase tracking-wider text-slate-400">
									Sections ({udoc.sections.length})
								</h3>
								{#each udoc.sections as sec}
									<div class="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
										<div class="text-sm font-semibold text-white">{sec.headingText}</div>
										<div class="mt-1 text-xs text-slate-300 line-clamp-3">
											{sec.contentBlocks?.map((b) => b.text).join(' ')}
										</div>
									</div>
								{/each}
							</div>
						{/if}

						{#if udoc?.faqs?.length}
							<div class="space-y-2">
								<h3 class="text-xs font-semibold uppercase tracking-wider text-violet-300">
									FAQs ({udoc.faqs.length})
								</h3>
								{#each udoc.faqs as faq}
									<div class="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
										<div class="text-xs font-semibold text-white">{faq.question}</div>
										<div class="mt-1 text-xs text-slate-300">{faq.answerText}</div>
									</div>
								{/each}
							</div>
						{/if}

						{#if udoc?.cta}
							<div class="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-4">
								<div class="text-xs font-semibold text-indigo-200">{udoc.cta.headingText}</div>
								<div class="mt-1 text-xs text-slate-300">{udoc.cta.descriptionText}</div>
							</div>
						{/if}
					</div>
				{/if}

				<!-- Tab 3: Source Blocks -->
				{#if activeTab === 'source'}
					<div class="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 space-y-3">
						<div class="flex items-center justify-between">
							<h3 class="text-sm font-semibold text-white">Extracted Source Blocks</h3>
							{#if focusedField}
								<span class="text-xs text-indigo-300">Highlighting blocks for: {focusedField}</span>
							{/if}
						</div>
						<div class="max-h-[580px] overflow-y-auto space-y-2 pr-1">
							{#each result.richModel?.blocks || [] as blk}
								<div class="rounded-xl border p-3 text-xs transition {highlightedBlockIds.has(blk.id)
									? 'border-indigo-400 bg-indigo-500/15 text-white'
									: 'border-white/[0.06] bg-white/[0.02] text-slate-300'}">
									<div class="flex items-center justify-between text-[10px] text-slate-400 mb-1">
										<span class="font-mono">{blk.id} · {blk.type}{blk.level ? ` (h${blk.level})` : ''}</span>
										{#if blk.parentId}
											<span>split from {blk.parentId}</span>
										{/if}
									</div>
									<div>{blk.text}</div>
								</div>
							{/each}
						</div>
					</div>
				{/if}

				<!-- Tab 4: Validation & Readiness -->
				{#if activeTab === 'validation'}
					{@const val = result.validation}
					<div class="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 space-y-4">
						<h3 class="text-sm font-semibold text-white">Phase 10 Validation Report</h3>

						<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
							{#each [
								['Extraction', val?.processingStatus?.ok],
								['Recognition', val?.recognitionStatus?.ok],
								['Schema', val?.schemaValidationStatus?.ok],
								['Coverage', val?.contentCoverageStatus?.ok],
								['TOC & Sections', val?.tocAndSectionStatus?.ok],
								['FAQ & CTA', val?.faqAndCtaStatus?.ok],
								['Media Dry-Run', val?.mediaValidationStatus?.ok],
								['Duplicates', val?.duplicateDetectionStatus?.ok],
								['Security', val?.securityValidationStatus?.ok]
							] as [label, ok]}
								<div class="rounded-xl border px-3 py-2 text-xs flex items-center justify-between {ok
									? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'
									: 'border-rose-500/25 bg-rose-500/10 text-rose-200'}">
									<span>{label}</span>
									<span class="font-semibold">{ok ? 'PASS' : 'FAIL'}</span>
								</div>
							{/each}
						</div>

						{#if val?.errors?.length}
							<div class="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 space-y-1">
								<div class="text-xs font-semibold text-rose-200">Blocking Errors</div>
								{#each val.errors as err}
									<div class="text-xs text-rose-300">• {err}</div>
								{/each}
							</div>
						{/if}

						{#if val?.warnings?.length}
							<div class="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-1">
								<div class="text-xs font-semibold text-amber-200">Warnings</div>
								{#each val.warnings as w}
									<div class="text-xs text-amber-300">• {w}</div>
								{/each}
							</div>
						{/if}

						{#if val?.requiredUserActions?.length}
							<div class="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3.5 space-y-1">
								<div class="text-xs font-semibold text-indigo-200">Required User Actions</div>
								{#each val.requiredUserActions as act}
									<div class="text-xs text-indigo-200">• {act}</div>
								{/each}
							</div>
						{/if}
					</div>
				{/if}
			{/if}
		</div>
	</div>
</div>
