<script>
	import ConfidenceBadge from './ConfidenceBadge.svelte';
	import RichTextEditor from './RichTextEditor.svelte';
	import MediaField from './MediaField.svelte';
	import RelationField from './RelationField.svelte';
	import RepeatableField from './RepeatableField.svelte';
	import DynamicZoneField from './DynamicZoneField.svelte';
	import SchemaForm from './SchemaForm.svelte';
	import { generateSlug } from '../shared/slug.js';

	/**
	 * @type {{
	 *   schema: any,
	 *   data?: any,
	 *   jobId?: string,
	 *   images?: any[],
	 *   allowCmsMedia?: boolean,
	 *   pathPrefix?: string,
	 *   fieldNotes?: any[],
	 *   issues?: any[],
	 *   simpleMode?: boolean,
	 *   groupSeo?: boolean,
	 *   showConfidence?: boolean,
	 *   onfocusfield?: (path: string) => void,
	 *   onchange?: (val: any) => void
	 * }}
	 */
	let {
		schema,
		data = $bindable({}),
		jobId = '',
		images = [],
		allowCmsMedia = false,
		pathPrefix = '',
		fieldNotes = [],
		issues = [],
		simpleMode = false,
		groupSeo = false,
		showConfidence = true,
		onfocusfield,
		onchange
	} = $props();

	let seoExpanded = $state(false);

	const SEO_FIELD_KEYS = new Set([
		'seo',
		'structuredData',
		'metaViewport',
		'metaRobots',
		'canonicalURL',
		'metaTitle',
		'metaDescription',
		'keywords',
		'metaImage',
		'metaSocial'
	]);

	function isSeoField(key) {
		return SEO_FIELD_KEYS.has(key) || /^meta[A-Z]/.test(key);
	}

	function formatFieldLabel(key) {
		if (!simpleMode) return key;
		return String(key || '')
			.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
			.replace(/[_-]+/g, ' ')
			.replace(/\bUrl\b/g, 'URL')
			.replace(/\bSeo\b/gi, 'SEO')
			.replace(/\bCta\b/gi, 'CTA')
			.replace(/\bFaq\b/gi, 'FAQ')
			.replace(/\bAccordian/gi, 'Accordion')
			.replace(/\bDescrirption/gi, 'Description')
			.replace(/\b\w/g, (c) => c.toUpperCase())
			.trim();
	}

	let allEntries = $derived(schema?.attributes ? Object.entries(schema.attributes) : []);
	let mainEntries = $derived(
		groupSeo ? allEntries.filter(([k]) => !isSeoField(k)) : allEntries
	);
	let seoEntries = $derived(
		groupSeo ? allEntries.filter(([k]) => isSeoField(k)) : []
	);

	function getFieldNote(fieldKey) {
		const fullPath = `${pathPrefix}${fieldKey}`;
		return (fieldNotes || []).find((n) => n.path === fullPath || n.path === fieldKey);
	}

	function getFieldIssue(fieldKey) {
		const fullPath = `${pathPrefix}${fieldKey}`;
		return (issues || []).find((i) => i.path === fullPath || i.path === fieldKey);
	}

	function handleFieldFocus(fieldKey) {
		if (onfocusfield) {
			onfocusfield(`${pathPrefix}${fieldKey}`);
		}
	}

	function updateField(fieldKey, newVal) {
		data[fieldKey] = newVal;
		if (onchange) {
			onchange(data);
		}
	}
</script>

{#snippet renderField(key, attr)}
	{@const note = getFieldNote(key)}
	{@const issue = getFieldIssue(key)}
	{@const fullPath = `${pathPrefix}${key}`}

	<div
		id={`field-${fullPath}`}
		class="space-y-2 rounded-xl border p-3.5 transition-colors sm:p-4
			{issue
			? 'border-rose-500/45 bg-rose-500/8'
			: simpleMode
				? 'border-slate-800/60 bg-[#0b0e14]/45 hover:border-slate-700/70'
				: 'border-slate-800/90 bg-[#0b0e14]/70 hover:border-slate-700/80'}"
	>
		<!-- Label and Confidence Badge Row -->
		<div class="flex flex-wrap items-center justify-between gap-2">
			<label
				for={`input-${fullPath}`}
				class="flex min-w-0 flex-wrap items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-200"
			>
				<span class="break-all">{formatFieldLabel(key)}</span>
				{#if attr.required}
					<span class="font-bold text-rose-400" title="Required field">*</span>
				{/if}
				{#if !simpleMode}
					<span
						class="rounded bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] font-normal text-slate-400"
					>
						{attr.type}
					</span>
				{/if}
			</label>

			{#if showConfidence && note}
				<ConfidenceBadge confidence={note.confidence} note={note.note} />
			{/if}
		</div>

				<!-- Field Input based on attribute type -->
				{#if attr.type === 'string' || attr.type === 'email'}
					<input
						id={`input-${fullPath}`}
						type={attr.type === 'email' ? 'email' : 'text'}
						value={data[key] || ''}
						onfocus={() => handleFieldFocus(key)}
						oninput={(e) => updateField(key, e.currentTarget.value)}
						class="df-input px-3 py-2 text-xs"
					/>
				{:else if attr.type === 'text'}
					<textarea
						id={`input-${fullPath}`}
						value={data[key] || ''}
						rows={3}
						onfocus={() => handleFieldFocus(key)}
						oninput={(e) => updateField(key, e.currentTarget.value)}
						class="df-input px-3 py-2 text-xs leading-relaxed"></textarea>
				{:else if attr.type === 'uid'}
					<div class="flex items-center gap-2">
						<input
							id={`input-${fullPath}`}
							type="text"
							value={data[key] || ''}
							onfocus={() => handleFieldFocus(key)}
							oninput={(e) => updateField(key, e.currentTarget.value)}
							placeholder="url-friendly-slug"
							class="df-input flex-1 px-3 py-2 font-mono text-xs text-indigo-300"
						/>
						{#if attr.targetField}
							<button
								type="button"
								class="df-btn-secondary min-h-[34px] shrink-0 px-3 py-1.5 text-xs"
								title={`Regenerate from ${attr.targetField}`}
								onclick={() => updateField(key, generateSlug(data[attr.targetField] || ''))}
							>
								Sync
							</button>
						{/if}
					</div>
				{:else if attr.type === 'blocks' || attr.type === 'richtext'}
					<RichTextEditor
						id={`input-${fullPath}`}
						value={data[key] || ''}
						{simpleMode}
						onchange={(val) => updateField(key, val)}
					/>
				{:else if attr.type === 'number'}
					<input
						id={`input-${fullPath}`}
						type="number"
						value={data[key] !== undefined ? data[key] : ''}
						onfocus={() => handleFieldFocus(key)}
						oninput={(e) => updateField(key, e.currentTarget.valueAsNumber)}
						class="df-input px-3 py-2 text-xs tabular-nums"
					/>
				{:else if attr.type === 'boolean'}
					<label class="flex cursor-pointer items-center gap-2.5 py-1">
						<input
							id={`input-${fullPath}`}
							type="checkbox"
							checked={Boolean(data[key])}
							onchange={(e) => updateField(key, e.currentTarget.checked)}
							class="h-4 w-4 rounded border-slate-700 bg-[#090b10] text-indigo-600 focus:ring-indigo-500 focus:ring-offset-[#0b0e14]"
						/>
						<span class="text-xs font-medium text-slate-300">Enabled</span>
					</label>
				{:else if attr.type === 'date'}
					<input
						id={`input-${fullPath}`}
						type={attr.dateType === 'datetime'
							? 'datetime-local'
							: attr.dateType === 'time'
								? 'time'
								: 'date'}
						value={data[key] || ''}
						onfocus={() => handleFieldFocus(key)}
						oninput={(e) => updateField(key, e.currentTarget.value)}
						class="df-input px-3 py-2 text-xs"
					/>
				{:else if attr.type === 'json'}
					<textarea
						id={`input-${fullPath}`}
						value={typeof data[key] === 'string'
							? data[key]
							: data[key] !== undefined && data[key] !== null
								? JSON.stringify(data[key], null, 2)
								: ''}
						rows={4}
						placeholder={'{\n  "key": "value"\n}'}
						onfocus={() => handleFieldFocus(key)}
						oninput={(e) => updateField(key, e.currentTarget.value)}
						class="df-input px-3 py-2 font-mono text-xs leading-relaxed"></textarea>
				{:else if attr.type === 'enumeration'}
					<select
						id={`input-${fullPath}`}
						value={data[key] || ''}
						onfocus={() => handleFieldFocus(key)}
						onchange={(e) => updateField(key, e.currentTarget.value)}
						class="df-input px-3 py-2 text-xs"
					>
						<option value="" class="bg-[#0b0e14]">Select option...</option>
						{#each attr.enum || [] as opt}
							<option value={opt} class="bg-[#0b0e14]">{opt}</option>
						{/each}
					</select>
				{:else if attr.type === 'media'}
					<MediaField
						{jobId}
						value={data[key]}
						{images}
						multiple={Boolean(attr.multiple)}
						allowCmsLibrary={allowCmsMedia}
						onchange={(val) => updateField(key, val)}
					/>
				{:else if attr.type === 'relation'}
					<RelationField
						id={`input-${fullPath}`}
						target={attr.target}
						displayField={attr.displayField}
						multiple={attr.relation === 'oneToMany' || attr.relation === 'manyToMany' || Boolean(attr.multiple)}
						value={data[key]}
						onchange={(val) => updateField(key, val)}
					/>
				{:else if attr.type === 'component'}
					{#if attr.repeatable}
						<RepeatableField
							schema={attr.schema}
							value={data[key]}
							{jobId}
							{images}
							{allowCmsMedia}
							pathPrefix={`${fullPath}.`}
							fieldNotes={showConfidence ? fieldNotes : []}
							{onfocusfield}
							onchange={(val) => updateField(key, val)}
						/>
					{:else}
						<div
							class="space-y-3 rounded-xl border border-l-2 border-slate-800/80 border-l-indigo-500/40 bg-[#0f131a]/60 p-3"
						>
							<SchemaForm
								schema={attr.schema}
								data={data[key] || {}}
								{jobId}
								{images}
								{allowCmsMedia}
								{simpleMode}
								{showConfidence}
								pathPrefix={`${fullPath}.`}
								{fieldNotes}
								{issues}
								{onfocusfield}
								onchange={(val) => updateField(key, val)}
							/>
						</div>
					{/if}
				{:else if attr.type === 'dynamiczone'}
					<DynamicZoneField
						id={`input-${fullPath}`}
						components={attr.components}
						schemas={attr.schemas}
						value={data[key]}
						{jobId}
						{images}
						{allowCmsMedia}
						{simpleMode}
						pathPrefix={`${fullPath}.`}
						fieldNotes={showConfidence ? fieldNotes : []}
						{onfocusfield}
						onchange={(val) => updateField(key, val)}
					/>
				{:else}
					<div class="text-xs text-slate-500 italic">
						Manual only / unsupported type ({attr.type})
					</div>
				{/if}

				<!-- Inline Validation Error -->
				{#if issue}
					<p class="flex items-center gap-1.5 pt-0.5 text-xs font-medium text-rose-300">
						<span>&bull;</span>
						<span>{issue.message}</span>
					</p>
				{/if}
			</div>
{/snippet}

<div class="space-y-3">
	{#each mainEntries as [key, attr]}
		{@render renderField(key, attr)}
	{/each}

	{#if seoEntries.length > 0}
		<div class="overflow-hidden rounded-xl border border-slate-800/70 bg-[#0b0e14]/40">
			<button
				type="button"
				onclick={() => (seoExpanded = !seoExpanded)}
				class="flex w-full cursor-pointer items-center justify-between px-4 py-3 text-left text-xs font-semibold text-slate-300 transition hover:bg-slate-800/35"
			>
				<span class="flex items-center gap-2">
					<span class="text-[10px] text-slate-400 transition-transform {seoExpanded ? 'rotate-90' : ''}">
						&#9654;
					</span>
					<span>SEO &amp; Advanced Settings</span>
					<span class="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-normal text-slate-400">
						{seoEntries.length}
					</span>
				</span>
				<span class="text-[11px] font-normal text-slate-500">
					{seoExpanded ? 'Hide' : 'Show'}
				</span>
			</button>
			{#if seoExpanded}
				<div class="space-y-3 border-t border-slate-800/70 p-3">
					{#each seoEntries as [key, attr]}
						{@render renderField(key, attr)}
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>
