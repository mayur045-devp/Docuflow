<script>
	import { onMount } from 'svelte';
	import SchemaForm from '$lib/components/SchemaForm.svelte';
	import ContentDetailsView from '$lib/components/ContentDetailsView.svelte';
	import WebsitePreviewPanel from '$lib/components/WebsitePreviewPanel.svelte';
	import { findMatchingFields, resolvePinnedEditorTarget } from '$lib/shared/field-matcher.js';

	let { data } = $props();

	let collectionTypes = $state(data.collectionTypes || []);
	let singleTypes = $state(data.singleTypes || []);
	let schemaError = $state(data.schemaError || '');

	// Theme state ('light' | 'dark') persisted in localStorage
	let theme = $state('light');
	// Workspace mode: 'visual' (browse website + auto-edit) | 'browser' (All Entries / Drafts)
	let workspaceMode = $state('visual');

	// Visual route resolution state
	let currentPreviewPath = $state('/');
	let resolvingRoute = $state(false);
	let routeMatchState = $state('idle'); // 'idle' | 'entry' | 'collection' | 'none'

	// Sidebar filter & refresh (used in All Entries / Drafts mode)
	let typeFilter = $state('');
	let refreshingSchema = $state(false);

	let filteredCollections = $derived(
		collectionTypes.filter((ct) =>
			`${ct.displayName} ${ct.uid}`.toLowerCase().includes(typeFilter.trim().toLowerCase())
		)
	);
	let filteredSingles = $derived(
		singleTypes.filter((ct) =>
			`${ct.displayName} ${ct.uid}`.toLowerCase().includes(typeFilter.trim().toLowerCase())
		)
	);

	// Selected content type & entries explorer state
	let selectedType = $state(null);
	let selectedSchema = $state(null);
	let entries = $state([]);
	let pagination = $state({ page: 1, pageSize: 15, pageCount: 1, total: 0 });
	let loadingEntries = $state(false);
	let entriesError = $state('');

	let searchQuery = $state('');
	let statusFilter = $state('all');
	let sortOrder = $state('updatedAt:desc');
	let searchDebounce = null;

	// Selected entry workspace state
	let activeEntry = $state(null);
	let isCreatingSingle = $state(false);
	let formData = $state({});
	let loadingEntry = $state(false);
	let entryError = $state('');
	let editorTab = $state('edit'); // 'edit' | 'details'

	// Save / Publish / Conflict state
	let saving = $state(false);
	let publishing = $state(false);
	let saveStatus = $state('');
	let saveError = $state('');
	let validationIssues = $state([]);
	let confirmPublishOpen = $state(false);
	let conflictPrompt = $state(null);
	let previewPanelRef = $state(null);
	let isDirty = $state(false);
	let moreMenuOpen = $state(false);

	// Resizable split-pane state (left editor % vs right preview)
	let splitContainerRef = $state(null);
	let leftWidthPct = $state(34);
	let isResizingSplit = $state(false);

	function startSplitResize(e) {
		if (!splitContainerRef) return;
		e.preventDefault();
		isResizingSplit = true;

		const onMove = (moveEvt) => {
			if (!splitContainerRef) return;
			const rect = splitContainerRef.getBoundingClientRect();
			if (rect.width <= 0) return;
			const rawPct = ((moveEvt.clientX - rect.left) / rect.width) * 100;
			leftWidthPct = Math.round(Math.min(62, Math.max(18, rawPct)) * 10) / 10;
		};

		const onUp = () => {
			isResizingSplit = false;
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
			try {
				localStorage.setItem('docuflow_cm_split_pct', String(leftWidthPct));
			} catch {
				// ignore storage errors
			}
		};

		window.addEventListener('pointermove', onMove);
		window.addEventListener('pointerup', onUp);
	}

	// Click-to-Edit selection state (pins matched field to top of left editor)
	let selectedFieldMatches = $state([]);
	let selectedMatchIndex = $state(0);
	let selectionNotice = $state('');
	let editorScrollRef = $state(null);

	let activePinnedMatch = $derived(
		selectedFieldMatches.length > 0
			? selectedFieldMatches[selectedMatchIndex] || selectedFieldMatches[0]
			: null
	);
	let pinnedTarget = $derived(
		activePinnedMatch
			? resolvePinnedEditorTarget(formData, selectedSchema, activePinnedMatch)
			: null
	);
	let isTopLevelPinned = $derived(Boolean(pinnedTarget && pinnedTarget.targetData === formData));
	let remainingSchemaSlice = $derived(
		isTopLevelPinned && activePinnedMatch && selectedSchema?.attributes
			? {
					...selectedSchema,
					attributes: Object.fromEntries(
						Object.entries(selectedSchema.attributes).filter(
							([k]) => k !== activePinnedMatch.topKey
						)
					)
				}
			: selectedSchema
	);

	onMount(() => {
		try {
			const savedTheme = localStorage.getItem('docuflow_cm_theme');
			if (savedTheme === 'light' || savedTheme === 'dark') {
				theme = savedTheme;
			}
			const savedSplit = Number(localStorage.getItem('docuflow_cm_split_pct'));
			if (Number.isFinite(savedSplit) && savedSplit >= 18 && savedSplit <= 62) {
				leftWidthPct = savedSplit;
			}
		} catch {
			// ignore storage errors
		}
		resolvePreviewRoute('/');
	});

	function toggleTheme() {
		theme = theme === 'dark' ? 'light' : 'dark';
		try {
			localStorage.setItem('docuflow_cm_theme', theme);
		} catch {
			// ignore
		}
	}

	function cleanDisplayTitle(rawTitle, schema) {
		if (rawTitle && !/^Entry\s+[a-z0-9#_-]+$/i.test(String(rawTitle).trim())) {
			return rawTitle;
		}
		return schema?.displayName || 'Page Content';
	}

	function formatDate(iso) {
		if (!iso) return '—';
		try {
			return new Date(iso).toLocaleString(undefined, {
				year: 'numeric',
				month: 'short',
				day: 'numeric',
				hour: '2-digit',
				minute: '2-digit'
			});
		} catch {
			return String(iso);
		}
	}

	async function resolvePreviewRoute(path) {
		currentPreviewPath = path || '/';
		resolvingRoute = true;
		entryError = '';
		saveStatus = '';
		saveError = '';
		validationIssues = [];
		conflictPrompt = null;
		isCreatingSingle = false;
		selectedFieldMatches = [];
		selectedMatchIndex = 0;
		selectionNotice = '';
		isDirty = false;
		moreMenuOpen = false;

		try {
			const res = await fetch(
				`/api/content-manager/resolve-route?path=${encodeURIComponent(currentPreviewPath)}`
			);
			const json = await res.json();
			if (!res.ok) throw new Error(json.error?.message || 'Unable to load page content.');

			routeMatchState = json.matchType || 'none';
			if (json.schema) {
				selectedType = json.schema;
				selectedSchema = json.schema;
			}

			if (json.matchType === 'entry' && json.entry) {
				if (json.entry.status !== 'published') {
					routeMatchState = 'draft_only';
					activeEntry = null;
					formData = {};
				} else {
					activeEntry = json.entry;
					formData = json.entry?.formData ? structuredClone(json.entry.formData) : {};
					editorTab = 'edit';
				}
			} else if (json.matchType === 'collection') {
				activeEntry = null;
				const allItems = json.entries || [];
				const publishedItems = allItems.filter((item) => item.status === 'published');
				if (allItems.length > 0 && publishedItems.length === 0) {
					routeMatchState = 'draft_only';
					entries = [];
				} else {
					entries = publishedItems;
					pagination = json.pagination || {
						page: 1,
						pageSize: 15,
						pageCount: 1,
						total: publishedItems.length
					};
				}
			} else {
				activeEntry = null;
			}
		} catch (err) {
			entryError = err instanceof Error ? err.message : String(err);
			routeMatchState = 'none';
		} finally {
			resolvingRoute = false;
		}
	}

	function handlePreviewNavigate(nextPath) {
		if (isDirty && typeof window !== 'undefined') {
			const ok = window.confirm('You have unsaved changes. Switch page without saving?');
			if (!ok) return;
		}
		resolvePreviewRoute(nextPath);
	}

	function handleSelectElement(selection) {
		if (!selectedSchema || !activeEntry) {
			selectionNotice = 'Open an editable page first to select a field.';
			return;
		}
		const matches = findMatchingFields(formData, selectedSchema, selection);
		selectedFieldMatches = matches;
		selectedMatchIndex = 0;
		editorTab = 'edit';
		if (matches.length === 0) {
			selectionNotice =
				'This element was not found in this page’s Strapi fields (it may come from global navigation/footer or static code).';
		} else {
			selectionNotice = '';
		}
		requestAnimationFrame(() => {
			if (editorScrollRef) {
				editorScrollRef.scrollTop = 0;
			}
		});
	}

	function clearPinnedSelection() {
		selectedFieldMatches = [];
		selectedMatchIndex = 0;
		selectionNotice = '';
		isDirty = false;
		moreMenuOpen = false;
	}

	async function refreshAllSchemas() {
		refreshingSchema = true;
		schemaError = '';
		try {
			const res = await fetch('/api/schema?refresh=true');
			const json = await res.json();
			if (!res.ok) throw new Error(json.error?.message || 'Failed to refresh content structure.');

			const all = Object.values(json.contentTypes || {});
			collectionTypes = all
				.filter((ct) => ct.kind !== 'singleType')
				.sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
			singleTypes = all
				.filter((ct) => ct.kind === 'singleType')
				.sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));

			if (selectedType) {
				const updated = all.find((ct) => ct.uid === selectedType.uid);
				if (updated) {
					selectedType = updated;
					selectedSchema = updated;
				}
			}
			if (workspaceMode === 'browser' && selectedType) {
				await loadEntries(pagination.page, true);
			} else {
				await resolvePreviewRoute(currentPreviewPath);
			}
		} catch (err) {
			schemaError = err instanceof Error ? err.message : String(err);
		} finally {
			refreshingSchema = false;
		}
	}

	async function selectContentType(ct) {
		selectedType = ct;
		selectedSchema = ct;
		entries = [];
		searchQuery = '';
		statusFilter = 'all';
		sortOrder = 'updatedAt:desc';
		pagination = { page: 1, pageSize: 15, pageCount: 1, total: 0 };
		await loadEntries(1, false);
	}

	async function loadEntries(page = 1, refreshSchema = false) {
		if (!selectedType) return;
		loadingEntries = true;
		entriesError = '';
		try {
			const params = new URLSearchParams({
				uid: selectedType.uid,
				page: String(page),
				pageSize: String(pagination.pageSize || 15),
				sort: sortOrder,
				q: searchQuery.trim(),
				status: statusFilter,
				refreshSchema: refreshSchema ? 'true' : 'false'
			});
			const res = await fetch(`/api/content-manager/entries?${params.toString()}`);
			const json = await res.json();
			if (!res.ok) throw new Error(json.error?.message || 'Failed to load entries.');

			if (json.schema) selectedSchema = json.schema;
			entries = json.entries || [];
			pagination = json.pagination || {
				page: 1,
				pageSize: 15,
				pageCount: 1,
				total: entries.length
			};
		} catch (err) {
			entriesError = err instanceof Error ? err.message : String(err);
			entries = [];
		} finally {
			loadingEntries = false;
		}
	}

	function handleSearchInput() {
		if (searchDebounce) clearTimeout(searchDebounce);
		searchDebounce = setTimeout(() => {
			loadEntries(1, false);
		}, 300);
	}

	async function openEntry(entrySummary, initialTab = 'edit') {
		if (!selectedType) return;
		loadingEntry = true;
		entryError = '';
		saveStatus = '';
		saveError = '';
		validationIssues = [];
		conflictPrompt = null;
		isCreatingSingle = false;
		selectedFieldMatches = [];
		selectedMatchIndex = 0;
		selectionNotice = '';
		isDirty = false;
		moreMenuOpen = false;
		editorTab = initialTab;
		workspaceMode = 'visual';
		routeMatchState = 'entry';

		const targetId = entrySummary.documentId || entrySummary.id;
		try {
			const params = new URLSearchParams({
				uid: selectedType.uid,
				status: entrySummary.status === 'published' ? 'published' : 'draft',
				refreshSchema: 'true'
			});
			if (selectedType.kind !== 'singleType' && targetId) {
				params.set('id', String(targetId));
			}

			const res = await fetch(`/api/content-manager/entry?${params.toString()}`);
			const json = await res.json();
			if (!res.ok) throw new Error(json.error?.message || 'Failed to load entry.');

			if (json.schema) selectedSchema = json.schema;
			activeEntry = json.entry;
			formData = json.entry?.formData ? structuredClone(json.entry.formData) : {};

			setTimeout(() => {
				previewPanelRef?.loadForEntry?.();
			}, 40);
		} catch (err) {
			entryError = err instanceof Error ? err.message : String(err);
		} finally {
			loadingEntry = false;
		}
	}

	function startCreateSingleType() {
		if (!selectedSchema) return;
		isCreatingSingle = true;
		const initial = {};
		for (const [k, attr] of Object.entries(selectedSchema.attributes || {})) {
			if (attr.type === 'component') initial[k] = attr.repeatable ? [] : {};
			else if (attr.type === 'dynamiczone') initial[k] = [];
			else initial[k] = attr.default !== null && attr.default !== undefined ? attr.default : null;
		}
		activeEntry = {
			id: null,
			documentId: null,
			displayTitle: `New ${selectedSchema.displayName}`,
			status: 'draft',
			updatedAt: null
		};
		formData = initial;
		editorTab = 'edit';
		workspaceMode = 'visual';
		routeMatchState = 'entry';
		saveStatus = '';
		saveError = '';
		validationIssues = [];
	}

	function toggleBrowserMode() {
		if (workspaceMode === 'visual') {
			workspaceMode = 'browser';
			if (!selectedType && collectionTypes.length > 0) {
				selectContentType(collectionTypes[0]);
			} else if (selectedType) {
				loadEntries(pagination.page, false);
			}
		} else {
			workspaceMode = 'visual';
		}
	}

	async function submitEntry(action = 'save', forceOverwrite = false) {
		if (!selectedSchema || !activeEntry) return;
		if (action === 'publish') publishing = true;
		else saving = true;

		saveStatus = '';
		saveError = '';
		validationIssues = [];
		conflictPrompt = null;

		try {
			const targetId = activeEntry.documentId || activeEntry.id;
			const endpoint =
				action === 'publish' ? '/api/content-manager/entry/publish' : '/api/content-manager/entry';

			const res = await fetch(endpoint, {
				method: action === 'publish' ? 'POST' : 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					uid: selectedSchema.uid,
					id: targetId,
					data: formData,
					action,
					expectedUpdatedAt: activeEntry.updatedAt || null,
					force: forceOverwrite,
					createSingle: isCreatingSingle
				})
			});

			const json = await res.json();

			if (res.status === 409 && json.error?.code === 'CONCURRENT_MODIFICATION') {
				conflictPrompt = {
					message: json.error.message,
					latestUpdatedAt: json.error.latestUpdatedAt,
					pendingAction: action
				};
				return;
			}

			if (!res.ok) {
				if (json.error?.issues) {
					validationIssues = json.error.issues;
				}
				throw new Error(json.error?.message || 'Failed to save changes.');
			}

			isCreatingSingle = false;
			isDirty = false;
			activeEntry = {
				...activeEntry,
				id: json.entry?.id || activeEntry.id,
				documentId: json.entry?.documentId || activeEntry.documentId,
				status: json.status || activeEntry.status,
				updatedAt: json.updatedAt || activeEntry.updatedAt,
				publishedAt: json.publishedAt ?? activeEntry.publishedAt,
				adminUrl: json.adminUrl || activeEntry.adminUrl
			};

			saveStatus =
				action === 'publish'
					? 'Published live to your website!'
					: action === 'draft'
						? 'Draft saved.'
						: 'Changes saved.';

			if (previewPanelRef?.refreshPreview) {
				await previewPanelRef.refreshPreview(currentPreviewPath, false);
			}
		} catch (err) {
			saveError = err instanceof Error ? err.message : String(err);
		} finally {
			saving = false;
			publishing = false;
			confirmPublishOpen = false;
		}
	}
</script>

<div
	class="mx-auto flex w-full max-w-[1860px] flex-1 flex-col gap-3 px-4 py-6 transition-colors duration-200 sm:px-5 {theme ===
	'light'
		? 'cm-theme-light'
		: 'cm-theme-dark'}"
>
	<!-- Compact Studio Header -->
	<div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/40 pb-3">
		<div class="flex items-center gap-3">
			<h1
				class="font-['Outfit','Inter',sans-serif] text-lg font-bold tracking-tight text-white sm:text-xl"
			>
				Content Manager
			</h1>
			<span class="mt-1 hidden text-xs text-slate-400 md:inline">
				{workspaceMode === 'visual'
					? 'Click anything on the site to edit on the left'
					: 'All published pages & drafts'}
			</span>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<!-- All Entries / Drafts Toggle -->
			<button
				type="button"
				onclick={toggleBrowserMode}
				class="px-3.5 py-2 text-xs {workspaceMode === 'browser'
					? 'df-btn-primary'
					: 'df-btn-secondary'}"
			>
				{workspaceMode === 'browser' ? 'Back to Visual Editor' : 'All Entries / Drafts'}
			</button>

			<!-- Dark / Light Theme Toggle -->
			<button
				type="button"
				onclick={toggleTheme}
				class="df-btn-secondary px-3 py-2 text-xs"
				title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
			>
				{#if theme === 'dark'}
					<svg
						class="h-3.5 w-3.5 text-amber-300"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						stroke-width="2"
					>
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"
						/>
					</svg>
					<span>Light</span>
				{:else}
					<svg
						class="h-3.5 w-3.5 text-indigo-600"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						stroke-width="2"
					>
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"
						/>
					</svg>
					<span>Dark</span>
				{/if}
			</button>

			<!-- Advanced / More Menu -->
			<div class="relative">
				<button
					type="button"
					onclick={() => (moreMenuOpen = !moreMenuOpen)}
					aria-label="More options"
					title="Advanced options"
					class="df-btn-secondary px-2.5 py-2 text-xs font-bold"
				>
					&ctdot;
				</button>
				{#if moreMenuOpen}
					<div
						class="df-card absolute right-0 z-30 mt-1.5 w-48 space-y-1 rounded-xl p-1.5 shadow-xl"
					>
						<button
							type="button"
							onclick={() => {
								moreMenuOpen = false;
								refreshAllSchemas();
							}}
							disabled={refreshingSchema}
							class="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-slate-800/60"
						>
							<span>{refreshingSchema ? 'Refreshing...' : 'Refresh Fields'}</span>
						</button>
						{#if activeEntry && selectedSchema}
							<button
								type="button"
								onclick={() => {
									moreMenuOpen = false;
									editorTab = editorTab === 'details' ? 'edit' : 'details';
								}}
								class="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-slate-800/60"
							>
								<span>{editorTab === 'details' ? 'Back to Editor' : 'Inspect Raw Data'}</span>
							</button>
							{#if activeEntry.adminUrl}
								<a
									href={activeEntry.adminUrl}
									target="_blank"
									rel="noreferrer"
									onclick={() => (moreMenuOpen = false)}
									class="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs text-violet-300 transition hover:bg-slate-800/60"
								>
									<span>Open in Strapi</span>
									<span>&nearr;</span>
								</a>
							{/if}
						{/if}
					</div>
				{/if}
			</div>
		</div>
	</div>

	{#if schemaError}
		<div
			class="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
		>
			{schemaError}
		</div>
	{/if}

	{#if workspaceMode === 'visual'}
		<!-- BROWSE-FIRST VISUAL EDITOR (Resizable Split Pane) -->
		<div
			bind:this={splitContainerRef}
			class="flex min-h-0 flex-1 flex-col gap-4 xl:flex-row xl:gap-0"
		>
			<!-- Left Panel: Auto-resolved Page Content Editor -->
			<div
				class="df-card flex h-[max(88vh,940px)] shrink-0 flex-col overflow-hidden p-4 xl:w-[var(--cm-left-w)]"
				style={`--cm-left-w: calc(${leftWidthPct}% - 6px)`}
			>
				{#if resolvingRoute || loadingEntry}
					<div class="flex flex-1 flex-col items-center justify-center gap-2 py-16 text-center">
						<div
							class="h-6 w-6 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent"
						></div>
						<p class="text-xs text-slate-400">
							Loading content for <span class="font-mono">{currentPreviewPath}</span>...
						</p>
					</div>
				{:else if activeEntry && selectedSchema}
					<!-- Clean Entry Header + Action Bar -->
					<div class="mb-3 space-y-2.5 border-b border-slate-800/60 pb-3">
						<div class="flex items-start justify-between gap-2">
							<div class="min-w-0">
								<div class="flex flex-wrap items-center gap-1.5">
									<span
										class="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase
											{activeEntry.status === 'published'
											? 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
											: 'border border-amber-500/35 bg-amber-500/15 text-amber-300'}"
									>
										{activeEntry.status || 'draft'}
									</span>
									{#if isDirty}
										<span class="flex items-center gap-1 text-[11px] font-medium text-amber-300">
											<span class="h-1.5 w-1.5 rounded-full bg-amber-400"></span>
											Unsaved
										</span>
									{/if}
								</div>
								<h2 class="mt-1 truncate text-base font-bold text-white">
									{cleanDisplayTitle(activeEntry.displayTitle, selectedSchema)}
								</h2>
							</div>

							{#if editorTab === 'details'}
								<button
									type="button"
									onclick={() => (editorTab = 'edit')}
									class="df-btn-secondary shrink-0 px-2.5 py-1 text-[11px]"
								>
									Back to Editor
								</button>
							{/if}
						</div>

						<div class="flex flex-wrap items-center justify-between gap-2">
							<div class="flex flex-wrap items-center gap-2">
								<button
									type="button"
									disabled={saving || publishing}
									onclick={() => submitEntry(selectedSchema.draftAndPublish ? 'draft' : 'save')}
									class="df-btn-secondary px-3 py-1.5 text-xs font-semibold"
								>
									{saving
										? 'Saving...'
										: selectedSchema.draftAndPublish
											? 'Save Draft'
											: 'Save Changes'}
								</button>

								{#if selectedSchema.draftAndPublish}
									<button
										type="button"
										disabled={saving || publishing}
										onclick={() => (confirmPublishOpen = true)}
										class="inline-flex min-h-[34px] cursor-pointer items-center rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-40"
									>
										{publishing
											? 'Publishing...'
											: activeEntry.status === 'published'
												? 'Update Live'
												: 'Publish Live'}
									</button>
								{/if}
							</div>

							{#if activeEntry.updatedAt}
								<span class="text-[11px] text-slate-400">
									Updated {formatDate(activeEntry.updatedAt)}
								</span>
							{/if}
						</div>
					</div>

					<!-- Feedback & Confirmation Alerts -->
					{#if saveStatus}
						<div
							class="mb-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200"
						>
							{saveStatus}
						</div>
					{/if}
					{#if saveError || entryError}
						<div
							class="mb-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200"
						>
							{saveError || entryError}
						</div>
					{/if}

					{#if conflictPrompt}
						<div
							class="mb-3 space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-100"
						>
							<div class="font-semibold text-amber-300">Someone else updated this page</div>
							<p>{conflictPrompt.message}</p>
							<div class="flex flex-wrap gap-2">
								<button
									type="button"
									onclick={() => resolvePreviewRoute(currentPreviewPath)}
									class="df-btn-secondary px-3 py-1.5 text-xs"
								>
									Reload Latest
								</button>
								<button
									type="button"
									onclick={() => submitEntry(conflictPrompt.pendingAction, true)}
									class="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
								>
									Overwrite Anyway
								</button>
							</div>
						</div>
					{/if}

					{#if confirmPublishOpen}
						<div
							class="mb-3 space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-100"
						>
							<div class="font-semibold text-emerald-300">Publish changes to live website?</div>
							<p>
								This will save your edits and publish <strong>{activeEntry.displayTitle}</strong>.
							</p>
							<div class="flex flex-wrap gap-2">
								<button
									type="button"
									onclick={() => submitEntry('publish')}
									disabled={publishing}
									class="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
								>
									{publishing ? 'Publishing...' : 'Yes, Publish Live'}
								</button>
								<button
									type="button"
									onclick={() => (confirmPublishOpen = false)}
									class="df-btn-secondary px-3 py-1.5 text-xs"
								>
									Cancel
								</button>
							</div>
						</div>
					{/if}

					<!-- Scrollable Schema Form / Inspector -->
					<div bind:this={editorScrollRef} class="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
						{#if editorTab === 'details'}
							<ContentDetailsView schema={selectedSchema} data={formData} />
						{:else}
							{#if selectionNotice}
								<div
									class="flex items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
								>
									<span>{selectionNotice}</span>
									<button
										type="button"
										onclick={() => (selectionNotice = '')}
										class="cursor-pointer text-[11px] font-semibold text-amber-300 hover:underline"
									>
										Dismiss
									</button>
								</div>
							{/if}

							{#if activePinnedMatch && pinnedTarget}
								<div
									class="space-y-2.5 rounded-xl border border-indigo-500/50 bg-indigo-500/10 p-3"
								>
									<div class="flex flex-wrap items-center justify-between gap-2">
										<div class="flex items-center gap-2">
											<span
												class="rounded bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white uppercase"
											>
												Selected
											</span>
											<span class="font-mono text-xs font-semibold text-indigo-200">
												{activePinnedMatch.path}
											</span>
										</div>
										<div class="flex items-center gap-1.5">
											{#if selectedFieldMatches.length > 1}
												<span class="text-[11px] text-slate-400">
													{selectedMatchIndex + 1} of {selectedFieldMatches.length}
												</span>
												<button
													type="button"
													onclick={() =>
														(selectedMatchIndex =
															(selectedMatchIndex - 1 + selectedFieldMatches.length) %
															selectedFieldMatches.length)}
													class="df-btn-secondary px-2 py-0.5 text-[11px]"
												>
													Prev
												</button>
												<button
													type="button"
													onclick={() =>
														(selectedMatchIndex =
															(selectedMatchIndex + 1) % selectedFieldMatches.length)}
													class="df-btn-secondary px-2 py-0.5 text-[11px]"
												>
													Next
												</button>
											{/if}
											<button
												type="button"
												onclick={clearPinnedSelection}
												class="df-btn-secondary px-2 py-0.5 text-[11px]"
											>
												Clear
											</button>
										</div>
									</div>

									<SchemaForm
										schema={pinnedTarget.targetSchema}
										bind:data={pinnedTarget.targetData}
										pathPrefix={isTopLevelPinned ? '' : 'pinned.'}
										allowCmsMedia={true}
										simpleMode={true}
										issues={validationIssues}
										onchange={() => (isDirty = true)}
									/>
								</div>
							{/if}

							<SchemaForm
								schema={remainingSchemaSlice}
								bind:data={formData}
								allowCmsMedia={true}
								simpleMode={true}
								groupSeo={true}
								issues={validationIssues}
								onchange={() => (isDirty = true)}
							/>
						{/if}
					</div>
				{:else if routeMatchState === 'collection' && selectedSchema}
					<!-- Listing Page Helper -->
					<div class="flex h-full flex-col gap-3">
						<div class="border-b border-slate-800/80 pb-3">
							<span
								class="rounded-md bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-300"
							>
								{selectedSchema.displayName}
							</span>
							<h2 class="mt-1 text-base font-bold text-white">Choose an item to edit</h2>
							<p class="text-xs text-slate-400">
								You are viewing a listing page (<span class="font-mono">{currentPreviewPath}</span
								>). Click any card on the website or pick an entry below:
							</p>
						</div>

						<div class="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
							{#if entries.length === 0}
								<p class="py-8 text-center text-xs text-slate-400">
									No entries found for {selectedSchema.displayName}.
								</p>
							{:else}
								{#each entries as item}
									<button
										type="button"
										onclick={() => openEntry(item, 'edit')}
										class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-[#0b0e14]/70 px-3.5 py-2.5 text-left transition hover:border-indigo-500/50"
									>
										<div class="min-w-0">
											<div class="truncate text-xs font-semibold text-white">
												{item.displayTitle}
											</div>
											<div class="text-[11px] text-slate-400">
												Updated {formatDate(item.updatedAt)}
											</div>
										</div>
										<span
											class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase
												{item.status === 'published'
												? 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
												: 'border border-amber-500/35 bg-amber-500/15 text-amber-300'}"
										>
											{item.status}
										</span>
									</button>
								{/each}
							{/if}
						</div>
					</div>
				{:else if routeMatchState === 'draft_only'}
					<!-- Draft-only page/collection: show preview only on right, hide draft content on left -->
					<div class="flex flex-1 flex-col items-center justify-center px-4 py-12 text-center">
						<span
							class="mb-2 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-amber-300 uppercase"
						>
							Draft Only &bull; Preview Mode
						</span>
						<h2 class="text-sm font-semibold text-white">
							{selectedSchema?.displayName || 'This page'} is not published yet
						</h2>
						<p class="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-400">
							You are seeing the website preview on the right. Draft content is hidden here until
							this page is published. You can still edit or publish it from
							<strong>All Entries / Drafts</strong>.
						</p>
						<button
							type="button"
							onclick={toggleBrowserMode}
							class="df-btn-secondary mt-4 px-4 py-2 text-xs"
						>
							Open All Entries / Drafts
						</button>
					</div>
				{:else}
					<!-- No direct entry match -->
					<div class="flex flex-1 flex-col items-center justify-center px-4 py-12 text-center">
						<div
							class="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-300"
						>
							<svg
								class="h-5 w-5"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								stroke-width="2"
							>
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122"
								/>
							</svg>
						</div>
						<h2 class="text-sm font-semibold text-white">
							{entryError ? 'Could not load page content' : 'Click a page or post on the website'}
						</h2>
						<p class="mt-1 max-w-xs text-xs leading-relaxed text-slate-400">
							{#if entryError}
								{entryError}
							{:else}
								No single CMS entry matched <span class="font-mono">{currentPreviewPath}</span>.
								Browse to a post, solution, or case study on the right, or open
								<strong>All Entries / Drafts</strong>.
							{/if}
						</p>
						<button
							type="button"
							onclick={toggleBrowserMode}
							class="df-btn-secondary mt-4 px-4 py-2 text-xs"
						>
							Open All Entries / Drafts
						</button>
					</div>
				{/if}
			</div>

			<!-- Draggable Split Resizer (xl+) -->
			<div
				role="separator"
				aria-orientation="vertical"
				aria-label="Resize editor and preview panels"
				title="Drag to resize left and right panels"
				onpointerdown={startSplitResize}
				class="group hidden w-3 shrink-0 cursor-col-resize items-center justify-center select-none xl:flex"
			>
				<div
					class="h-16 w-1 rounded-full transition-colors {isResizingSplit
						? 'bg-indigo-400'
						: 'bg-slate-700/70 group-hover:bg-indigo-400/80'}"
				></div>
			</div>

			<!-- Right Panel: Live Website Preview -->
			<div
				class="h-[max(88vh,940px)] min-w-0 flex-1 {isResizingSplit
					? 'pointer-events-none select-none'
					: ''}"
			>
				<WebsitePreviewPanel
					bind:this={previewPanelRef}
					uid={selectedSchema?.uid || ''}
					entryId={activeEntry?.documentId || activeEntry?.id || null}
					status={activeEntry?.status === 'published' ? 'published' : 'draft'}
					data={formData}
					displayTitle={activeEntry?.displayTitle || ''}
					initialPath={currentPreviewPath}
					pageOptions={data.previewPageOptions || []}
					onnavigate={handlePreviewNavigate}
					onselectelement={handleSelectElement}
				/>
			</div>
		</div>
	{:else}
		<!-- ALL ENTRIES / DRAFTS BROWSER MODE -->
		<div class="grid min-h-0 flex-1 grid-cols-1 gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
			<aside class="df-card flex flex-col gap-4 self-start p-4 lg:sticky lg:top-20">
				<input
					type="text"
					bind:value={typeFilter}
					placeholder="Filter sections..."
					class="df-input px-3 py-2 text-xs"
				/>

				<div class="space-y-1.5">
					<div
						class="flex items-center justify-between px-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase"
					>
						<span>Collections</span>
						<span class="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">
							{filteredCollections.length}
						</span>
					</div>
					<div class="space-y-1">
						{#each filteredCollections as ct}
							<button
								type="button"
								onclick={() => selectContentType(ct)}
								class="flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition
									{selectedType?.uid === ct.uid
									? 'bg-violet-500/20 font-semibold text-white ring-1 ring-violet-400/40'
									: 'text-slate-300 hover:bg-white/[0.06] hover:text-white'}"
							>
								<span class="truncate">{ct.displayName}</span>
							</button>
						{/each}
					</div>
				</div>

				<div class="space-y-1.5 border-t border-slate-800/80 pt-3">
					<div
						class="flex items-center justify-between px-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase"
					>
						<span>Single Pages</span>
						<span class="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">
							{filteredSingles.length}
						</span>
					</div>
					<div class="space-y-1">
						{#each filteredSingles as ct}
							<button
								type="button"
								onclick={() => selectContentType(ct)}
								class="flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition
									{selectedType?.uid === ct.uid
									? 'bg-violet-500/20 font-semibold text-white ring-1 ring-violet-400/40'
									: 'text-slate-300 hover:bg-white/[0.06] hover:text-white'}"
							>
								<span class="truncate">{ct.displayName}</span>
							</button>
						{/each}
					</div>
				</div>
			</aside>

			<section class="df-card space-y-4 p-4 sm:p-5">
				{#if !selectedSchema}
					<div class="py-16 text-center text-xs text-slate-400">
						Select a section on the left to view entries and drafts.
					</div>
				{:else}
					<div
						class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3"
					>
						<div>
							<h2 class="text-lg font-bold text-white">{selectedSchema.displayName}</h2>
							<p class="text-xs text-slate-400">
								Select any entry or draft to edit and preview it.
							</p>
						</div>
						<button
							type="button"
							onclick={() => loadEntries(pagination.page, true)}
							disabled={loadingEntries}
							class="df-btn-secondary px-3 py-1.5 text-xs"
						>
							{loadingEntries ? 'Refreshing...' : 'Refresh'}
						</button>
					</div>

					{#if selectedSchema.kind !== 'singleType'}
						<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
							<input
								type="text"
								bind:value={searchQuery}
								oninput={handleSearchInput}
								placeholder="Search by title..."
								class="df-input px-3 py-2 text-xs"
							/>

							{#if selectedSchema.draftAndPublish}
								<select
									bind:value={statusFilter}
									onchange={() => loadEntries(1, false)}
									class="df-input px-3 py-2 text-xs"
								>
									<option value="all">All (Drafts &amp; Published)</option>
									<option value="draft">Drafts Only</option>
									<option value="published">Published Only</option>
								</select>
							{/if}

							<select
								bind:value={sortOrder}
								onchange={() => loadEntries(1, false)}
								class="df-input px-3 py-2 text-xs"
							>
								<option value="updatedAt:desc">Recently Updated</option>
								<option value="updatedAt:asc">Oldest Updated</option>
								<option value="createdAt:desc">Recently Created</option>
							</select>
						</div>
					{/if}

					{#if entriesError}
						<div
							class="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200"
						>
							{entriesError}
						</div>
					{:else if loadingEntries}
						<div class="py-12 text-center text-xs text-slate-400">Loading entries...</div>
					{:else if entries.length === 0}
						{#if selectedSchema.kind === 'singleType'}
							<div class="rounded-xl border border-dashed border-slate-700/80 p-8 text-center">
								<p class="text-sm font-medium text-white">
									No content created yet for {selectedSchema.displayName}
								</p>
								<button
									type="button"
									onclick={startCreateSingleType}
									class="df-btn-primary mt-4 px-4 py-2 text-xs"
								>
									Create Content
								</button>
							</div>
						{:else}
							<div
								class="rounded-xl border border-dashed border-slate-700/80 p-8 text-center text-xs text-slate-400"
							>
								No entries found.
							</div>
						{/if}
					{:else}
						<div class="overflow-x-auto rounded-xl border border-slate-800/80">
							<table class="w-full border-collapse text-left text-xs">
								<thead
									class="border-b border-slate-800 bg-[#0b0e14] text-[11px] font-semibold tracking-wider text-slate-400 uppercase"
								>
									<tr>
										<th class="px-4 py-3">Title</th>
										<th class="px-4 py-3">Status</th>
										<th class="hidden px-4 py-3 sm:table-cell">Last Updated</th>
										<th class="px-4 py-3 text-right">Action</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-slate-800/70">
									{#each entries as entry}
										<tr class="transition hover:bg-white/[0.03]">
											<td class="px-4 py-3 font-medium text-white">
												<button
													type="button"
													onclick={() => openEntry(entry, 'edit')}
													class="cursor-pointer text-left hover:text-violet-300 hover:underline"
												>
													{entry.displayTitle}
												</button>
											</td>
											<td class="px-4 py-3">
												<span
													class="inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase
														{entry.status === 'published'
														? 'border border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
														: 'border border-amber-500/35 bg-amber-500/15 text-amber-300'}"
												>
													{entry.status}
												</span>
											</td>
											<td class="hidden px-4 py-3 text-slate-400 sm:table-cell">
												{formatDate(entry.updatedAt)}
											</td>
											<td class="px-4 py-3 text-right">
												<button
													type="button"
													onclick={() => openEntry(entry, 'edit')}
													class="df-btn-primary px-3 py-1 text-[11px]"
												>
													Open &amp; Edit
												</button>
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>

						{#if selectedSchema.kind !== 'singleType' && pagination.pageCount > 1}
							<div
								class="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-400"
							>
								<span>Page {pagination.page} of {pagination.pageCount}</span>
								<div class="flex items-center gap-1.5">
									<button
										type="button"
										disabled={pagination.page <= 1 || loadingEntries}
										onclick={() => loadEntries(pagination.page - 1, false)}
										class="df-btn-secondary px-3 py-1 text-xs disabled:opacity-40"
									>
										Previous
									</button>
									<button
										type="button"
										disabled={pagination.page >= pagination.pageCount || loadingEntries}
										onclick={() => loadEntries(pagination.page + 1, false)}
										class="df-btn-secondary px-3 py-1 text-xs disabled:opacity-40"
									>
										Next
									</button>
								</div>
							</div>
						{/if}
					{/if}
				{/if}
			</section>
		</div>
	{/if}
</div>
