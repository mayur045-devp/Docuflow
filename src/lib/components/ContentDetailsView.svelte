<script>
	import ContentDetailsView from './ContentDetailsView.svelte';

	/**
	 * Read-only schema-driven inspector for Strapi entry details,
	 * including nested/repeatable components, dynamic zones, media, and relations.
	 *
	 * @type {{
	 *   schema: any,
	 *   data: Record<string, any>
	 * }}
	 */
	let { schema, data = {} } = $props();

	function mediaSrc(url) {
		if (!url) return '';
		return `/api/content-manager/media/proxy?path=${encodeURIComponent(url)}`;
	}

	function formatValue(val) {
		if (val === null || val === undefined || val === '') return '—';
		if (typeof val === 'boolean') return val ? 'Yes (true)' : 'No (false)';
		if (typeof val === 'object') return JSON.stringify(val, null, 2);
		return String(val);
	}
</script>

<div class="space-y-3">
	{#if schema?.attributes}
		{#each Object.entries(schema.attributes) as [key, attr]}
			{@const val = data?.[key]}
			<div class="rounded-xl border border-slate-800/80 bg-[#0b0e14]/70 p-3.5">
				<div class="mb-1.5 flex flex-wrap items-center gap-2">
					<span class="text-xs font-semibold tracking-wide text-slate-200">{key}</span>
					<span class="rounded bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
						{attr.type}
					</span>
					{#if attr.required}
						<span class="text-[10px] font-medium text-rose-400">required</span>
					{/if}
				</div>

				{#if attr.type === 'component'}
					{#if attr.repeatable}
						{#if Array.isArray(val) && val.length > 0}
							<div class="mt-2 space-y-2.5 border-l-2 border-indigo-500/35 pl-3">
								{#each val as item, idx}
									<div class="rounded-lg border border-slate-800 bg-[#0f131a]/80 p-3">
										<div class="mb-2 text-[11px] font-semibold text-indigo-300">
											{attr.schema?.displayName || key} #{idx + 1}
										</div>
										<ContentDetailsView schema={attr.schema} data={item} />
									</div>
								{/each}
							</div>
						{:else}
							<p class="text-xs text-slate-500 italic">No items</p>
						{/if}
					{:else if val && typeof val === 'object' && Object.keys(val).length > 0}
						<div class="mt-2 border-l-2 border-indigo-500/35 pl-3">
							<ContentDetailsView schema={attr.schema} data={val} />
						</div>
					{:else}
						<p class="text-xs text-slate-500 italic">Empty</p>
					{/if}
				{:else if attr.type === 'dynamiczone'}
					{#if Array.isArray(val) && val.length > 0}
						<div class="mt-2 space-y-2.5 border-l-2 border-violet-500/40 pl-3">
							{#each val as block, idx}
								{@const compSchema = block?.__component ? attr.schemas?.[block.__component] : null}
								<div class="rounded-lg border border-slate-800 bg-[#0f131a]/80 p-3">
									<div class="mb-2 flex items-center gap-2">
										<span class="rounded bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] text-violet-300">
											{block?.__component || 'unknown'}
										</span>
										<span class="text-[11px] text-slate-400">Block #{idx + 1}</span>
									</div>
									{#if compSchema}
										<ContentDetailsView schema={compSchema} data={block} />
									{:else}
										<pre class="overflow-x-auto font-mono text-[11px] text-slate-300">{JSON.stringify(block, null, 2)}</pre>
									{/if}
								</div>
							{/each}
						</div>
					{:else}
						<p class="text-xs text-slate-500 italic">No dynamic zone blocks</p>
					{/if}
				{:else if attr.type === 'media'}
					{@const items = Array.isArray(val) ? val : val ? [val] : []}
					{#if items.length > 0}
						<div class="mt-1.5 flex flex-wrap gap-2.5">
							{#each items as media}
								<div class="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0f131a] p-2">
									{#if media?.url && (!media.mime || media.mime.startsWith('image/'))}
										<img
											src={mediaSrc(media.url)}
											alt={media.name || 'Media'}
											class="h-12 w-12 rounded object-cover"
											loading="lazy"
										/>
									{/if}
									<div class="text-xs">
										<div class="font-medium text-slate-200">{media?.name || `Media #${media?.id || media}`}</div>
										{#if media?.id}
											<div class="font-mono text-[10px] text-slate-500">ID: {media.id}</div>
										{/if}
									</div>
								</div>
							{/each}
						</div>
					{:else}
						<p class="text-xs text-slate-500 italic">No media attached</p>
					{/if}
				{:else if attr.type === 'relation'}
					{@const rels = Array.isArray(val) ? val : val ? [val] : []}
					{#if rels.length > 0}
						<div class="mt-1 flex flex-wrap gap-1.5">
							{#each rels as rel}
								<span class="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-xs text-indigo-200">
									{rel?.label || rel?.title || rel?.name || `ID: ${rel?.documentId || rel?.id || rel}`}
								</span>
							{/each}
						</div>
					{:else}
						<p class="text-xs text-slate-500 italic">No relations linked</p>
					{/if}
				{:else if attr.type === 'richtext' || attr.type === 'blocks'}
					{#if val}
						<div class="max-h-56 overflow-y-auto rounded-lg border border-slate-800/80 bg-[#090b10] p-3 text-xs leading-relaxed whitespace-pre-wrap text-slate-300">
							{val}
						</div>
					{:else}
						<p class="text-xs text-slate-500 italic">—</p>
					{/if}
				{:else if attr.type === 'json'}
					<pre class="overflow-x-auto rounded-lg border border-slate-800/80 bg-[#090b10] p-2.5 font-mono text-[11px] text-slate-300">{formatValue(val)}</pre>
				{:else}
					<div class="text-xs break-words text-slate-200">{formatValue(val)}</div>
				{/if}
			</div>
		{/each}
	{/if}
</div>
