<script>
	import { onMount, tick } from 'svelte';
	import ContentPage from '$lib/components/ContentPage.svelte';
	import { previewHtml } from '$lib/preview-html.js';
	import BlogListing from '$lib/components/BlogListing.svelte';
	import BlogArticle from '$lib/components/BlogArticle.svelte';
	import { resourceCard, insertPreviewCard } from '$lib/resource-card.js';
	import { blogSamples } from '$lib/blog-samples.js';
	let { data } = $props();
	let livePayload = $state(null);
	let liveHtml = $state({});
	const previewData = $derived(
		livePayload ? { ...data, payload: livePayload, html: liveHtml } : data
	);
	const cards = $derived(
		insertPreviewCard(
			resourceCard(previewData.payload, {
				assets: data.assets || [],
				href: data.articleLink,
				preview: true,
				category: data.contentTypeDisplayName || 'Blog'
			}),
			data.neighborsAvailable ? data.neighbors : blogSamples,
			previewData.payload.slug,
			Infinity
		)
	);
	function focusSection() {
		if (data.view === 'section') {
			const target = document.querySelector('[data-preview-card="true"]') || document.getElementById('blog-section-preview');
			target?.scrollIntoView({ block: 'start', behavior: 'instant' });
		}
	}
	$effect(() => {
		if (window.parent !== window)
			window.parent.postMessage(
				{ type: 'docuflow:ready', view: data.view },
				new URL(data.editorUrl).origin
			);
	});
	onMount(() => {
		tick().then(focusSection);
		const update = (event) => {
			liveHtml = previewHtml(event.detail, data.assets || []);
			livePayload = event.detail;
		};
		window.addEventListener('docuflow:preview-content', update);
		const script = document.createElement('script');
		script.src = '/docuflow-preview.js';
		script.dataset.editorOrigin = new URL(data.editorUrl).origin;
		script.dataset.previewView = data.view;
		script.dataset.renderMode = 'events';
		document.head.appendChild(script);
		return () => {
			script.remove();
			window.removeEventListener('docuflow:preview-content', update);
		};
	});
</script>

<svelte:window onresize={focusSection} />

{#if data.view === 'section'}
	<BlogListing
		articles={cards}
		preview={true}
		notice={`Your draft appears first. ${data.neighborsAvailable ? 'Other cards come from the connected Strapi published feed.' : 'Neighboring cards are fictional samples because the CMS feed is unavailable.'} Click the draft title, excerpt or cover to edit. Open blog preview shows the full article.`}
	/>
{:else if /blog/.test(data.contentTypeUid || '')}
	<BlogArticle data={previewData} />
{:else}
	<ContentPage data={previewData} />
{/if}
