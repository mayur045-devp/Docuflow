<script>
	import ContentValue from './ContentValue.svelte';
	let { data } = $props();
	const title = $derived(
		data.payload.title || data.payload.headline || data.payload.eventName || 'Article'
	);
</script>

<svelte:head><title>{title} · TITAN</title></svelte:head>
<div class="content-page">
	<div class="hero">
		<div class="inner">
			<p class="eyebrow">TITAN / {data.contentTypeDisplayName || 'INSIGHTS'}</p>
			<h1 data-docuflow-field="title">{title}</h1>
			{#if data.payload.description}<p class="description" data-docuflow-field="description">
					{data.payload.description}
				</p>{/if}
		</div>
	</div>
	<article>
		{#if data.preview}<div class="preview-banner">
				Website preview · click marked content to edit in DocuFlow. <a
					href={`${data.editorUrl}/smart-publishing?page=${data.id}`}
					target="_blank"
					rel="noreferrer">Open editor</a
				>
			</div>{/if}
		{#each Object.entries(data.payload) as [key, value]}{#if !['title', 'headline', 'eventName', 'description', 'slug', 'seo', 'date', 'Time', 'categoryname'].includes(key)}<section
				>
					<ContentValue {value} path={key} html={data.html || {}} assets={data.assets || []} />
				</section>{/if}{/each}
	</article>
</div>

<style>
	.content-page {
		background: #fff;
		color: #17233e;
		font-family: Urbanist, Inter, sans-serif;
	}
	.hero {
		background: #eaf1ff;
		padding: 5rem 1.5rem 4rem;
	}
	.inner,
	article {
		max-width: 1080px;
		margin: auto;
	}
	.eyebrow {
		font-size: 0.875rem;
		letter-spacing: 0.12em;
		font-weight: 750;
		color: #0051ff;
		text-transform: uppercase;
	}
	h1 {
		font-size: clamp(2.2rem, 5vw, 4rem);
		font-weight: 800;
		line-height: 1.1;
		letter-spacing: -0.03em;
		max-width: 1000px;
		margin: 1.5rem 0;
	}
	.description {
		font-size: 1.3rem;
		line-height: 1.6;
		max-width: 800px;
		color: #475569;
	}
	article {
		padding: 3rem 1.5rem 5rem;
		font-size: 1.1rem;
	}
	section {
		margin: 1rem 0;
	}
	.preview-banner {
		background: #eef2ff;
		border: 1px solid #c7d2fe;
		padding: 1rem;
		border-radius: 0.5rem;
		font-size: 0.9rem;
		color: #3730a3;
		margin-bottom: 2rem;
	}
	.preview-banner a {
		font-weight: 700;
		text-decoration: underline;
		margin-left: 0.5rem;
	}
</style>
