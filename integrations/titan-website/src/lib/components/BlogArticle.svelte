<script>
	import ContentValue from './ContentValue.svelte';
	import { resourceCard } from '$lib/resource-card.js';
	let { data } = $props();
	const card = $derived(resourceCard(data.payload, { assets: data.assets || [] }));
	const authorKey = $derived(data.payload.AuthorData ? 'AuthorData' : 'authorData');
	const author = $derived(data.payload[authorKey] || {});
	const readingField = $derived(data.payload.Time ? 'Time' : 'readingTime');
	const sections = $derived(Array.isArray(data.payload.contentNew) ? data.payload.contentNew : []);
	const omitted = new Set([
		'title',
		'headline',
		'eventName',
		'description',
		'summary',
		'excerpt',
		'slug',
		'seo',
		'date',
		'Time',
		'readingTime',
		'categoryname',
		'category',
		'categories',
		'coverImage',
		'featuredImage',
		'bannerImage',
		'thumbnail',
		'image',
		'cover',
		'AuthorData',
		'authorData',
		'content',
		'contentNew'
	]);
</script>

<svelte:head><title>{card.title} | TITAN</title></svelte:head>
<div class="blog-article">
	{#if data.preview}<aside class="preview-banner" role="status">
			Local blog preview based on testlifecycle.com · Click marked content to edit in DocuFlow. <a
				href={data.sectionLink}>Back to blog listing preview</a
			>
		</aside>{/if}
	<nav class="breadcrumbs" aria-label="Breadcrumb">
		<a href="/try3">Home</a><span>›</span><a href={data.preview ? data.sectionLink : '/blog'}
			>Blog</a
		><span>›</span><span>{card.title}</span>
	</nav>
	<h1 class="mobile-title" data-docuflow-field={card.titleField}>{card.title}</h1>
	{#if data.payload[card.imageField]}<img
			class="cover"
			src={card.img}
			alt={card.alt}
			data-docuflow-field={card.imageField}
		/>{/if}
	<div class="article-grid">
		<aside class="sidebar">
			{#if author.AuthorName || author.name}<div>
					<p class="label">Author</p>
					<p
						class="author"
						data-docuflow-field={`${authorKey}.${author.AuthorName ? 'AuthorName' : 'name'}`}
					>
						{author.AuthorName || author.name}
					</p>
					{#if author.Authordesignation}<p
							class="designation"
							data-docuflow-field={`${authorKey}.Authordesignation`}
						>
							{author.Authordesignation}
						</p>{/if}
				</div>{/if}
			{#if data.payload[readingField]}<div>
					<p class="label">Reading Time</p>
					<p class="reading" data-docuflow-field={readingField}>{data.payload[readingField]}</p>
				</div>{/if}
			{#if sections.some((section) => section.title)}<nav aria-label="Table of contents">
					<p class="label">Table of Content</p>
					<ul>
						{#each sections as section, index}{#if section.title}<li>
									<a href={`#blog-section-${index}`}>{section.title}</a>
								</li>{/if}{/each}
					</ul>
				</nav>{/if}
		</aside>
		<article>
			<h1 class="desktop-title" data-docuflow-field={card.titleField}>{card.title}</h1>
			{#if data.payload.content}<ContentValue
					value={data.payload.content}
					path="content"
					html={data.html || {}}
					assets={data.assets || []}
				/>{:else if data.payload.description}<p
					class="description"
					data-docuflow-field="description"
				>
					{card.excerpt}
				</p>{/if}
			{#each sections as section, index}<section id={`blog-section-${index}`}>
					<ContentValue
						value={section}
						path={`contentNew.${index}`}
						html={data.html || {}}
						assets={data.assets || []}
					/>
				</section>{/each}
			{#each Object.entries(data.payload) as [key, value]}{#if !omitted.has(key)}<section>
						<ContentValue {value} path={key} html={data.html || {}} assets={data.assets || []} />
					</section>{/if}{/each}
		</article>
	</div>
</div>

<style>
	.blog-article {
		background: white;
		color: #111827;
		font-family: Urbanist, Arial, sans-serif;
		max-width: 1200px;
		margin: auto;
		padding: 2rem 1rem 5rem;
	}
	:global(main:has(.blog-article)) {
		background: white;
	}
	.breadcrumbs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		font-size: 0.875rem;
		padding: 1.5rem 0.25rem;
		color: #374151;
	}
	a:hover {
		color: #2563eb;
		text-decoration: underline;
	}
	.cover {
		display: block;
		width: 100%;
		border-radius: 0.5rem;
		margin-bottom: 2rem;
	}
	.article-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 3fr);
		gap: 5rem;
	}
	.sidebar {
		position: sticky;
		top: 6rem;
		align-self: start;
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
		font-size: 0.875rem;
		color: #292c32;
	}
	.label {
		font-size: 1.1rem;
		margin-bottom: 0.5rem;
		color: #7c7d80;
	}
	.author,
	.reading {
		font-size: 1.125rem;
		font-weight: 600;
	}
	.designation {
		color: #7c7d80;
	}
	.sidebar ul {
		padding-left: 1.25rem;
		list-style: disc;
	}
	.sidebar li {
		margin: 0.5rem 0;
	}
	article {
		min-width: 0;
		font-size: 1rem;
		line-height: 1.75;
	}
	h1 {
		font-size: 2.25rem;
		line-height: 1.15;
		font-weight: 700;
		margin-bottom: 1.5rem;
	}
	.mobile-title {
		display: none;
	}
	section {
		scroll-margin-top: 6rem;
		margin-top: 2rem;
	}
	.preview-banner {
		padding: 1rem;
		color: #1e40af;
		background: #eff6ff;
		border: 1px solid #bfdbfe;
		font:
			0.875rem/1.5 system-ui,
			sans-serif;
		border-radius: 0.5rem;
	}
	.preview-banner a {
		text-decoration: underline;
		display: inline-block;
		margin-left: 0.5rem;
	}
	[data-docuflow-field]:hover {
		outline: 2px dashed #3b82f6;
		outline-offset: 3px;
		cursor: pointer;
	}
	@media (max-width: 1023px) {
		.mobile-title {
			display: block;
		}
		.desktop-title {
			display: none;
		}
		h1 {
			font-size: 1.875rem;
		}
		.article-grid {
			gap: 2rem;
		}
	}
	@media (max-width: 767px) {
		.article-grid {
			grid-template-columns: 1fr;
			gap: 1.5rem;
		}
		.sidebar {
			position: static;
		}
		.sidebar nav {
			display: none;
		}
		.cover {
			margin-top: 1rem;
		}
	}
</style>
