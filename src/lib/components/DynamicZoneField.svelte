<script>
	import SchemaForm from './SchemaForm.svelte';

	/**
	 * @type {{
	 *   id?: string,
	 *   components?: string[],
	 *   schemas?: Record<string, any>,
	 *   value?: any[],
	 *   jobId?: string,
	 *   images?: any[],
	 *   allowCmsMedia?: boolean,
	 *   pathPrefix?: string,
	 *   fieldNotes?: any[],
	 *   simpleMode?: boolean,
	 *   onfocusfield?: (path: string) => void,
	 *   onchange?: (val: any[]) => void
	 * }}
	 */
	let {
		components = [],
		schemas = {},
		value = $bindable([]),
		jobId = '',
		images = [],
		allowCmsMedia = false,
		pathPrefix = '',
		fieldNotes = [],
		simpleMode = false,
		onfocusfield,
		onchange
	} = $props();

	let selectedCompUid = $state('');
	let expandedMap = $state({});

	$effect(() => {
		if (!selectedCompUid && components[0]) {
			selectedCompUid = components[0];
		}
	});

	function isExpanded(idx) {
		if (expandedMap[idx] !== undefined) return expandedMap[idx];
		return !simpleMode;
	}

	function toggleBlock(idx) {
		expandedMap = { ...expandedMap, [idx]: !isExpanded(idx) };
	}

	function formatComponentLabel(uid, compSchema) {
		if (compSchema?.displayName) return compSchema.displayName;
		const raw = String(uid || '').includes('.') ? String(uid).split('.').slice(1).join(' ') : String(uid || 'Section');
		return raw
			.replace(/[-_]+/g, ' ')
			.replace(/\b\w/g, (c) => c.toUpperCase())
			.trim();
	}

	function getBlockSnippet(block) {
		if (!block || typeof block !== 'object') return '';
		for (const k of ['title', 'heading', 'name', 'label', 'subtitle']) {
			const val = block[k];
			if (typeof val === 'string' && val.trim()) {
				return val
					.replace(/<[^>]+>/g, ' ')
					.replace(/\[\/?[a-z0-9_-]+(?:\s+[^\]]*)?\]/gi, '')
					.replace(/\s+/g, ' ')
					.trim()
					.slice(0, 52);
			}
		}
		return '';
	}

	function addBlock() {
		if (!selectedCompUid) return;
		const newBlock = {
			__component: selectedCompUid
		};
		const nextIdx = (value || []).length;
		value = [...(value || []), newBlock];
		expandedMap = { ...expandedMap, [nextIdx]: true };
		if (onchange) onchange(value);
	}

	function removeBlock(idx) {
		value = (value || []).filter((_, i) => i !== idx);
		if (onchange) onchange(value);
	}

	function moveBlock(idx, dir) {
		const targetIdx = idx + dir;
		if (targetIdx < 0 || targetIdx >= (value || []).length) return;
		const list = [...(value || [])];
		const temp = list[idx];
		list[idx] = list[targetIdx];
		list[targetIdx] = temp;
		value = list;
		if (onchange) onchange(value);
	}

	function updateBlock(idx, blockVal) {
		const list = [...(value || [])];
		list[idx] = blockVal;
		value = list;
		if (onchange) onchange(value);
	}
</script>

<div class="space-y-2.5">
	{#each value || [] as block, idx}
		{@const compSchema = schemas[block.__component]}
		{@const open = isExpanded(idx)}
		{@const snippet = getBlockSnippet(block)}
		<div class="overflow-hidden rounded-xl border {simpleMode ? 'border-slate-800/70 bg-[#0b0e14]/60' : 'border-indigo-500/25 bg-[#0b0e14]'}">
			<!-- Block Header -->
			<div
				class="flex items-center justify-between gap-2 {open ? 'border-b border-slate-800/70' : ''} bg-[#151b24]/70 px-3 py-2 text-xs"
			>
				<button
					type="button"
					onclick={() => toggleBlock(idx)}
					class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
				>
					<span class="text-[10px] text-slate-400 transition-transform {open ? 'rotate-90' : ''}">
						&#9654;
					</span>
					{#if simpleMode}
						<span class="font-semibold text-slate-200">
							{idx + 1}. {formatComponentLabel(block.__component, compSchema)}
						</span>
						{#if snippet}
							<span class="truncate text-[11px] text-slate-400">
								— {snippet}
							</span>
						{/if}
					{:else}
						<span
							class="truncate rounded-md border border-indigo-500/30 bg-indigo-500/12 px-2 py-0.5 font-mono text-[10px] text-indigo-300"
						>
							{block.__component}
						</span>
						<span class="font-medium text-slate-300">
							Block #{idx + 1}
						</span>
					{/if}
				</button>

				<div class="flex shrink-0 items-center gap-1 text-slate-400">
					<button
						type="button"
						disabled={idx === 0}
						aria-label="Move block up"
						class="cursor-pointer rounded-md p-1 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-25"
						onclick={() => moveBlock(idx, -1)}
					>
						&uarr;
					</button>
					<button
						type="button"
						disabled={idx === (value || []).length - 1}
						aria-label="Move block down"
						class="cursor-pointer rounded-md p-1 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-25"
						onclick={() => moveBlock(idx, 1)}
					>
						&darr;
					</button>
					<button
						type="button"
						aria-label="Remove block"
						class="ml-0.5 cursor-pointer rounded-md p-1 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-300"
						onclick={() => removeBlock(idx)}
					>
						&times;
					</button>
				</div>
			</div>

			<!-- Form for Dynamic Component -->
			{#if open}
				<div class="space-y-3 p-3">
					{#if compSchema}
						<SchemaForm
							schema={compSchema}
							data={block}
							{jobId}
							{images}
							{allowCmsMedia}
							{simpleMode}
							pathPrefix={`${pathPrefix}${idx}.`}
							{fieldNotes}
							{onfocusfield}
							onchange={(newVal) => updateBlock(idx, newVal)}
						/>
					{:else}
						<div class="text-xs text-amber-300">
							Schema for component {block.__component} is not loaded.
						</div>
					{/if}
				</div>
			{/if}
		</div>
	{/each}

	<!-- Add Block Controls -->
	{#if components.length > 0}
		<div class="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
			<select bind:value={selectedCompUid} class="df-input flex-1 px-3 py-2 text-xs">
				{#each components as compUid}
					<option value={compUid} class="bg-[#0b0e14] text-white">
						{simpleMode ? formatComponentLabel(compUid, schemas[compUid]) : (schemas[compUid]?.displayName || compUid)}
					</option>
				{/each}
			</select>
			<button type="button" class="df-btn-secondary shrink-0 px-3.5 py-2 text-xs font-semibold" onclick={addBlock}>
				+ Add Section
			</button>
		</div>
	{/if}
</div>
