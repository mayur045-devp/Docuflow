<script>
	import './layout.css';
	import { page } from '$app/state';

	let { data, children } = $props();

	let currentPath = $derived(page.url.pathname);
	let isLoginPage = $derived(currentPath === '/login');
	let mobileMenuOpen = $state(false);

	function closeMobileMenu() {
		mobileMenuOpen = false;
	}
</script>

<svelte:head>
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link
		href="https://fonts.googleapis.com/css2?family=Outfit:wght@500;600;700&family=Inter:wght@400;500;600&display=swap"
		rel="stylesheet"
	/>
</svelte:head>

<div
	class="relative isolate flex min-h-screen flex-col overflow-x-clip bg-[linear-gradient(165deg,#d8e2ea_0%,#eef3f7_38%,#dde6ee_72%,#cdd8e2_100%)] font-['Inter',ui-sans-serif,system-ui,sans-serif] text-slate-900 selection:bg-blue-600 selection:text-white"
>
	<!-- Sculpted pearl-white & cool-mist wave gradient backdrop -->
	<div aria-hidden="true" class="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
		<div
			class="absolute inset-0 bg-[radial-gradient(85%_60%_at_75%_18%,rgba(255,255,255,0.92),transparent_65%),radial-gradient(70%_55%_at_18%_28%,rgba(255,255,255,0.75),transparent_62%),radial-gradient(90%_65%_at_50%_95%,rgba(165,184,200,0.45),transparent_70%)]"
		></div>
		<svg
			class="absolute inset-0 h-full w-full opacity-95"
			viewBox="0 0 1440 900"
			preserveAspectRatio="xMidYMid slice"
			fill="none"
		>
			<defs>
				<linearGradient id="df-wave-1" x1="0%" y1="0%" x2="100%" y2="100%">
					<stop offset="0%" stop-color="#ffffff" stop-opacity="0.92" />
					<stop offset="48%" stop-color="#e5edf3" stop-opacity="0.72" />
					<stop offset="100%" stop-color="#b9c8d6" stop-opacity="0.6" />
				</linearGradient>
				<linearGradient id="df-wave-2" x1="100%" y1="0%" x2="0%" y2="100%">
					<stop offset="0%" stop-color="#ffffff" stop-opacity="0.96" />
					<stop offset="55%" stop-color="#dce6ee" stop-opacity="0.78" />
					<stop offset="100%" stop-color="#aabac8" stop-opacity="0.68" />
				</linearGradient>
				<linearGradient id="df-wave-3" x1="15%" y1="0%" x2="85%" y2="100%">
					<stop offset="0%" stop-color="#ffffff" stop-opacity="0.95" />
					<stop offset="50%" stop-color="#e9eff4" stop-opacity="0.82" />
					<stop offset="100%" stop-color="#b4c4d2" stop-opacity="0.78" />
				</linearGradient>
				<filter id="df-wave-soft" x="-10%" y="-10%" width="120%" height="120%">
					<feGaussianBlur stdDeviation="14" />
				</filter>
			</defs>
			<!-- Back sweeping silk ridge -->
			<path
				d="M-80,260 C180,140 380,110 620,210 C860,310 1080,120 1520,230 L1520,960 L-80,960 Z"
				fill="url(#df-wave-1)"
				filter="url(#df-wave-soft)"
			/>
			<!-- Mid sculpted fold -->
			<path
				d="M-80,380 C160,330 280,580 560,520 C840,460 920,160 1240,210 C1380,232 1460,310 1520,340 L1520,960 L-80,960 Z"
				fill="url(#df-wave-2)"
			/>
			<!-- Specular ridge highlight -->
			<path
				d="M-60,395 C175,345 290,590 565,530 C845,470 925,172 1242,222 C1375,244 1460,315 1520,345"
				stroke="#ffffff"
				stroke-opacity="0.85"
				stroke-width="3"
			/>
			<!-- Foreground gentle curve -->
			<path
				d="M-80,500 C210,590 320,820 690,740 C1010,670 1160,470 1520,560 L1520,960 L-80,960 Z"
				fill="url(#df-wave-3)"
			/>
			<path
				d="M-80,500 C210,590 320,820 690,740 C1010,670 1160,470 1520,560"
				stroke="#ffffff"
				stroke-opacity="0.75"
				stroke-width="2.5"
			/>
		</svg>
	</div>

	{#if !isLoginPage}
		<!-- Header / Nav (Seamless with page background, minimal underline links) -->
		<header class="sticky top-0 z-30 shrink-0 bg-transparent backdrop-blur-md">
			<div
				class="mx-auto flex h-16 max-w-[1860px] items-center justify-between gap-4 px-4 sm:px-8 lg:grid lg:grid-cols-[1fr_auto_1fr]"
			>
				<!-- Brand (left) -->
				<a
					href="/"
					onclick={closeMobileMenu}
					class="group flex shrink-0 items-center gap-2.5 justify-self-start rounded-xl py-1 pr-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600"
				>
					<div
						class="flex h-8 w-8 items-center justify-center rounded-xl bg-[image:linear-gradient(135deg,#3b82f6,#1d4ed8)] shadow-[0_4px_12px_-3px_rgba(37,99,235,0.45)] transition duration-200 group-hover:scale-105"
					>
						<svg class="h-4 w-4 text-white" viewBox="0 0 24 24" fill="currentColor">
							<path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" />
						</svg>
					</div>
					<span
						class="font-['Outfit','Inter',sans-serif] text-[19px] font-bold tracking-tight text-slate-900"
					>
						DocuFlow
					</span>
				</a>

				<!-- Primary Navigation (center, seamless flat links with active blue underline) -->
				<nav
					aria-label="Main navigation"
					class="hidden items-center gap-7 text-[13.5px] font-medium md:flex"
				>
					<a
						href="/"
						aria-current={currentPath === '/' ? 'page' : undefined}
						class="relative inline-flex items-center gap-1.5 py-2 whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-blue-600
							{currentPath === '/'
							? 'font-semibold text-blue-600'
							: 'text-slate-600 hover:text-slate-900'}"
					>
						<span>New Import</span>
						{#if currentPath === '/'}
							<span class="absolute right-0 -bottom-0.5 left-0 h-[2px] rounded-full bg-blue-600"></span>
						{/if}
					</a>
					<a
						href="/history"
						aria-current={currentPath.startsWith('/history') ? 'page' : undefined}
						class="relative inline-flex items-center gap-1.5 py-2 whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-blue-600
							{currentPath.startsWith('/history')
							? 'font-semibold text-blue-600'
							: 'text-slate-600 hover:text-slate-900'}"
					>
						<span>History</span>
						{#if currentPath.startsWith('/history')}
							<span class="absolute right-0 -bottom-0.5 left-0 h-[2px] rounded-full bg-blue-600"></span>
						{/if}
					</a>
					<a
						href="/content-manager"
						aria-current={currentPath.startsWith('/content-manager') ? 'page' : undefined}
						class="relative inline-flex items-center gap-1.5 py-2 whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-blue-600
							{currentPath.startsWith('/content-manager')
							? 'font-semibold text-blue-600'
							: 'text-slate-600 hover:text-slate-900'}"
					>
						<span>Content Manager</span>
						{#if currentPath.startsWith('/content-manager')}
							<span class="absolute right-0 -bottom-0.5 left-0 h-[2px] rounded-full bg-blue-600"></span>
						{/if}
					</a>
					<a
						href="/settings"
						aria-current={currentPath.startsWith('/settings') ? 'page' : undefined}
						class="relative inline-flex items-center gap-1.5 py-2 whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-blue-600
							{currentPath.startsWith('/settings')
							? 'font-semibold text-blue-600'
							: 'text-slate-600 hover:text-slate-900'}"
					>
						<span>Settings</span>
						{#if currentPath.startsWith('/settings')}
							<span class="absolute right-0 -bottom-0.5 left-0 h-[2px] rounded-full bg-blue-600"></span>
						{/if}
					</a>
				</nav>

				<!-- Right: Strapi connection + role/account + mobile menu button -->
				<div class="flex shrink-0 items-center gap-2.5 justify-self-end text-xs">
					{#if data?.strapiUrl}
						<div
							class="hidden items-center gap-1.5 rounded-full bg-white/60 px-3 py-1.5 text-[11px] ring-1 ring-slate-200/70 xl:flex"
							title={`Connected to ${data.strapiUrl}`}
						>
							<span class="relative flex h-2 w-2 shrink-0">
								<span
									class="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75"
								></span>
								<span class="relative inline-flex h-2 w-2 rounded-full bg-emerald-500"></span>
							</span>
							<span class="text-slate-500">Strapi:</span>
							<span class="max-w-[140px] truncate font-mono font-medium text-slate-700">
								{data.strapiUrl.replace(/^https?:\/\//, '')}
							</span>
						</div>
					{/if}

					<div
						class="flex items-center overflow-hidden rounded-full bg-white/70 ring-1 ring-slate-200/80"
					>
						<span class="hidden px-3 py-1.5 text-[11px] font-medium text-slate-600 xl:inline">
							{data?.session?.role === 'super_admin' ? 'Super admin' : 'Marketing'}
						</span>
						<span class="hidden h-3.5 w-px bg-slate-200 xl:inline-block"></span>
						<form method="POST" action="/login?/switchAccount" class="flex">
							<button
								type="submit"
								name="account"
								value={data?.session?.role === 'super_admin' ? 'marketing' : 'super_admin'}
								class="cursor-pointer px-3.5 py-1.5 text-[11px] font-semibold whitespace-nowrap text-blue-600 transition hover:bg-blue-50/70 hover:text-blue-700"
							>
								<span class="sm:hidden">Switch account</span><span class="hidden sm:inline"
									>{data?.session?.role === 'super_admin'
										? 'Switch to user'
										: 'Switch to admin'}</span
								>
							</button>
						</form>
					</div>

					<!-- Mobile menu button -->
					<button
						type="button"
						aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
						aria-expanded={mobileMenuOpen}
						aria-controls="mobile-nav-drawer"
						class="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/75 text-slate-700 ring-1 ring-slate-200/80 transition hover:bg-white hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 md:hidden"
						onclick={() => (mobileMenuOpen = !mobileMenuOpen)}
					>
						{#if mobileMenuOpen}
							<svg
								class="h-5 w-5"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								stroke-width="2"
							>
								<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
							</svg>
						{:else}
							<svg
								class="h-5 w-5"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								stroke-width="2"
							>
								<path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16" />
							</svg>
						{/if}
					</button>
				</div>
			</div>

			<!-- Mobile Navigation Panel -->
			{#if mobileMenuOpen}
				<div
					id="mobile-nav-drawer"
					class="mx-4 mt-2 mb-3 rounded-2xl border border-white/80 bg-white/90 p-3 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.2)] backdrop-blur-2xl md:hidden"
				>
					<nav aria-label="Mobile navigation" class="flex flex-col gap-1 text-sm font-medium">
						<a
							href="/"
							onclick={closeMobileMenu}
							aria-current={currentPath === '/' ? 'page' : undefined}
							class="flex items-center gap-2.5 rounded-xl px-4 py-3 transition
								{currentPath === '/'
								? 'bg-blue-50 font-semibold text-blue-600 ring-1 ring-blue-200'
								: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}"
						>
							<svg
								class="h-4 w-4"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								stroke-width="2"
							>
								<path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
							</svg>
							<span>New Import</span>
						</a>
						<a
							href="/history"
							onclick={closeMobileMenu}
							aria-current={currentPath.startsWith('/history') ? 'page' : undefined}
							class="flex items-center gap-2.5 rounded-xl px-4 py-3 transition
								{currentPath.startsWith('/history')
								? 'bg-blue-50 font-semibold text-blue-600 ring-1 ring-blue-200'
								: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}"
						>
							<svg
								class="h-4 w-4"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								stroke-width="2"
							>
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
								/>
							</svg>
							<span>History</span>
						</a>
						<a
							href="/content-manager"
							onclick={closeMobileMenu}
							aria-current={currentPath.startsWith('/content-manager') ? 'page' : undefined}
							class="flex items-center gap-2.5 rounded-xl px-4 py-3 transition
								{currentPath.startsWith('/content-manager')
								? 'bg-blue-50 font-semibold text-blue-600 ring-1 ring-blue-200'
								: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}"
						>
							<svg
								class="h-4 w-4"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								stroke-width="2"
							>
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
								/>
							</svg>
							<span>Content Manager</span>
						</a>
						<a
							href="/settings"
							onclick={closeMobileMenu}
							aria-current={currentPath.startsWith('/settings') ? 'page' : undefined}
							class="flex items-center gap-2.5 rounded-xl px-4 py-3 transition
								{currentPath.startsWith('/settings')
								? 'bg-blue-50 font-semibold text-blue-600 ring-1 ring-blue-200'
								: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}"
						>
							<svg
								class="h-4 w-4"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								stroke-width="2"
							>
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
								/>
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
								/>
							</svg>
							<span>Settings</span>
						</a>

						{#if data?.strapiUrl}
							<div
								class="mt-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs"
							>
								<span class="h-2 w-2 shrink-0 rounded-full bg-emerald-500"></span>
								<span class="text-slate-500">Strapi:</span>
								<span class="truncate font-mono text-slate-800">
									{data.strapiUrl.replace(/^https?:\/\//, '')}
								</span>
							</div>
						{/if}

						<form method="POST" action="/login?/switchAccount" class="mt-1">
							<button
								type="submit"
								name="account"
								value={data?.session?.role === 'super_admin' ? 'marketing' : 'super_admin'}
								class="w-full cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-center text-xs font-semibold whitespace-nowrap text-blue-600 transition hover:bg-blue-50"
							>
								{data?.session?.role === 'super_admin' ? 'Switch to user' : 'Switch to admin'}
							</button>
						</form>
						<form method="POST" action="/login?/logout" class="mt-2 border-t border-slate-200 pt-2">
							<button
								type="submit"
								class="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600"
							>
								<svg
									class="h-4 w-4"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
									stroke-width="2"
								>
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
									/>
								</svg>
								<span>Logout</span>
							</button>
						</form>
					</nav>
				</div>
			{/if}
		</header>
	{/if}

	<!-- Main Body -->
	<main class="flex min-h-0 flex-1 flex-col">
		{@render children()}
	</main>
</div>
