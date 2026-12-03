<script>
	import ContentValue from './ContentValue.svelte';
	let { value, path = '', html = {}, assets = [] } = $props();
	const mediaUrl = (item) =>
		assets.find((asset) => asset.id === (item?.localAsset || item?.url?.replace('docimg://', '')))
			?.url ||
		item?.url ||
		'';
	const safeLink = (url) =>
		typeof url === 'string' && /^(https?:\/\/|\/(?!\/)|#)/i.test(url) ? url : '#';
</script>

{#if value == null}

{:else if value?.localAsset}<img
		src={mediaUrl(value)}
		alt="Page image"
		data-docuflow-field={path}
	/>
{:else if value?.type === 'image'}<img
		src={mediaUrl(value.image)}
		alt={value.image?.alternativeText || ''}
		data-docuflow-field={path}
	/>
{:else if Array.isArray(value)}
	{#each value as item, i}<ContentValue value={item} path={`${path}.${i}`} {html} {assets} />{/each}
{:else if typeof value === 'object'}
	{#if value.name && value.link}<a href={safeLink(value.link)} data-docuflow-field={`${path}.name`}
			>{value.name}</a
		>
	{:else if value.type === 'heading'}<h2>
			<ContentValue value={value.children} path={`${path}.children`} {html} {assets} />
		</h2>
	{:else if value.type === 'paragraph'}<p>
			<ContentValue value={value.children} path={`${path}.children`} {html} {assets} />
		</p>
	{:else if value.type === 'list'}<ul>
			<ContentValue value={value.children} path={`${path}.children`} {html} {assets} />
		</ul>
	{:else if value.type === 'list-item'}<li>
			<ContentValue value={value.children} path={`${path}.children`} {html} {assets} />
		</li>
	{:else if value.type === 'text'}<span
			data-docuflow-field={`${path}.text`}
			class:bold={value.bold}
			class:italic={value.italic}>{value.text}</span
		>
	{:else if value.url && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(value.url)}<img
			src={value.url}
			alt={value.alternativeText || ''}
			data-docuflow-field={path}
		/>
	{:else}{#each Object.entries(value) as [key, child]}{#if !['id', 'documentId', '__component', 'type', 'format', 'level', 'url', 'createdAt', 'updatedAt', 'publishedAt'].includes(key)}{#if key === 'title'}<h2
						data-docuflow-field={`${path}.${key}`}
					>
						{child}
					</h2>{:else}<div>
						<ContentValue value={child} path={`${path}.${key}`} {html} {assets} />
					</div>{/if}{/if}{/each}{/if}
{:else if html[path]}<div data-docuflow-field={path}>{@html html[path]}</div>
{:else}<span data-docuflow-field={path}>{String(value)}</span>{/if}

<style>
	h2 {
		font-size: 1.8rem;
		font-weight: 750;
		line-height: 1.3;
		margin: 2rem 0 1rem;
	}
	p {
		margin: 1rem 0;
		line-height: 1.85;
	}
	ul {
		list-style: disc;
		padding-left: 1.5rem;
	}
	li {
		margin: 0.5rem 0;
	}
	img {
		max-width: 100%;
		max-height: 32rem;
		object-fit: contain;
		border-radius: 0.8rem;
		margin: 1.5rem 0;
	}
	.bold {
		font-weight: 700;
	}
	.italic {
		font-style: italic;
	}
	div {
		line-height: 1.85;
	}
	div :global(p) {
		margin: 1rem 0;
	}
	div :global(h2) {
		font-size: 1.8rem;
		font-weight: 700;
		margin: 2rem 0 1rem;
	}
	[data-docuflow-field]:hover {
		outline: 1px dashed #0051ff55;
		outline-offset: 3px;
	}
</style>
