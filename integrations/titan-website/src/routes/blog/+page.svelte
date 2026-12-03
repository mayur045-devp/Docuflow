<script>
	import BlogListing from '$lib/components/BlogListing.svelte';
	let { data } = $props();
</script>

{#if !data.cmsAvailable}<p class="feed-error" role="status">
		The published blog feed is temporarily unavailable. Check the website's CMS connection.
	</p>{/if}
<BlogListing articles={data.articles} />

<style>
	.feed-error {
		padding: 1rem;
		background: #fffbeb;
		color: #92400e;
		text-align: center;
	}
</style>
