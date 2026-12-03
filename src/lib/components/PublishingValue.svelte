<script>
	import PublishingValue from './PublishingValue.svelte';
	let {
		value,
		path = '',
		label = '',
		onchange,
		assets = [],
		onupload,
		disabled = false
	} = $props();
	const displayLabel = (key) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ');
	const imageUrl = (input) => {
		const source = typeof input === 'string' ? input : input?.url || '';
		const id = input?.localAsset || (source.startsWith('docimg://') ? source.slice(9) : '');
		return assets.find((asset) => asset.id === id)?.url || input?.url || '';
	};
</script>

<div class="value" id={`edit-${path}`}>
	{#if value && typeof value === 'object' && value.localAsset}
		<img src={imageUrl(value)} alt={label || 'Page image'} />
		<label class="replace"
			>Replace image<input
				type="file"
				accept="image/png,image/jpeg,image/webp,image/gif"
				{disabled}
				onchange={(event) => onupload?.(event.currentTarget.files?.[0], path)}
			/></label
		>
	{:else if value && typeof value === 'object' && value.type === 'image'}
		<img src={imageUrl(value.image)} alt={value.image?.alternativeText || 'Document image'} />
	{:else if Array.isArray(value)}
		{#each value as item, i}
			<PublishingValue
				value={item}
				path={`${path}.${i}`}
				{assets}
				{onupload}
				{disabled}
				{onchange}
			/>
		{/each}
	{:else if value && typeof value === 'object'}
		{#each Object.entries(value) as [key, child]}
			{#if !['type', 'format', 'level', 'bold', 'italic', 'underline', 'strikethrough', 'code', '__component', 'id', 'documentId'].includes(key)}
				<div class:heading={value.type === 'heading'} class:strong={value.bold}>
					<PublishingValue
						value={child}
						path={`${path}.${key}`}
						label={['text', 'children'].includes(key) ? '' : displayLabel(key)}
						{assets}
						{onupload}
						{disabled}
						{onchange}
					/>
				</div>
			{/if}
		{/each}
	{:else if typeof value === 'boolean'}
		<label
			><input
				type="checkbox"
				checked={value}
				{disabled}
				onchange={(event) => onchange(path, event.currentTarget.checked)}
			/>
			{label || 'Enabled'}</label
		>
	{:else}
		{#if label}<label for={`value-${path}`}>{label}</label>{/if}
		<textarea
			id={`value-${path}`}
			aria-label={label || 'Edit text'}
			value={value ?? ''}
			rows={typeof value === 'string' && value.length > 130
				? Math.min(12, Math.ceil(value.length / 90))
				: 1}
			{disabled}
			oninput={(event) =>
				onchange(
					path,
					typeof value === 'number' ? Number(event.currentTarget.value) : event.currentTarget.value
				)}></textarea>
	{/if}
</div>

<style>
	.value {
		min-width: 0;
		margin: 0.3rem 0;
		scroll-margin-top: 7rem;
	}
	.value:target {
		outline: 2px solid #818cf8;
	}
	label {
		display: block;
		font-size: 0.875rem;
		font-weight: 600;
		color: #64748b;
		margin-bottom: 0.25rem;
		text-transform: capitalize;
	}
	textarea {
		display: block;
		width: 100%;
		padding: 0.45rem 0.5rem;
		border: 1px solid transparent;
		border-radius: 0.4rem;
		background: transparent;
		color: inherit;
		font: inherit;
		resize: vertical;
		line-height: 1.65;
		min-height: 2.6rem;
	}
	textarea:hover {
		border-color: #cbd5e1;
		background: #f8fafc;
	}
	textarea:focus {
		outline: 2px solid #818cf8;
		background: #fff;
	}
	textarea:disabled {
		opacity: 0.7;
	}
	img {
		max-height: 24rem;
		max-width: 100%;
		border-radius: 0.7rem;
		object-fit: contain;
		margin: 0.8rem auto;
	}
	.heading {
		font-size: 1.45rem;
		font-weight: 700;
	}
	.strong {
		font-weight: 600;
	}
	.replace {
		color: #4f46e5;
		margin: 0.5rem 0;
	}
	input[type='file'] {
		display: block;
		font-size: 0.875rem;
		margin-top: 0.3rem;
	}
</style>
