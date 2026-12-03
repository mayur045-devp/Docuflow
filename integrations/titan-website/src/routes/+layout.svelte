<script lang="ts">
	import '../app.css';
	import favicon from '$lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';
	import Navbar from '$lib/components/Navbar.svelte';
	import Footer from '$lib/components/Footer.svelte';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<!-- Fonts used by the page: Urbanist (body) + Fjalla One (headings, class font-fjalla) -->
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link
		href="https://fonts.googleapis.com/css2?family=Fjalla+One&family=Urbanist:wght@100..900&display=swap"
		rel="stylesheet"
	/>
	<!-- Remix Icon (ri-arrow-*, ri-mail-line, ri-linkedin-fill ... used in pages) -->
	<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/remixicon@4.2.0/fonts/remixicon.css" />
</svelte:head>

<Navbar />

<main>
	{@render children()}
</main>

<Footer />
