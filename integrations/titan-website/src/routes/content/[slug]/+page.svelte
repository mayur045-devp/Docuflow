<script>
	import ContentPage from '$lib/components/ContentPage.svelte';
	import BlogArticle from '$lib/components/BlogArticle.svelte';
	let { data } = $props();
</script>

{#if /blog/.test(data.contentTypeUid || '')}<BlogArticle {data} />{:else}<ContentPage {data} />{/if}
