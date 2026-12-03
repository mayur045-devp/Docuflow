<script lang="ts">
	import titanLogo from '$lib/assets/titan-logo.svg';
	import twelveWonderLogo from '$lib/assets/footerlogo.png';

	const columns = [
		{
			title: 'Our Company',
			links: [
				{ label: 'About Us', href: '/about-us' },
				{ label: 'TITAN Benefits', href: '/titan-benefits' },
				{ label: 'Why Choose Us?', href: '/why-choose-us' },
				{ label: 'Resource Center', href: '/resource-center' },
				{ label: 'News And Events', href: '/news-and-events' },
				{ label: 'Write For Us', href: '/write-for-us' },
				{ label: 'FAQs', href: '/faqs' },
				{ label: 'Blog', href: '/blog' },
				{ label: 'Case Study', href: '/case-study' }
			]
		},
		{
			title: 'Functional Test Area',
			links: [
				{
					label: 'Vehicle Testing',
					href: '/functional-test-area/vehicle-testing'
				},
				{
					label: 'Chassis Testing',
					href: '/functional-test-area/chassis-testing'
				},
				{
					label: 'Passive Safety (Crash)',
					href: '/functional-test-area/passive-safety-crash'
				},
				{
					label: 'Battery & HV Testing',
					href: '/functional-test-area/battery-and-hv-testing'
				},
				{
					label: 'Powertrain Testing',
					href: '/functional-test-area/powertrain-testing'
				},
				{
					label: 'Homologation Testing',
					href: '/functional-test-area/homologation-testing'
				},
				{
					label: 'Reliability Testing',
					href: '/functional-test-area/reliability-testing'
				},
				{
					label: 'Thermal Testing',
					href: '/functional-test-area/thermal-testing'
				}
			]
		},
		{
			title: 'Industries',
			links: [
				{
					label: 'Automotive',
					href: '/industry/automotive-testing-tlm'
				},
				{ label: 'Aviation', href: '/industry/aviation-tlm' },
				{ label: 'Marine', href: '/industry/marine-tlm' },
				{
					label: 'Railways',
					href: 'https://testlifecycle.com/landing-page/Railway-industries',
					external: true
				},
				{
					label: 'Consumer Electronic',
					href: 'https://testlifecycle.com/landing-page/Consumer-Electronics-Testing',
					external: true
				},
				{
					label: 'Crash Testing',
					href: 'https://testlifecycle.com/landing-page/Crash-Testing',
					external: true
				},
				{
					label: 'Gym Equipment',
					href: 'https://testlifecycle.com/landing-page/Gym-Equipment',
					external: true
				}
			]
		}
	];
</script>

<svelte:head>
	<link
		href="https://fonts.googleapis.com/css2?family=Anonymous+Pro:wght@400;700&family=Plus+Jakarta+Sans:wght@300;400;500;600;700&display=swap"
		rel="stylesheet"
	/>
</svelte:head>

<footer
	id="titan-footer"
	class="relative overflow-hidden bg-[#101c38] font-['Plus_Jakarta_Sans',sans-serif] text-white"
>
	<div class="w-full border-b border-[#63A6FF] px-5 sm:px-6 lg:px-0">
		<div
			class="footer-stripe mx-auto h-9 max-w-[1280px] border-x border-[#63A6FF] sm:h-11 lg:h-16 lg:max-w-[90vw]"
		></div>
	</div>
	<div class="dot-dark w-full">
		<div class="mx-auto max-w-[1280px] lg:max-w-[90vw] lg:border-x lg:border-[#63A6FF]/70">
			<div
				class="mx-auto grid max-w-[1280px] gap-8 px-8 py-10 sm:px-10 sm:py-12 lg:max-w-[90vw] lg:grid-cols-[1.08fr_1fr_1fr_1fr] lg:gap-8 lg:px-10 lg:pt-16 lg:pb-23"
			>
				<div class="mx-auto grid w-full max-w-[330px] grid-cols-2 items-center gap-4 sm:max-w-[560px] sm:gap-8 lg:mx-0 lg:block lg:max-w-none">
					<div
						class="flex flex-col items-start justify-self-center text-left lg:justify-self-start"
					>
						<img
							src={titanLogo}
							alt="TITAN — Test Brilliance"
							class="mb-3 h-10 w-auto brightness-0 invert sm:mb-5 sm:h-14 lg:h-16"
						/>
						<p
							class="max-w-[135px] text-[12px] leading-[1.25] font-semibold text-white sm:max-w-[190px] sm:text-[16px] lg:max-w-[220px] lg:text-[20px]"
						>
							Single source of truth for your Test Lab Management
						</p>
					</div>
					<div class="justify-self-center lg:justify-self-start">
						<div class="space-y-2.5 text-[9.5px] leading-[1.35] text-slate-200 sm:space-y-3.5 sm:text-[12px] lg:mt-12 lg:text-[13px]">
							<a
								class="flex items-center gap-2 transition hover:text-white sm:gap-3"
								href="https://maps.app.goo.gl/rJJUKfMVJcmao9uNA"
								target="_blank"
								rel="noopener noreferrer"
							>
								<span
									class="grid h-7 w-7 shrink-0 place-items-center bg-[#0051ff] text-white sm:h-8 sm:w-8 lg:h-9 lg:w-9"
									aria-hidden="true"
								>
									<img src="/images/map.png" alt="" class="h-3.5 w-3.5 object-contain sm:h-4 sm:w-4 lg:h-5 lg:w-5" />
								</span>
								<span class="whitespace-nowrap">5890 Stoneridge Dr, suite 216<br />Pleasanton CA 94588</span>
							</a>
							<a
								class="flex items-center gap-2 transition hover:text-white sm:gap-3"
								href="tel:+14158511284"
							>
								<span
									class="grid h-7 w-7 shrink-0 place-items-center bg-[#0051ff] text-white sm:h-8 sm:w-8 lg:h-9 lg:w-9"
									aria-hidden="true"
								>
									<img src="/images/phone.png" alt="" class="h-3.5 w-3.5 object-contain sm:h-4 sm:w-4 lg:h-5 lg:w-5" />
								</span>
								<span class="whitespace-nowrap">+1 (415) 851-1284</span>
							</a>
						</div>
						<div
							class="mt-4 flex max-w-[140px] gap-2.5 border-t border-[#63A6FF]/25 pt-4 sm:mt-6 sm:max-w-[180px] sm:gap-3.5 sm:pt-5 lg:max-w-[250px]"
						>
							<a
								href="https://www.linkedin.com/company/titan-12thwonder"
								target="_blank"
								rel="noopener noreferrer"
								aria-label="LinkedIn"
								class="grid h-7 w-7 place-items-center bg-[#efece3] text-xs font-bold text-[#101c38] transition hover:opacity-90 sm:h-9 sm:w-9 sm:text-base lg:h-10 lg:w-10 lg:text-lg"
								><img src="/images/linkdin.png" alt="" class="h-3.5 w-3.5 object-contain sm:h-4 sm:w-4 lg:h-5 lg:w-5" /></a
							>
							<a
								href="https://x.com/TITAN_TLM"
								target="_blank"
								rel="noopener noreferrer"
								aria-label="X"
								class="grid h-7 w-7 place-items-center bg-[#efece3] text-xs font-bold text-[#101c38] transition hover:opacity-90 sm:h-9 sm:w-9 sm:text-base lg:h-10 lg:w-10 lg:text-lg"
								>𝕏</a
							>
							<a
								href="https://www.youtube.com/@TITAN_TLM"
								target="_blank"
								rel="noopener noreferrer"
								aria-label="YouTube"
								class="group relative grid h-7 w-7 place-items-center bg-[#efece3] text-[#101c38] transition sm:h-9 sm:w-9 lg:h-10 lg:w-10"
							>
								<img
									src="/images/ytnor.png"
									alt=""
									class="h-3.5 w-4 object-contain transition-opacity duration-150 group-hover:opacity-0 sm:h-4 sm:w-5 lg:h-5 lg:w-6"
								/>
								<img
									src="/images/ytafter.png"
									alt=""
									class="absolute h-3.5 w-4 object-contain opacity-0 transition-opacity duration-150 group-hover:opacity-100 sm:h-4 sm:w-5 lg:h-5 lg:w-6"
								/>
							</a>
						</div>
					</div>
				</div>
				{#each columns as column}
					<div class="hidden lg:block lg:self-stretch lg:border-l lg:border-[#63A6FF]/50 lg:pl-6">
						<h2
							class="mb-2 border-b border-[#63A6FF]/50 pb-1 font-['Anonymous_Pro',light] text-[18px] leading-[1.48] text-[#BAC7E2]"
						>
							{column.title}
						</h2>
						<ul class="space-y-0">
							{#each column.links as link}
								<li class="border-b border-[#63A6FF]/25 last:border-b-0">
									<a
										href={link.href}
										target={link.external ? '_blank' : undefined}
										rel={link.external ? 'noopener noreferrer' : undefined}
										class="footer-link flex items-center justify-between gap-3 py-2 text-sm text-slate-200 transition hover:text-white"
									>
										<span>{link.label}</span>
										<span
											class="footer-arrow inline-flex items-center justify-center text-[#3b82f6] {link.label ===
											'Railways'
												? '-rotate-45'
												: ''}"
											aria-hidden="true"
										>
											<svg
												viewBox="0 0 33 30"
												class="h-3.5 w-3.5"
												fill="none"
												xmlns="http://www.w3.org/2000/svg"
											>
												<path
													d="M30.2843 14.6135H2M18.4992 2.82841L30.2843 14.6135L18.4992 26.3986"
													stroke-width="4"
													stroke-linecap="square"
													stroke-linejoin="round"
													stroke="currentColor"
												/>
											</svg>
										</span>
									</a>
								</li>
							{/each}
						</ul>
					</div>
				{/each}
			</div>
		</div>
	</div>
	<div class="dot-dark w-full">
		<div
			class="mx-auto flex max-w-[1280px] items-center justify-between gap-2 border-y border-[#63A6FF]/70 bg-[#0d172e] px-4 py-4 text-[clamp(9.5px,2.55vw,12px)] text-slate-300 sm:gap-3 sm:px-8 sm:py-5 sm:text-sm lg:max-w-[90vw] lg:border-x lg:px-10"
		>
			<span class="whitespace-nowrap">© 2026 12th Wonder. All Rights Reserved.</span>
			<a
				href="https://12thwonder.com/"
				target="_blank"
				rel="noopener noreferrer"
				class="flex shrink-0 items-center gap-1.5 text-white sm:gap-3"
				><span class="text-[clamp(10px,2.7vw,12px)] font-semibold whitespace-nowrap sm:text-sm">A product by</span><img
					src={twelveWonderLogo}
					alt="12th Wonder"
					class="h-5 w-auto sm:h-8"
				/></a
			>
		</div>
	</div>
	<div class="dot-dark w-full">
		<div
			class="mx-auto h-5 max-w-[1280px] sm:h-7 lg:max-w-[90vw] lg:border-x lg:border-[#63A6FF]/70"
		></div>
	</div>
</footer>

<style>
	footer,
	p {
		font-family: 'Plus Jakarta Sans', sans-serif;
	}
	.footer-stripe {
		background: repeating-linear-gradient(
			110deg,
			#101c38 0 5.5px,
			#101c38 5.5px,
			#63a6ff 6.2px,
			#101c38 7px
		);
	}
	@media (min-width: 1024px) {
		.footer-stripe {
			background: repeating-linear-gradient(
				110deg,
				#101c38 0 8px,
				#101c38 8px,
				#63a6ff 9px,
				#101c38 10px
			);
		}
	}
	.dot-dark {
		background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16'%3E%3Crect x='6' y='6' width='2.5' height='2.5' fill='%232e6ce0' fill-opacity='0.14'/%3E%3C/svg%3E");
		background-size: 16px 16px;
	}
	.footer-arrow {
		transition:
			transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
			color 160ms ease;
	}
	.footer-link:hover .footer-arrow,
	.footer-link:focus-visible .footer-arrow,
	.footer-link:active .footer-arrow {
		transform: rotate(-45deg);
		color: #60a5fa;
	}
</style>
