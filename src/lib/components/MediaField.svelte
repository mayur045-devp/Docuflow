<script>
	/**
	 * @type {{
	 *   jobId?: string,
	 *   value?: any,
	 *   images?: { id: string, alt?: string }[],
	 *   multiple?: boolean,
	 *   allowCmsLibrary?: boolean,
	 *   onchange?: (val: any) => void
	 * }}
	 */
	let {
		jobId = '',
		value = $bindable(null),
		images = [],
		multiple = false,
		allowCmsLibrary = false,
		onchange
	} = $props();

	let useCmsMode = $derived(allowCmsLibrary || !jobId);

	// DOCX mode state
	let selectedImageId = $derived.by(() => {
		const selected = Array.isArray(value) ? value[0] : value;
		if (typeof selected === 'object' && selected?.$docImage) return selected.$docImage;
		if (typeof selected === 'string' && (selected.startsWith('img-') || selected === 'static-author-image')) {
			return selected;
		}
		return selected ? String(selected) : '';
	});
	let availableImages = $derived(
		selectedImageId === 'static-author-image'
			? [...images, { id: 'static-author-image', alt: 'Neerav Singh', staticAsset: true }]
			: images
	);

	function selectImage(imgId) {
		value = imgId ? imgId : null;
		if (onchange) onchange(value);
	}

	// CMS Media Library & Upload state
	let showLibrary = $state(false);
	let librarySearch = $state('');
	let libraryLoading = $state(false);
	let libraryFiles = $state([]);
	let libraryError = $state('');
	let uploading = $state(false);
	let uploadError = $state('');
	let fileInputEl = $state(null);

	let selectedMediaItems = $derived.by(() => {
		if (!value) return [];
		if (Array.isArray(value)) {
			return value.filter(Boolean).map((item) =>
				item === 'static-author-image'
					? { id: item, name: 'AuthorImage.png', url: '/AuthorImage.png', mime: 'image/png', $docImage: item }
					: item
			);
		}
		if (typeof value === 'object') return [value];
		if (typeof value === 'string' && value === 'static-author-image') {
			return [{ id: value, name: 'AuthorImage.png', url: '/AuthorImage.png', mime: 'image/png', $docImage: value }];
		}
		if (typeof value === 'number' || (typeof value === 'string' && !value.startsWith('img-'))) {
			return [{ id: value, name: `Media #${value}`, url: '' }];
		}
		return [];
	});

	function isSelectedInCms(file) {
		return selectedMediaItems.some((item) => String(item.id) === String(file.id));
	}

	function selectCmsFile(file) {
		const normalized = {
			id: file.id,
			documentId: file.documentId || null,
			name: file.name || `Media #${file.id}`,
			url: file.url || '',
			mime: file.mime || ''
		};

		if (multiple) {
			const exists = isSelectedInCms(file);
			const next = exists
				? selectedMediaItems.filter((item) => String(item.id) !== String(file.id))
				: [...selectedMediaItems, normalized];
			value = next;
		} else {
			value = normalized;
			showLibrary = false;
		}
		if (onchange) onchange(value);
	}

	function removeCmsFile(idToRemove) {
		if (multiple) {
			value = selectedMediaItems.filter((item) => String(item.id) !== String(idToRemove));
		} else {
			value = null;
		}
		if (onchange) onchange(value);
	}

	async function loadLibrary(query = librarySearch) {
		libraryLoading = true;
		libraryError = '';
		try {
			const res = await fetch(
				`/api/content-manager/media?page=1&pageSize=24&q=${encodeURIComponent(query || '')}`
			);
			const json = await res.json();
			if (!res.ok) throw new Error(json.error?.message || 'Failed to load media library.');
			libraryFiles = json.files || [];
		} catch (err) {
			libraryError = err instanceof Error ? err.message : String(err);
		} finally {
			libraryLoading = false;
		}
	}

	function openLibrary() {
		showLibrary = !showLibrary;
		if (showLibrary && libraryFiles.length === 0) {
			loadLibrary();
		}
	}

	async function handleFileUpload(e) {
		const file = e.currentTarget.files?.[0];
		if (!file) return;
		uploading = true;
		uploadError = '';
		try {
			const fd = new FormData();
			fd.append('file', file);
			fd.append('altText', file.name);
			const res = await fetch('/api/content-manager/media', { method: 'POST', body: fd });
			const json = await res.json();
			if (!res.ok) throw new Error(json.error?.message || 'Upload failed.');
			if (json.file) {
				selectCmsFile(json.file);
				if (showLibrary) {
					await loadLibrary();
				}
			}
		} catch (err) {
			uploadError = err instanceof Error ? err.message : String(err);
		} finally {
			uploading = false;
			if (fileInputEl) fileInputEl.value = '';
		}
	}

	function mediaSrc(url) {
		if (!url) return '';
		return `/api/content-manager/media/proxy?path=${encodeURIComponent(url)}`;
	}
</script>

{#if !useCmsMode}
	<div class="space-y-3">
		<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
			<!-- Option: None -->
			<button
				type="button"
				class="flex h-24 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-2 text-xs transition
					{!selectedImageId
					? 'border-indigo-400 bg-indigo-500/12 text-indigo-200 ring-2 ring-indigo-500/20'
					: 'border-slate-700/80 bg-[#0b0e14] text-slate-500 hover:border-slate-600 hover:text-slate-300'}"
				onclick={() => selectImage(null)}
			>
				<svg
					class="mb-1 h-5 w-5"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					stroke-width="2"
				>
					<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
				</svg>
				<span>No image</span>
			</button>

			<!-- Images from document -->
			{#each availableImages as img}
				<button
					type="button"
					class="group relative flex h-24 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border p-1.5 transition
						{selectedImageId === img.id
						? 'border-indigo-400 bg-indigo-500/12 ring-2 ring-indigo-500/20'
						: 'border-slate-800 bg-[#0b0e14] hover:border-slate-600'}"
					onclick={() => selectImage(img.id)}
				>
					<img
						src={img.staticAsset ? '/AuthorImage.png' : `/api/jobs/${jobId}/images/${img.id}`}
						alt={img.alt || img.id}
						class="h-14 w-full rounded object-contain"
						loading="lazy"
					/>
					<span class="mt-1 w-full truncate text-center font-mono text-[10px] text-slate-400">
						{img.id}
					</span>

					{#if selectedImageId === img.id}
						<div
							class="absolute top-1.5 right-1.5 rounded-full bg-indigo-600 p-0.5 text-white shadow"
						>
							<svg
								class="h-3 w-3"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								stroke-width="3"
							>
								<path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
							</svg>
						</div>
					{/if}
				</button>
			{/each}
		</div>

		{#if images.length === 0}
			<p class="text-xs text-slate-500 italic">
				No embedded images were found in the uploaded Word document.
			</p>
		{/if}
	</div>
{:else}
	<div class="space-y-3">
		<!-- Selected CMS Media Items -->
		{#if selectedMediaItems.length > 0}
			<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
				{#each selectedMediaItems as item}
					<div
						class="group relative flex flex-col overflow-hidden rounded-xl border border-indigo-500/35 bg-[#0f131a] p-2"
					>
						{#if item.url && (!item.mime || item.mime.startsWith('image/'))}
							<img
								src={item.$docImage === 'static-author-image' ? item.url : mediaSrc(item.url)}
								alt={item.alternativeText || item.name}
								class="h-20 w-full rounded-lg bg-[#090b10] object-contain"
								loading="lazy"
							/>
						{:else}
							<div
								class="flex h-20 w-full items-center justify-center rounded-lg bg-[#090b10] font-mono text-[11px] text-slate-400"
							>
								ID: {item.id}
							</div>
						{/if}
						<div class="mt-1.5 flex items-center justify-between gap-1.5">
							<span class="truncate text-[11px] text-slate-300" title={item.name}>
								{item.name}
							</span>
							<button
								type="button"
								class="shrink-0 cursor-pointer rounded px-1.5 py-0.5 text-[11px] text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
								onclick={() => removeCmsFile(item.id)}
								title="Remove media"
							>
								&times;
							</button>
						</div>
					</div>
				{/each}
			</div>
		{:else}
			<p class="text-xs text-slate-500 italic">No media selected.</p>
		{/if}

		<!-- Action Buttons: Choose from Library / Upload -->
		<div class="flex flex-wrap items-center gap-2">
			<button
				type="button"
				class="df-btn-secondary px-3 py-1.5 text-xs"
				onclick={openLibrary}
			>
				{showLibrary ? 'Hide Media Library' : 'Select from Strapi Media Library'}
			</button>

			<label class="df-btn-secondary cursor-pointer px-3 py-1.5 text-xs">
				<span>{uploading ? 'Uploading...' : 'Upload New File'}</span>
				<input
					bind:this={fileInputEl}
					type="file"
					accept="image/*,application/pdf,video/mp4,video/webm"
					class="sr-only"
					disabled={uploading}
					onchange={handleFileUpload}
				/>
			</label>
		</div>

		{#if uploadError}
			<p class="text-xs text-rose-300">{uploadError}</p>
		{/if}

		<!-- Strapi Media Library Picker -->
		{#if showLibrary}
			<div class="space-y-3 rounded-xl border border-slate-700/80 bg-[#0b0e14] p-3">
				<div class="flex items-center gap-2">
					<input
						type="text"
						bind:value={librarySearch}
						placeholder="Search Strapi media by filename..."
						class="df-input flex-1 px-3 py-1.5 text-xs"
						onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), loadLibrary())}
					/>
					<button
						type="button"
						class="df-btn-primary px-3 py-1.5 text-xs"
						onclick={() => loadLibrary()}
					>
						Search
					</button>
				</div>

				{#if libraryLoading}
					<p class="py-4 text-center text-xs text-slate-400">Loading Strapi media assets...</p>
				{:else if libraryError}
					<p class="text-xs text-rose-300">{libraryError}</p>
				{:else if libraryFiles.length === 0}
					<p class="py-4 text-center text-xs text-slate-500">No media files found.</p>
				{:else}
					<div class="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
						{#each libraryFiles as file}
							<button
								type="button"
								onclick={() => selectCmsFile(file)}
								class="flex cursor-pointer flex-col overflow-hidden rounded-lg border p-1.5 text-left transition
									{isSelectedInCms(file)
									? 'border-indigo-400 bg-indigo-500/15 ring-1 ring-indigo-400/50'
									: 'border-slate-800 bg-[#0f131a] hover:border-slate-600'}"
							>
								{#if file.url && (!file.mime || file.mime.startsWith('image/'))}
									<img
										src={mediaSrc(file.url)}
										alt={file.name}
										class="h-14 w-full rounded object-contain"
										loading="lazy"
									/>
								{:else}
									<div
										class="flex h-14 w-full items-center justify-center rounded bg-[#090b10] font-mono text-[10px] text-slate-400"
									>
										{file.mime || 'FILE'}
									</div>
								{/if}
								<span class="mt-1 w-full truncate text-[10px] text-slate-300">{file.name}</span>
							</button>
						{/each}
					</div>
				{/if}
			</div>
		{/if}
	</div>
{/if}
