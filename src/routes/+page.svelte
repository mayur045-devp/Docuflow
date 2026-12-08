<script>
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import Stepper from '$lib/components/Stepper.svelte';

	let file = $state(null);
	let isDragging = $state(false);
	let contentTypes = $state([]);
	let selectedContentTypeUid = $state('');
	let loadingSchemas = $state(true);
	let refreshingSchemas = $state(false);
	let testingConnection = $state(false);
	let connectionStatus = $state(null);

	let strapiUrl = $state('');
	let strapiVersion = $state('5');
	let componentsCount = $state(0);

	let uploading = $state(false);
	let extracting = $state(false);
	let extractStage = $state('');
	let errorMessage = $state('');

	let uploadedJob = $state(null);

	let selectedContentType = $derived(
		contentTypes.find((ct) => ct.uid === selectedContentTypeUid) || null
	);

	let collectionTypes = $derived(
		contentTypes.filter((ct) => (ct.kind || 'collectionType') === 'collectionType')
	);
	let singleTypes = $derived(contentTypes.filter((ct) => ct.kind === 'singleType'));

	async function onSelectCollection(uid) {
		selectedContentTypeUid = uid;
		try {
			const res = await fetch(`/api/schema?uid=${encodeURIComponent(uid)}&refresh=true`);
			if (res.ok) {
				const json = await res.json();
				if (json.selectedSchema) {
					const idx = contentTypes.findIndex((ct) => ct.uid === uid);
					if (idx !== -1) {
						contentTypes[idx] = json.selectedSchema;
					}
				}
			}
		} catch {
			// ignore
		}
	}

	async function testConnection() {
		testingConnection = true;
		errorMessage = '';
		try {
			const res = await fetch('/api/strapi/test', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: '{}'
			});
			const json = await res.json();
			connectionStatus = json;
			if (json.success) {
				strapiUrl = json.normalizedUrl || json.baseUrl;
				strapiVersion = json.version || '5';
				componentsCount = json.componentsCount || componentsCount;
			} else {
				errorMessage = json.message || 'Strapi connection test failed.';
			}
		} catch (err) {
			errorMessage = err instanceof Error ? err.message : 'Strapi connection test failed.';
			connectionStatus = { success: false, message: errorMessage };
		} finally {
			testingConnection = false;
		}
	}

	async function loadSchemas(forceRefresh = false) {
		if (forceRefresh) {
			refreshingSchemas = true;
		} else {
			loadingSchemas = true;
		}
		errorMessage = '';

		try {
			const res = await fetch(`/api/schema${forceRefresh ? '?refresh=true' : ''}`);
			if (res.ok) {
				const json = await res.json();
				contentTypes = Object.values(json.contentTypes || {});
				strapiUrl = json.strapiUrl || strapiUrl;
				strapiVersion = json.strapiVersion || strapiVersion;
				componentsCount = json.componentsCount || componentsCount;

				connectionStatus = {
					success: true,
					normalizedUrl: strapiUrl,
					version: strapiVersion,
					contentTypesCount: contentTypes.length,
					componentsCount,
					message: 'Strapi connection successful'
				};

				if (!contentTypes.some((ct) => ct.uid === selectedContentTypeUid)) {
					selectedContentTypeUid = contentTypes[0]?.uid || '';
				}
			} else {
				const errJson = await res.json();
				strapiUrl = errJson.error?.strapiUrl || strapiUrl;
				throw new Error(errJson.error?.message || 'Failed to retrieve Strapi schemas');
			}
		} catch (err) {
			errorMessage = err instanceof Error ? err.message : 'Could not load Strapi schema.';
			connectionStatus = {
				success: false,
				normalizedUrl: strapiUrl,
				message: errorMessage
			};
		} finally {
			loadingSchemas = false;
			refreshingSchemas = false;
		}
	}

	onMount(async () => {
		await loadSchemas();
	});

	function handleDrop(e) {
		e.preventDefault();
		isDragging = false;
		const dropped = e.dataTransfer?.files?.[0];
		if (dropped) {
			if (!dropped.name.toLowerCase().endsWith('.docx')) {
				errorMessage = 'Only .docx Word documents are supported.';
				return;
			}
			file = dropped;
			errorMessage = '';
		}
	}

	function handleFileSelect(e) {
		const selected = e.currentTarget.files?.[0];
		if (selected) {
			if (!selected.name.toLowerCase().endsWith('.docx')) {
				errorMessage = 'Only .docx Word documents are supported.';
				return;
			}
			file = selected;
			errorMessage = '';
		}
	}

	async function uploadAndParse() {
		if (!file || !selectedContentTypeUid) return;
		uploading = true;
		errorMessage = '';

		const formData = new FormData();
		formData.append('file', file);
		formData.append('contentType', selectedContentTypeUid);

		try {
			const res = await fetch('/api/jobs', {
				method: 'POST',
				body: formData
			});

			const json = await res.json();
			if (!res.ok) {
				throw new Error(json.error?.message || 'Upload failed');
			}

			uploadedJob = json;
		} catch (err) {
			errorMessage = err instanceof Error ? err.message : String(err);
		} finally {
			uploading = false;
		}
	}

	async function startExtraction() {
		if (!uploadedJob?.jobId) return;
		extracting = true;
		errorMessage = '';

		const stages = [
			'Reading document structure & block markers...',
			'Understanding semantics & table hierarchies...',
			`Mapping content onto live Strapi schema "${selectedContentType?.displayName || ''}"...`,
			'Validating field constraints and confidence scores...'
		];

		let stageIndex = 0;
		extractStage = stages[0];
		const interval = setInterval(() => {
			stageIndex = (stageIndex + 1) % stages.length;
			extractStage = stages[stageIndex];
		}, 1200);

		try {
			const res = await fetch(`/api/jobs/${uploadedJob.jobId}/extract`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ contentType: selectedContentTypeUid })
			});

			clearInterval(interval);
			const json = await res.json();

			if (!res.ok) {
				throw new Error(json.error?.message || 'Extraction failed');
			}

			// Transition straight to review page
			goto(`/jobs/${uploadedJob.jobId}`);
		} catch (err) {
			clearInterval(interval);
			errorMessage = err instanceof Error ? err.message : String(err);
			extracting = false;
		}
	}
</script>

<!--
	Fonts (Outfit + Inter) are loaded in +layout.svelte.
	Background glow / starfield also come from the layout, so this page stays transparent.
-->
<div class="flex w-full flex-1 text-slate-900">
	<div
		class="mx-auto flex w-full max-w-6xl flex-col justify-center gap-8 px-4 pt-6 pb-12 sm:gap-10 sm:px-8 sm:pt-10 sm:pb-16"
	>
		<!-- Stepper -->
		<div class="mx-auto w-full max-w-2xl">
			<Stepper currentStep={uploadedJob ? 1 : 0} />
		</div>

		<!-- Error Alert -->
		{#if errorMessage}
			<div
				role="alert"
				class="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
			>
				<svg
					class="mt-0.5 h-4 w-4 shrink-0 text-rose-500"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					stroke-width="2"
				>
					<path
						stroke-linecap="round"
						stroke-linejoin="round"
						d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
					/>
				</svg>
				<div class="min-w-0 flex-1 leading-relaxed">{errorMessage}</div>
			</div>
		{/if}

		{#if !uploadedJob}
			<!-- Step 1: Left Hero Content + Right Upload Card -->
			<div class="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
				<!-- Left Section: Headline & Value Prop -->
				<header class="flex flex-col items-start gap-5 text-left lg:col-span-6">
					<div
						class="inline-flex items-center gap-2 rounded-full border border-blue-200/80 bg-white/80 px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs"
					>
						<span class="h-1.5 w-1.5 rounded-full bg-blue-600"></span>
						AI-assisted Word to CMS import
					</div>

					<h1
						class="font-['Outfit','Inter',sans-serif] text-[clamp(2.25rem,4.5vw,3.5rem)] leading-[1.08] tracking-tight text-balance"
					>
						<span class="block font-bold text-slate-900">DOCX &rarr; Strapi</span>
						<span class="block font-normal text-blue-600">CMS Automation</span>
					</h1>

					<p class="max-w-lg text-sm leading-relaxed text-slate-600 sm:text-base">
						Extract Word documents, dynamically map content to live Strapi schemas, review
						field-by-field, and publish directly.
					</p>

					<div class="flex flex-wrap items-center gap-2.5 pt-1 text-xs font-medium text-slate-600">
						<span class="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1.5 ring-1 ring-slate-200/80">
							<span class="h-1.5 w-1.5 rounded-full bg-blue-600"></span>
							Auto Schema Mapping
						</span>
						<span class="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1.5 ring-1 ring-slate-200/80">
							<span class="h-1.5 w-1.5 rounded-full bg-blue-600"></span>
							Field-by-Field Review
						</span>
						<span class="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1.5 ring-1 ring-slate-200/80">
							<span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
							Direct Strapi Publish
						</span>
					</div>
				</header>

				<!-- Right Section: Upload Document Card -->
				<div class="lg:col-span-6">
					<div
						class="rounded-[1.75rem] border border-white bg-white p-5 shadow-[0_24px_60px_-20px_rgba(37,99,235,0.18)] sm:p-7"
					>
						<div class="space-y-5">
							<div class="space-y-1">
								<label
									for="dropzone-input"
									class="block font-['Outfit','Inter',sans-serif] text-lg font-semibold text-slate-900"
								>
									Upload Word Document (.docx)
								</label>
								<p class="text-xs text-slate-500">
									Upload your document first; you can choose or switch the target Strapi content type in the next step.
								</p>
							</div>

							<label
								for="dropzone-input"
								class="group flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-10 text-center transition focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue-600 sm:px-6 sm:py-12
									{isDragging
									? 'border-blue-500 bg-blue-50'
									: file
										? 'border-blue-400 bg-blue-50/60'
										: 'border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/40'}"
								ondragover={(e) => {
									e.preventDefault();
									isDragging = true;
								}}
								ondragleave={() => (isDragging = false)}
								ondrop={handleDrop}
							>
								<div
									class="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-200/80 transition duration-200 group-hover:scale-105 group-hover:bg-blue-100"
								>
									{#if file}
										<svg
											class="h-6 w-6"
											fill="none"
											viewBox="0 0 24 24"
											stroke="currentColor"
											stroke-width="1.75"
										>
											<path
												stroke-linecap="round"
												stroke-linejoin="round"
												d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
											/>
										</svg>
									{:else}
										<svg
											class="h-6 w-6"
											fill="none"
											viewBox="0 0 24 24"
											stroke="currentColor"
											stroke-width="1.75"
										>
											<path
												stroke-linecap="round"
												stroke-linejoin="round"
												d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
											/>
										</svg>
									{/if}
								</div>

								{#if file}
									<div class="max-w-full font-semibold break-all text-blue-700">{file.name}</div>
									<div class="mt-1 font-mono text-xs text-slate-500 tabular-nums">
										{(file.size / 1024).toFixed(1)} KB
									</div>
									<span class="mt-2 text-xs text-slate-500"
										>Click or drop another file to replace</span
									>
								{:else}
									<div class="max-w-xs text-sm leading-relaxed font-medium text-slate-700">
										Drag and drop your Word document here, or
										<span class="font-semibold text-blue-600 underline underline-offset-4">
											browse
										</span>
									</div>
									<p class="mt-1.5 text-xs text-slate-500">Standard .docx documents up to 100 MB</p>
								{/if}

								<input
									id="dropzone-input"
									type="file"
									accept=".docx"
									class="sr-only"
									onchange={handleFileSelect}
								/>
							</label>

							<!-- Submit Button -->
							<button
								type="button"
								disabled={!file ||
									!selectedContentType ||
									uploading ||
									loadingSchemas ||
									refreshingSchemas}
								class="df-btn-primary min-h-12 w-full px-6 text-sm"
								onclick={uploadAndParse}
							>
								{#if uploading}
									<svg class="h-4 w-4 animate-spin text-white" fill="none" viewBox="0 0 24 24">
										<circle
											class="opacity-25"
											cx="12"
											cy="12"
											r="10"
											stroke="currentColor"
											stroke-width="4"
										></circle>
										<path
											class="opacity-75"
											fill="currentColor"
											d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
										></path>
									</svg>
									<span>Parsing Document Structure...</span>
								{:else}
									<span>Upload &amp; Parse Document</span>
								{/if}
							</button>
						</div>
					</div>
				</div>
			</div>
		{:else}
			<!-- Step 2: Document Parsed Summary & Content Type Selection -->
			<div
				class="mx-auto w-full max-w-3xl rounded-[1.75rem] border border-white bg-white p-5 shadow-[0_24px_60px_-20px_rgba(37,99,235,0.18)] sm:p-7"
			>
				<div class="space-y-5">
						<div
							class="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-start sm:justify-between"
						>
							<div class="min-w-0 space-y-2">
								<h2
									class="font-['Outfit','Inter',sans-serif] text-xl font-semibold break-words text-slate-900 sm:text-2xl"
								>
									{uploadedJob.fileInfo?.name}
								</h2>
								<div class="flex flex-wrap items-center gap-2 text-xs text-slate-500">
									<span>
										Target:
										<span class="font-semibold text-blue-600">
											{selectedContentType?.displayName || uploadedJob.contentType?.displayName}
										</span>
									</span>
									<span
										class="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold {selectedContentType?.kind ===
										'singleType'
											? 'border-emerald-200 bg-emerald-50 text-emerald-700'
											: 'border-blue-200 bg-blue-50 text-blue-700'}"
									>
										{selectedContentType?.kind === 'singleType' ? 'Single Type' : 'Collection Type'}
									</span>
									<span class="font-mono">
										SHA-256: {uploadedJob.fileInfo?.sha256?.substring(0, 12)}...
									</span>
								</div>
							</div>

							<button
								type="button"
								class="df-btn-secondary min-h-11 shrink-0 px-5 text-xs"
								onclick={() => {
									uploadedJob = null;
									file = null;
								}}
							>
								Choose another file
							</button>
						</div>

						<!-- Target Content Type Selector (Switchable before extraction) -->
						<div class="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<label
									for="pre-extract-collection"
									class="block text-sm font-semibold text-slate-800"
								>
									Target Strapi Content Type (Change before extraction if needed)
								</label>
								{#if selectedContentType?.draftAndPublish}
									<span
										class="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700"
									>
										Draft Mode Active
									</span>
								{/if}
							</div>

							<div class="relative">
								<select
									id="pre-extract-collection"
									bind:value={selectedContentTypeUid}
									onchange={(e) => onSelectCollection(e.currentTarget.value)}
									class="df-input min-h-12 cursor-pointer appearance-none py-3 pr-11 pl-4 text-sm font-medium"
								>
									{#if collectionTypes.length > 0}
										<optgroup label="Collection Types">
											{#each collectionTypes as ct}
												<option value={ct.uid}>
													{ct.displayName || ct.singularName} &bull; /api/{ct.pluralName ||
														ct.singularName}
												</option>
											{/each}
										</optgroup>
									{/if}
									{#if singleTypes.length > 0}
										<optgroup label="Single Types">
											{#each singleTypes as st}
												<option value={st.uid}>
													{st.displayName || st.singularName} &bull; /api/{st.singularName}
												</option>
											{/each}
										</optgroup>
									{/if}
								</select>
								<svg
									class="pointer-events-none absolute top-1/2 right-4 h-4 w-4 -translate-y-1/2 text-slate-400"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
									stroke-width="2"
								>
									<path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
								</svg>
							</div>
						</div>

						{#if uploadedJob.warnings && uploadedJob.warnings.length > 0}
							<div
								class="space-y-1.5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
							>
								<div class="font-semibold text-amber-900">Parser Warnings:</div>
								{#each uploadedJob.warnings as w}
									<div>&bull; {w}</div>
								{/each}
							</div>
						{/if}

						{#if extracting}
							<div
								class="space-y-3 rounded-3xl border border-blue-200 bg-blue-50/70 p-6 text-center"
								aria-live="polite"
							>
								<div
									class="mx-auto h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-blue-100"
									aria-hidden="true"
								>
									<span
										class="sweep block h-full w-2/5 rounded-full bg-[image:linear-gradient(90deg,#2563eb,#60a5fa)]"
									></span>
								</div>
								<div class="font-['Outfit','Inter',sans-serif] text-base font-semibold text-slate-900">
									{extractStage}
								</div>
								<p class="text-xs text-slate-600">
									Applying live Strapi schema constraints and extracting field data
								</p>
							</div>
						{:else}
							<button
								type="button"
								class="df-btn-primary group min-h-13 w-full px-6 text-sm"
								onclick={startExtraction}
							>
								<span>Run AI Extraction</span>
								<svg
									class="h-4 w-4 transition group-hover:translate-x-0.5"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
									stroke-width="2"
								>
									<path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14m-6-6l6 6-6 6" />
								</svg>
							</button>
						{/if}
					</div>
				</div>
		{/if}
	</div>
</div>

<style>
	/* Tailwind has no built-in indeterminate progress animation */
	.sweep {
		animation: sweep 1.4s ease-in-out infinite;
	}
	@keyframes sweep {
		from {
			transform: translateX(-100%);
		}
		to {
			transform: translateX(250%);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.sweep {
			animation: none;
			width: 100%;
		}
	}
</style>
