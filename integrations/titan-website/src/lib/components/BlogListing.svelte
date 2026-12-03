<script>
	let { articles = [], preview = false, notice = '' } = $props();
	let category = $state('All');
	let currentPage = $state(1);
	const categories = $derived([
		'All',
		...new Set(articles.flatMap((item) => item.categories || []))
	]);
	const filtered = $derived(
		articles.filter((item) => category === 'All' || item.categories?.includes(category))
	);
	const pageCount = $derived(Math.max(1, Math.ceil(filtered.length / 9)));
	const selectedPage = $derived(Math.min(currentPage, pageCount));
	const visible = $derived(filtered.slice((selectedPage - 1) * 9, selectedPage * 9));
	function chooseCategory(value) {
		category = value;
		currentPage = 1;
	}
	function choosePage(value) {
		currentPage = value;
		document.getElementById('blog-cards')?.scrollIntoView({ block: 'start', behavior: 'instant' });
	}
</script>

<svelte:head><title>All Blogs | TITAN{preview ? ' · Preview' : ''}</title></svelte:head>
<section id="blog-section-preview" class="blog-listing" aria-label="Blog listing">
	<div class="container">
		{#if preview}<aside class="preview-notice" role="status">
				<p>
					<strong>Blog listing preview</strong> · Reference:
					<a href="https://testlifecycle.com/blog" target="_blank" rel="noreferrer"
						>testlifecycle.com/blog</a
					>
				</p>
				<p>
					{notice} This local layout follows the public page; the production frontend is not connected.
				</p>
			</aside>{/if}
		<h1>All Blogs</h1>
		<div class="categories" aria-label="Blog categories">
			<span>Categories :</span>
			{#each categories as name}<button
					type="button"
					class:selected={category === name}
					aria-pressed={category === name}
					onclick={() => chooseCategory(name)}>{name}</button
				>{/each}
		</div>
		<div id="blog-cards" class="grid">
			{#each visible as item}
				<article data-preview-card={item.preview ? 'true' : undefined}>
					{#if item.sample}<img class="cover" src={item.img} alt={item.alt} />
					{:else}<a class="cover-link" href={item.readMoreHref} aria-label={`Open ${item.title}`}
							><img
								class="cover"
								src={item.img}
								alt={item.alt}
								data-docuflow-field={item.preview ? item.imageField : undefined}
							/></a
						>{/if}
					<div class="card-content">
						<div class="byline">
							<img src="/titan-mark.svg" alt="" />
							<div>
								<p>TITAN</p>
								<p data-docuflow-field={item.preview ? item.dateField : undefined}>
									{item.date || (item.preview ? 'Publication date not set' : '')}
								</p>
							</div>
						</div>
						<h2>
							{#if item.sample}{item.title}{:else}<a
									href={item.readMoreHref}
									data-docuflow-field={item.preview ? item.titleField : undefined}>{item.title}</a
								>{/if}
						</h2>
						<p class="excerpt" data-docuflow-field={item.preview ? item.excerptField : undefined}>
							{item.excerpt}
						</p>
						{#if item.preview}<a class="open-preview" href={item.readMoreHref}
								>Open blog preview →</a
							>{/if}
					</div>
				</article>
			{:else}<p class="empty">No blogs in this category.</p>{/each}
		</div>
		<nav class="pagination" aria-label="Blog pages">
			<button
				type="button"
				disabled={selectedPage === 1}
				onclick={() => choosePage(selectedPage - 1)}>Previous</button
			>
			<div class="page-numbers">
				{#each Array.from({ length: pageCount }, (_, index) => index + 1) as number}<button
						type="button"
						aria-label={`Page ${number}`}
						aria-current={selectedPage === number ? 'page' : undefined}
						class:current={selectedPage === number}
						onclick={() => choosePage(number)}>{number}</button
					>{/each}
			</div>
			<button
				type="button"
				disabled={selectedPage === pageCount}
				onclick={() => choosePage(selectedPage + 1)}>Next</button
			>
		</nav>
	</div>
</section>

<style>
	.blog-listing {
		background: white;
		color: #0b315f;
		font-family: Urbanist, Arial, sans-serif;
		padding: 1rem 1rem 0;
		scroll-margin-top: 80px;
	}
	.container {
		max-width: 1280px;
		margin: auto;
	}
	h1 {
		margin: 3.75rem 0 2.5rem;
		border-left: 6px solid #3b82f6;
		padding: 1rem;
		font-size: 1.875rem;
		font-weight: 700;
		line-height: 1.2;
		text-shadow: 0 2px 3px #0002;
	}
	.categories {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 1rem;
		font-size: 0.875rem;
	}
	.categories span {
		margin-right: 1rem;
		font-weight: 600;
	}
	.categories button {
		border: 1px solid #3b82f6;
		border-radius: 999px;
		padding: 0.5rem 1rem;
		font-size: 0.75rem;
		text-transform: uppercase;
		color: #3b82f6;
		cursor: pointer;
	}
	.categories button.selected {
		background: #3b82f6;
		color: white;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		align-items: stretch;
		gap: 2.5rem;
		padding: 3.5rem 0 2.5rem;
		scroll-margin-top: 90px;
	}
	article {
		scroll-margin-top: 90px;
		border: 1px solid #dedede;
		box-shadow: 0 1px 2px #0001;
		border-radius: 0.75rem;
		overflow: hidden;
		display: flex;
		flex-direction: column;
	}
	.cover-link {
		display: block;
	}
	.cover {
		width: 100%;
		aspect-ratio: 760 / 428;
		object-fit: cover;
		border-bottom: 1px solid #dedede;
		background: #e2e8f0;
	}
	.card-content {
		padding: 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		flex: 1;
	}
	.byline {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-left: -1rem;
		font-size: 0.75rem;
		min-height: 48px;
	}
	.byline img {
		width: 48px;
		height: 48px;
		object-fit: contain;
		padding: 0.5rem;
	}
	h2 {
		font-size: 1rem;
		line-height: 1.5;
		font-weight: 700;
	}
	h2 a:hover {
		color: #3b82f6;
	}
	.excerpt {
		font-size: 0.875rem;
		line-height: 1.5;
		display: -webkit-box;
		-webkit-line-clamp: 4;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.open-preview {
		color: #2563eb;
		font-size: 0.8rem;
		text-decoration: underline;
		margin-top: auto;
		padding-top: 0.5rem;
	}
	.pagination {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 1rem;
		padding: 5rem 0;
		color: #111827;
	}
	.pagination button {
		font-size: 0.75rem;
		padding: 0.75rem 1rem;
		border-radius: 0.5rem;
		text-transform: uppercase;
		cursor: pointer;
	}
	.pagination button:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.pagination button.current {
		background: #111827;
		color: white;
	}
	.page-numbers {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.preview-notice {
		background: #eff6ff;
		border: 1px solid #bfdbfe;
		border-radius: 0.5rem;
		color: #1e40af;
		padding: 1rem;
		font:
			0.875rem/1.5 system-ui,
			sans-serif;
		margin-top: 1rem;
	}
	.preview-notice a {
		text-decoration: underline;
	}
	.empty {
		grid-column: 1 / -1;
		padding: 3rem 0;
	}
	[data-docuflow-field]:hover {
		outline: 2px dashed #3b82f6;
		outline-offset: 3px;
		cursor: pointer;
	}
	@media (max-width: 1023px) {
		.grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@media (max-width: 767px) {
		.grid {
			grid-template-columns: 1fr;
			gap: 2rem;
			padding-top: 2.5rem;
		}
		h1 {
			margin-top: 2.5rem;
			font-size: 1.3rem;
		}
		.categories {
			gap: 0.6rem;
		}
		.pagination {
			gap: 0.25rem;
			padding: 3rem 0;
		}
		.pagination button {
			padding: 0.65rem;
		}
	}
</style>
