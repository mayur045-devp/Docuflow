<script>
	import { onMount, untrack } from 'svelte';

	/**
	 * Website Preview Panel for Content Manager.
	 * Automatically maps the active Strapi host to its corresponding website
	 * and notifies the parent whenever the user navigates to a new route.
	 *
	 * @type {{
	 *   uid?: string,
	 *   entryId?: string | number | null,
	 *   status?: 'draft' | 'published',
	 *   data?: Record<string, any>,
	 *   displayTitle?: string,
	 *   initialPath?: string,
	 *   pageOptions?: { label: string, path: string, group?: string, uid?: string }[],
	 *   onnavigate?: (path: string) => void,
	 *   onselectelement?: (selection: any) => void
	 * }}
	 */
	let {
		uid = '',
		entryId = null,
		status = 'draft',
		data = {},
		displayTitle = '',
		initialPath = '/',
		pageOptions = [],
		onnavigate,
		onselectelement
	} = $props();

	let loading = $state(false);
	let errorMsg = $state('');
	let previewState = $state(null);
	let customPath = $state(initialPath || '/');
	let viewport = $state('desktop'); // 'desktop' | 'tablet' | 'mobile'
	let previewTab = $state('website'); // 'website' | 'payload'
	let selectMode = $state(false);
	let pagePickerOpen = $state(false);
	let pageSearch = $state('');
	let hoverLockMode = $state('live'); // 'live' | 'before' | 'freeze'
	let iframeRef = $state(null);
	let previewStageRef = $state(null);
	let stageWidth = $state(0);
	let stageHeight = $state(0);
	let desktopScale = $derived(stageWidth > 24 ? Math.min(1, (stageWidth - 20) / 1440) : 1);
	let desktopScaledHeight = $derived(
		stageHeight > 24 ? Math.max(540, Math.round((stageHeight - 20) / desktopScale)) : 680
	);
	let refreshCounter = $state(0);
	let historyStack = $state([]);
	let historyIndex = $state(-1);
	let canGoBack = $derived(historyIndex > 0);
	let canGoForward = $derived(historyIndex >= 0 && historyIndex < historyStack.length - 1);
	let groupedPageOptions = $derived.by(() => {
		const groups = new Map();
		const query = pageSearch.trim().toLowerCase();
		const filteredOptions = (pageOptions || []).filter((opt) =>
			!query || `${opt.label} ${opt.path} ${opt.group || ''}`.toLowerCase().includes(query)
		);
		for (const opt of filteredOptions) {
			const g = opt.group || 'Pages';
			if (!groups.has(g)) groups.set(g, []);
			groups.get(g).push(opt);
		}
		return Array.from(groups.entries());
	});

	function syncSelectModeToIframe(enabled = selectMode, lockMode = hoverLockMode) {
		try {
			iframeRef?.contentWindow?.postMessage(
				{
					type: 'docuflow-set-select-mode',
					enabled: Boolean(enabled),
					hoverLockMode: lockMode
				},
				window.location.origin
			);
		} catch {
			// ignore cross-origin postMessage errors
		}
	}

	function setHoverLockMode(mode) {
		const next = mode === 'before' || mode === 'freeze' ? mode : 'live';
		hoverLockMode = next;
		try {
			iframeRef?.contentWindow?.postMessage(
				{ type: 'docuflow-set-hover-lock', mode: next },
				window.location.origin
			);
		} catch {
			// ignore cross-origin postMessage errors
		}
	}

	function toggleSelectMode() {
		selectMode = !selectMode;
		if (!selectMode) {
			hoverLockMode = 'live';
		}
		syncSelectModeToIframe(selectMode, hoverLockMode);
	}

	function recordHistory(path) {
		const normalized = path || '/';
		if (historyIndex >= 0 && historyStack[historyIndex] === normalized) return;
		historyStack = [...historyStack.slice(0, historyIndex + 1), normalized];
		historyIndex = historyStack.length - 1;
	}

	async function goBack() {
		if (!canGoBack || loading) return;
		historyIndex -= 1;
		const targetPath = historyStack[historyIndex] || '/';
		customPath = targetPath;
		await refreshPreview(targetPath, true, { skipHistory: true });
	}

	async function goForward() {
		if (!canGoForward || loading) return;
		historyIndex += 1;
		const targetPath = historyStack[historyIndex] || '/';
		customPath = targetPath;
		await refreshPreview(targetPath, true, { skipHistory: true });
	}

	export async function refreshPreview(
		overridePath = customPath,
		notifyParent = false,
		{ skipHistory = false } = {}
	) {
		loading = true;
		errorMsg = '';
		try {
			const res = await fetch('/api/content-manager/preview', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					uid: uid || '',
					id: entryId,
					slug: data?.slug || '',
					status,
					data,
					customPath: overridePath || ''
				})
			});
			const json = await res.json();
			if (!res.ok) {
				throw new Error(json.error?.message || 'Failed to generate preview.');
			}
			previewState = json;
			if (json.resolvedPath) {
				customPath = json.resolvedPath;
				if (!skipHistory) {
					recordHistory(json.resolvedPath);
				}
			}
			refreshCounter += 1;
			if (notifyParent && onnavigate && json.resolvedPath) {
				onnavigate(json.resolvedPath);
			}
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : String(err);
		} finally {
			loading = false;
		}
	}

	/**
	 * Navigates the preview to the page corresponding to a newly opened entry.
	 */
	export async function loadForEntry() {
		await refreshPreview('', false);
	}

	onMount(() => {
		refreshPreview(initialPath || '/', false);
	});

	$effect(() => {
		if (!previewStageRef || typeof ResizeObserver === 'undefined') return;
		let rafId = 0;
		const updateSize = () => {
			if (!previewStageRef) return;
			const nextW = previewStageRef.clientWidth;
			const nextH = previewStageRef.clientHeight;
			untrack(() => {
				if (Math.abs(nextW - stageWidth) >= 6) {
					stageWidth = nextW;
				}
				if (Math.abs(nextH - stageHeight) >= 6) {
					stageHeight = nextH;
				}
			});
		};
		updateSize();
		const ro = new ResizeObserver(() => {
			if (rafId) cancelAnimationFrame(rafId);
			rafId = requestAnimationFrame(updateSize);
		});
		ro.observe(previewStageRef);
		return () => {
			if (rafId) cancelAnimationFrame(rafId);
			ro.disconnect();
		};
	});

	$effect(() => {
		function handleMessage(event) {
			if (event.origin !== window.location.origin) return;
			if (event.data?.type === 'docuflow-preview-navigate' && typeof event.data.path === 'string') {
				const nextPath = event.data.path;
				customPath = nextPath;
				recordHistory(nextPath);
				if (previewState?.previewBaseUrl) {
					previewState = {
						...previewState,
						resolvedPath: nextPath,
						directUrl: `${previewState.previewBaseUrl.replace(/\/+$/, '')}${nextPath}`
					};
				}
				if (onnavigate) {
					onnavigate(nextPath);
				}
			} else if (event.data?.type === 'docuflow-select-element') {
				if (onselectelement) {
					onselectelement(event.data);
				}
			} else if (event.data?.type === 'docuflow-hover-lock-changed') {
				const next = event.data.mode;
				if (next === 'live' || next === 'before' || next === 'freeze') {
					hoverLockMode = next;
				}
			}
		}
		function handleKeydown(event) {
			if (!selectMode) return;
			const tag = event.target?.tagName?.toLowerCase() || '';
			if (tag === 'input' || tag === 'textarea' || event.target?.isContentEditable) return;
			if (event.key === 'f' || event.key === 'F') {
				event.preventDefault();
				setHoverLockMode(hoverLockMode === 'freeze' ? 'live' : 'freeze');
			}
		}
		window.addEventListener('message', handleMessage);
		window.addEventListener('keydown', handleKeydown);
		return () => {
			window.removeEventListener('message', handleMessage);
			window.removeEventListener('keydown', handleKeydown);
		};
	});
</script>

<div
	class="df-preview-shell flex h-full flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0b0e14]"
>
	<!-- Preview Toolbar -->
	<div class="df-preview-toolbar space-y-2 border-b border-slate-800 bg-[#0f131a] px-3.5 py-2.5">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex items-center gap-2">
				<span
					class="h-2 w-2 rounded-full {previewState?.previewUrlConfigured
						? 'bg-emerald-400'
						: 'bg-amber-400'}"
				></span>
				<span class="text-xs font-semibold text-white">Live Preview</span>
				{#if previewTab === 'website' && viewport === 'desktop'}
					<span
						class="hidden rounded bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 sm:inline"
					>
						1440px{desktopScale < 1 ? ` (${Math.round(desktopScale * 100)}%)` : ''}
					</span>
				{/if}
			</div>

			<div class="flex flex-wrap items-center gap-1.5">
				{#if previewState?.previewUrlConfigured}
					{#if previewTab === 'website'}
						{#if pageOptions.length > 0}
							<div class="relative">
								<button type="button" aria-label="Select website page" aria-expanded={pagePickerOpen}
									onclick={() => { pagePickerOpen = !pagePickerOpen; pageSearch = ''; }} disabled={loading}
									class="max-w-[190px] cursor-pointer truncate rounded-lg border border-slate-700/80 bg-[#090b10] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-indigo-500/60 disabled:opacity-50">
									{pageOptions.find((opt) => opt.path === customPath)?.label || customPath || 'Select page'}
								</button>
								{#if pagePickerOpen}
									<div class="absolute right-0 top-full z-50 mt-1 w-80 rounded-xl border border-slate-700 bg-[#0b0e14] p-2 shadow-2xl">
										<input type="search" bind:value={pageSearch} placeholder="Search pages..." aria-label="Search website pages"
											class="mb-2 w-full rounded-lg border border-slate-700 bg-[#090b10] px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-500" />
										<div class="max-h-72 overflow-y-auto">
											{#if groupedPageOptions.length === 0}
												<div class="px-2 py-3 text-xs text-slate-400">No pages found</div>
											{/if}
											{#each groupedPageOptions as [groupName, opts]}
												<div class="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">{groupName}</div>
												{#each opts as opt}
													<button type="button" onclick={() => { customPath = opt.path; pagePickerOpen = false; pageSearch = ''; refreshPreview(opt.path, true); }}
														class="block w-full rounded-md px-2 py-1.5 text-left text-xs text-slate-200 hover:bg-indigo-600/25 hover:text-white">
														<span class="block truncate">{opt.label}</span><span class="block truncate font-mono text-[10px] text-slate-500">{opt.path}</span>
													</button>
												{/each}
											{/each}
										</div>
									</div>
								{/if}
							</div>
						{/if}

						<button
							type="button"
							onclick={toggleSelectMode}
							title="Click any text, button, or image on the preview to edit it at the top on the left"
							class="cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition {selectMode
								? 'border-indigo-400 bg-indigo-600 text-white shadow-sm'
								: 'border-slate-700/80 bg-[#090b10] text-slate-300 hover:border-indigo-500/60 hover:text-white'}"
						>
							{selectMode ? 'Click to Edit: ON' : 'Click to Edit'}
						</button>

						<div
							class="hidden items-center rounded-lg border border-slate-800 bg-[#090b10] p-0.5 text-[11px] sm:flex"
						>
							<button
								type="button"
								onclick={() => (viewport = 'desktop')}
								class="cursor-pointer rounded px-2 py-0.5 {viewport === 'desktop'
									? 'bg-indigo-600 text-white'
									: 'text-slate-400 hover:text-white'}"
							>
								Laptop
							</button>
							<button
								type="button"
								onclick={() => (viewport = 'tablet')}
								class="cursor-pointer rounded px-2 py-0.5 {viewport === 'tablet'
									? 'bg-indigo-600 text-white'
									: 'text-slate-400 hover:text-white'}"
							>
								Tablet
							</button>
							<button
								type="button"
								onclick={() => (viewport = 'mobile')}
								class="cursor-pointer rounded px-2 py-0.5 {viewport === 'mobile'
									? 'bg-indigo-600 text-white'
									: 'text-slate-400 hover:text-white'}"
							>
								Mobile
							</button>
						</div>
					{/if}
				{/if}

				<button
					type="button"
					onclick={() => refreshPreview(customPath, false)}
					disabled={loading}
					class="df-btn-secondary px-2.5 py-1 text-[11px]"
				>
					{loading ? 'Loading...' : 'Refresh'}
				</button>

				{#if previewState?.directUrl || previewState?.iframeUrl}
					<a
						href={previewState.directUrl || previewState.iframeUrl}
						target="_blank"
						rel="noreferrer"
						class="df-btn-secondary px-2.5 py-1 text-[11px]"
					>
						Open &nearr;
					</a>
				{/if}
			</div>
		</div>

		<!-- Editable Website URL / Path Bar -->
		{#if previewState?.previewUrlConfigured && previewState?.previewBaseUrl}
			<form
				class="flex items-center gap-1.5"
				onsubmit={(e) => {
					e.preventDefault();
					refreshPreview(customPath, true);
				}}
			>
				<div class="flex shrink-0 items-center gap-1">
					<button
						type="button"
						onclick={goBack}
						disabled={!canGoBack || loading}
						title="Back to previous route"
						aria-label="Back to previous route"
						class="df-btn-secondary flex h-7 w-7 items-center justify-center p-0 text-xs font-semibold {!canGoBack ||
						loading
							? 'cursor-not-allowed opacity-40'
							: ''}"
					>
						&lt;
					</button>
					<button
						type="button"
						onclick={goForward}
						disabled={!canGoForward || loading}
						title="Forward to next route"
						aria-label="Forward to next route"
						class="df-btn-secondary flex h-7 w-7 items-center justify-center p-0 text-xs font-semibold {!canGoForward ||
						loading
							? 'cursor-not-allowed opacity-40'
							: ''}"
					>
						&gt;
					</button>
				</div>
				<div
					class="df-preview-urlbar flex min-w-0 flex-1 items-center overflow-hidden rounded-lg border border-slate-800 bg-[#090b10] text-xs"
				>
					<span
						class="shrink-0 border-r border-slate-800 bg-slate-900/70 px-2.5 py-1.5 font-mono text-[11px] text-emerald-300"
					>
						{previewState.previewBaseUrl}
					</span>
					<input
						type="text"
						bind:value={customPath}
						placeholder="/post/my-slug"
						aria-label="Website preview path"
						class="min-w-0 flex-1 bg-transparent px-2.5 py-1.5 font-mono text-[11px] text-slate-200 focus:outline-none"
					/>
				</div>
				<button type="submit" class="df-btn-primary shrink-0 px-3 py-1.5 text-[11px]"> Go </button>
			</form>
		{/if}
	</div>

	<!-- Preview Body -->
	<div class="flex min-h-0 flex-1 flex-col overflow-auto p-3">
		{#if errorMsg}
			<div class="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
				{errorMsg}
			</div>
		{:else if previewState?.mode === 'external_website' && previewState?.iframeUrl && previewTab === 'website'}
			<div class="flex min-h-0 flex-1 flex-col gap-2">
				{#if selectMode}
					<div
						class="df-preview-hint flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-500/35 bg-indigo-500/10 px-3 py-1.5 text-[11px] text-indigo-200"
					>
						<span>
							{#if hoverLockMode === 'before'}
								Front locked: hover flips are paused so you can click front-face content.
							{:else if hoverLockMode === 'freeze'}
								Frame frozen: hovered/flipped cards stay locked in place (press <kbd
									class="rounded border border-indigo-400/40 bg-indigo-950/70 px-1 font-mono text-[10px]"
									>F</kbd
								> to unfreeze).
							{:else}
								Click any element to edit it. Hover a flip card and press <kbd
									class="rounded border border-indigo-400/40 bg-indigo-950/70 px-1 font-mono text-[10px]"
									>F</kbd
								> to freeze it, or lock front below.
							{/if}
						</span>
						<div class="flex items-center gap-2">
							<div
								class="flex items-center rounded-md border border-indigo-400/30 bg-[#090b10]/80 p-0.5 text-[10px]"
							>
								<button
									type="button"
									onclick={() => setHoverLockMode('live')}
									title="Normal hover and animations"
									class="cursor-pointer rounded px-2 py-0.5 font-medium transition {hoverLockMode ===
									'live'
										? 'bg-indigo-600 text-white'
										: 'text-slate-300 hover:text-white'}"
								>
									Live
								</button>
								<button
									type="button"
									onclick={() => setHoverLockMode('before')}
									title="Pause hover flips so front-face content stays clickable"
									class="cursor-pointer rounded px-2 py-0.5 font-medium transition {hoverLockMode ===
									'before'
										? 'bg-amber-500 text-slate-950'
										: 'text-slate-300 hover:text-white'}"
								>
									Lock Front
								</button>
								<button
									type="button"
									onclick={() => setHoverLockMode(hoverLockMode === 'freeze' ? 'live' : 'freeze')}
									title="Freeze current hovered/flipped state (Shortcut: F)"
									class="cursor-pointer rounded px-2 py-0.5 font-medium transition {hoverLockMode ===
									'freeze'
										? 'bg-emerald-500 text-slate-950'
										: 'text-slate-300 hover:text-white'}"
								>
									{hoverLockMode === 'freeze' ? 'Frozen (F)' : 'Freeze (F)'}
								</button>
							</div>
							<button
								type="button"
								onclick={toggleSelectMode}
								class="cursor-pointer font-semibold text-indigo-300 hover:underline"
							>
								Done
							</button>
						</div>
					</div>
				{/if}

				<div
					bind:this={previewStageRef}
					class="flex min-h-[500px] flex-1 items-start justify-center rounded-xl bg-[#07090e] p-2 {viewport === 'desktop'
						? 'overflow-hidden'
						: 'overflow-auto'}"
				>
					{#key refreshCounter}
						{#if viewport === 'desktop'}
							<div
								class="relative box-border shrink-0 overflow-hidden rounded-lg border border-slate-800 bg-white shadow-lg"
								style:width={`${Math.max(320, Math.floor(1440 * desktopScale))}px`}
								style:height={`${stageHeight > 24 ? Math.max(480, stageHeight - 20) : 640}px`}
							>
								<iframe
									bind:this={iframeRef}
									onload={() => syncSelectModeToIframe(selectMode)}
									title="Live Website Preview"
									src={previewState.iframeUrl}
									class="border-0 bg-white"
									style:width="1440px"
									style:height={`${desktopScaledHeight}px`}
									style:transform={`scale(${desktopScale})`}
									style:transform-origin="top left"
								></iframe>
							</div>
						{:else}
							<iframe
								bind:this={iframeRef}
								onload={() => syncSelectModeToIframe(selectMode)}
								title="Live Website Preview"
								src={previewState.iframeUrl}
								class="shrink-0 border border-slate-800 bg-white {viewport === 'mobile'
									? 'rounded-[24px] border-4 border-slate-700 shadow-2xl'
									: 'rounded-2xl border-2 border-slate-700 shadow-xl'}"
								style:width={viewport === 'mobile' ? '390px' : '768px'}
								style:height={viewport === 'mobile' ? '640px' : '640px'}
							></iframe>
						{/if}
					{/key}
				</div>
			</div>
		{:else}
			<div class="space-y-4">
				{#if !previewState?.previewUrlConfigured}
					<div
						class="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-100"
					>
						<div class="font-semibold text-amber-300">
							Website Frontend Preview URL Not Configured
						</div>
						<p class="mt-1 leading-relaxed text-amber-100/85">
							Configure <code class="rounded bg-black/30 px-1 py-0.5 font-mono"
								>WEBSITE_PREVIEW_URL</code
							>
							or
							<code class="rounded bg-black/30 px-1 py-0.5 font-mono">WEBSITE_PREVIEW_MAP</code> in
							<code class="rounded bg-black/30 px-1 py-0.5 font-mono">.env</code>.
						</p>
					</div>
				{/if}

				<!-- Draft Snapshot of Current Edited Values -->
				<div class="rounded-xl border border-slate-800 bg-[#0f131a]/60 p-4">
					<div class="mb-2 flex items-center justify-between border-b border-slate-800 pb-2">
						<span class="text-xs font-semibold text-slate-200">
							Current Edited Content ({displayTitle || uid || 'Draft'})
						</span>
						<span class="font-mono text-[10px] text-slate-500">Sanitized</span>
					</div>
					<pre
						class="max-h-96 overflow-auto font-mono text-[11px] leading-relaxed text-slate-300">{JSON.stringify(
							previewState?.sanitizedData || data,
							null,
							2
						)}</pre>
				</div>
			</div>
		{/if}
	</div>
</div>
