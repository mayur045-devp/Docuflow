<script>
	import PublishingFields from './PublishingFields.svelte';
	import PublishingValue from './PublishingValue.svelte';
	import PublishingRichText from './PublishingRichText.svelte';
	let { schema, value, prefix = '', onchange, assets = [], onupload, disabled = false } = $props();
	const label = (key) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ');
</script>

{#each Object.entries(schema?.attributes || {}) as [key, attr]}
	{#if !attr.manualOnly}
		{@const path = `${prefix}${key}`}
		<section
			id={`edit-${path}`}
			class:title={['title', 'headline', 'eventName'].includes(key)}
			class:metadata={['seo', 'slug', 'date', 'categoryname', 'Time'].includes(key)}
		>
			<h3>{label(key)}{attr.required ? ' *' : ''}</h3>
			{#if attr.type === 'component' || attr.type === 'dynamiczone'}
				{#if attr.repeatable || attr.type === 'dynamiczone'}
					{#each value?.[key] || [] as item, i}
						<div class="section-item">
							<PublishingFields
								schema={attr.type === 'dynamiczone'
									? attr.schemas?.[item.__component]
									: attr.schema}
								value={item}
								prefix={`${path}.${i}.`}
								{onchange}
								{assets}
								{onupload}
								{disabled}
							/>
							<button
								type="button"
								{disabled}
								onclick={() =>
									onchange(
										path,
										value[key].filter((_, index) => index !== i)
									)}>Remove section</button
							>
						</div>
					{/each}
					{#if attr.type === 'component'}<button
							type="button"
							{disabled}
							onclick={() => onchange(path, [...(value?.[key] || []), {}])}>Add section</button
						>{/if}
				{:else}
					<PublishingFields
						schema={attr.schema}
						value={value?.[key] || {}}
						prefix={`${path}.`}
						{onchange}
						{assets}
						{onupload}
						{disabled}
					/>
				{/if}
			{:else if attr.type === 'media'}
				<PublishingValue value={value?.[key]} {path} {assets} {onchange} {onupload} {disabled} />
				{#if !value?.[key]?.localAsset}<label class="upload"
						>Choose image<input
							type="file"
							accept="image/png,image/jpeg,image/webp,image/gif"
							{disabled}
							onchange={(event) => onupload?.(event.currentTarget.files?.[0], path, attr.multiple)}
						/></label
					>{/if}
			{:else if attr.type === 'richtext' || (attr.type === 'text' && /<[a-z]/i.test(value?.[key] || ''))}
				<PublishingRichText value={value?.[key] || ''} {path} {onchange} {assets} {disabled} />
			{:else if attr.type === 'enumeration'}
				<select
					aria-label={label(key)}
					value={value?.[key] || ''}
					{disabled}
					onchange={(event) => onchange(path, event.currentTarget.value)}
					><option value="">Choose…</option>{#each attr.enum || [] as option}<option value={option}
							>{option}</option
						>{/each}</select
				>
			{:else if attr.type === 'date'}
				<input
					aria-label={label(key)}
					type="date"
					value={value?.[key] || ''}
					{disabled}
					onchange={(event) => onchange(path, event.currentTarget.value)}
				/>
			{:else}
				<PublishingValue value={value?.[key]} {path} {assets} {onchange} {onupload} {disabled} />
			{/if}
		</section>
	{/if}
{/each}

<style>
	section {
		padding: 1rem 0;
		border-bottom: 1px solid #e2e8f0;
		scroll-margin-top: 7rem;
	}
	h3 {
		text-transform: capitalize;
		font-size: 0.875rem;
		font-weight: 600;
		color: #64748b;
		margin: 0 0 0.5rem;
	}
	.title {
		font-size: 2.1rem;
		line-height: 1.2;
		font-weight: 750;
	}
	.metadata {
		background: #f8fafc;
		padding: 1rem;
		border-radius: 0.7rem;
		margin-top: 0.6rem;
	}
	.section-item {
		border-left: 2px solid #e2e8f0;
		padding-left: 1rem;
		margin: 0.7rem 0;
	}
	button {
		font-size: 0.875rem;
		color: #4f46e5;
		padding: 0.4rem 0.6rem;
		border: 1px solid #c7d2fe;
		border-radius: 0.4rem;
		margin-top: 0.4rem;
	}
	.upload {
		font-size: 0.875rem;
		color: #4f46e5;
		display: block;
	}
	input,
	select {
		max-width: 100%;
		font-size: 1rem;
		padding: 0.5rem;
		border: 1px solid #cbd5e1;
		border-radius: 0.4rem;
	}
	input[type='file'] {
		display: block;
		margin-top: 0.4rem;
	}
</style>
