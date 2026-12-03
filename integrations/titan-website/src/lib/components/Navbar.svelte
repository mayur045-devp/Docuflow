<script lang="ts">
	import { page } from "$app/state";
	import titanLogo from "$lib/assets/titan-logo.svg";

	type MenuKey = "solution" | "industry" | "suites" | "functional" | "company";

	let hoveredMenu = $state<MenuKey | null>(null);
	let mobileOpen = $state(false);
	let openMobileSection = $state<MenuKey | null>(null);
	let selectedLocale = $state("en");
	let hoverTimeout: ReturnType<typeof setTimeout> | undefined;

	const cleanPath = $derived(
		page.url.pathname
			.replace(/^\/(en|ja)(?=\/|$)/, "")
			.replace(/^\/|\/$/g, ""),
	);

	const activeMenu = $derived.by(() => {
		if (cleanPath === "") return "home";
		if (cleanPath.startsWith("functional-test-area")) return "functional";
		if (
			cleanPath === "suite" ||
			cleanPath.startsWith("suite/") ||
			cleanPath === "suites" ||
			cleanPath.startsWith("suites/") ||
			cleanPath.startsWith("lims")
		) {
			return "suites";
		}
		if (
			cleanPath.startsWith("platform") ||
			cleanPath.startsWith("industry") ||
			cleanPath.startsWith("landing-page")
		) {
			return "industry";
		}
		if (
			cleanPath.startsWith("company") ||
			cleanPath.startsWith("about-us") ||
			cleanPath.startsWith("why-choose-us") ||
			cleanPath.startsWith("news-and-events") ||
			cleanPath.startsWith("faqs") ||
			cleanPath.startsWith("resource-center") ||
			cleanPath.startsWith("titan-benefits") ||
			cleanPath.startsWith("write-for-us")
		) {
			return "company";
		}
		if (cleanPath.startsWith("solution") || cleanPath.startsWith("solutions")) {
			return "solution";
		}
		return null;
	});

	function isActivePath(path: string) {
		const p = path.replace(/^\/|\/$/g, "");
		return cleanPath === p || cleanPath.startsWith(`${p}/`);
	}

	function openMenu(menu: MenuKey) {
		if (hoverTimeout) clearTimeout(hoverTimeout);
		hoverTimeout = setTimeout(() => {
			hoveredMenu = menu;
		}, 100);
	}

	function closeMenu() {
		if (hoverTimeout) clearTimeout(hoverTimeout);
		hoverTimeout = setTimeout(() => {
			hoveredMenu = null;
		}, 160);
	}

	function closeAll() {
		if (hoverTimeout) clearTimeout(hoverTimeout);
		hoveredMenu = null;
		mobileOpen = false;
	}

	const planningLinks = [
		{ label: "Project Management", href: "/solutions/Project-management" },
		{ label: "Verification Plan", href: "/solutions/dvp-management" },
		{ label: "Test Article Management", href: "/solutions/test-article" },
		{
			label: "Test Catalog Management",
			href: "/solutions/test-catalog-management",
		},
	];

	const executionLinks = [
		{
			label: "Scheduling & Resource Management",
			href: "/solutions/scheduling",
		},
		{ label: "Test Lab Management", href: "/solutions/test-lab-management" },
		{
			label: "Equipment Management",
			href: "/solutions/equipment-management",
		},
		{ label: "Work Order Management", href: "/solutions/work-order" },
		{
			label: "Inventory Management",
			href: "/solutions/inventory-management",
		},
		{ label: "ATD Management", href: "/solutions/ATD-management" },
	];

	const reportingLinks = [
		{
			label: "Test Data Management",
			href: "/solutions/test-data-management",
		},
		{
			label: "Electronic Lab Notebook",
			href: "/solutions/electronic-lab-notebooks",
		},
		{ label: "Issue Management", href: "/solutions/issue-management" },
		{
			label: "Automated Test Reports",
			href: "/solutions/Test-report-generation",
		},
		{ label: "KPI Dashboards", href: "/solutions/KPI-dashboard" },
	];

	const companyTypeLinks = [
		{
			label: "OEMs",
			desc: "Manage complex testing programs with clear visibility across teams and labs.",
			href: "/platform/OEMs",
		},
		{
			label: "SCM",
			desc: "Track supplier testing and component validation with full traceability.",
			href: "/platform/SCM",
		},
		{
			label: "TIC Labs",
			desc: "Simplify testing workflows, reporting and compliance audits.",
			href: "/platform/TIC",
		},
		{
			label: "Proving Grounds",
			desc: "Plan, run and track large-scale tests with better coordination.",
			href: "/platform/proving-ground",
		},
	];

	const industryCol1 = [
		{
			label: "Automotive",
			desc: "Connect test planning, execution and data across vehicle programs.",
			href: "/industry/automotive-testing-tlm",
			external: false,
		},
		{
			label: "Aviation",
			desc: "Maintain traceability and compliance across regulated testing environments.",
			href: "/industry/aviation-tlm",
			external: false,
		},
		{
			label: "Marine",
			desc: "Unify testing, assets and data across maritime engineering workflows.",
			href: "/industry/marine-tlm",
			external: false,
		},
		{
			label: "Railways",
			desc: "Coordinate testing and reporting across rail systems.",
			href: "https://testlifecycle.com/landing-page/Railway-industries",
			external: true,
		},
	];

	const industryCol2 = [
		{
			label: "Consumer Electronics",
			desc: "Centralize test execution and compliance data across validation cycles.",
			href: "https://testlifecycle.com/landing-page/Consumer-Electronics-Testing",
			external: true,
		},
		{
			label: "Crash Testing",
			desc: "Manage test assets and calibration with lifecycle traceability.",
			href: "https://testlifecycle.com/landing-page/Crash-Testing",
			external: true,
		},
		{
			label: "Gym Equipment",
			desc: "Control durability and safety testing data across test cycles.",
			href: "https://testlifecycle.com/landing-page/Gym-Equipment",
			external: true,
		},
	];

	const suiteChildren = [
		{ label: "Aerospace LIMS", href: "/lims/aerospace" },
		{ label: "Automotive LIMS", href: "/industry/automotive-testing-tlm" },
		{ label: "Marine LIMS", href: "/industry/marine-tlm" },
		{
			label: "Tier 1 & Component Manufacturers LIMS",
			href: "/platform/SCM",
		},
	];

	const functionalLinks = [
		{
			label: "Vehicle Testing",
			desc: "Unified vehicle test lifecycle management with requirement traceability.",
			href: "/functional-test-area/vehicle-testing",
		},
		{
			label: "Chassis Testing",
			desc: "Manage suspension, steering, braking and ride-handling tests in a unified platform.",
			href: "/functional-test-area/chassis-testing",
		},
		{
			label: "Passive Safety (Crash) Testing",
			desc: "Coordinate crash and passive safety testing with detailed planning and documentation.",
			href: "/functional-test-area/passive-safety-crash",
		},
		{
			label: "Battery & HV Testing",
			desc: "Support battery and high voltage system testing with safety-compliant processes.",
			href: "/functional-test-area/battery-and-hv-testing",
		},
		{
			label: "Powertrain Testing",
			desc: "Manage engine, transmission and drivetrain validation using standardized workflows.",
			href: "/functional-test-area/powertrain-testing",
		},
		{
			label: "Homologation Testing",
			desc: "Control integrated certification and regulatory testing aligned with global standards.",
			href: "/functional-test-area/homologation-testing",
		},
		{
			label: "Reliability Testing",
			desc: "Manage durability, endurance and lifecycle testing through structured workflows.",
			href: "/functional-test-area/reliability-testing",
		},
		{
			label: "Thermal Testing",
			desc: "Plan and execute thermal validation with synchronized test data management.",
			href: "/functional-test-area/thermal-testing",
		},
	];

	const companyLinks = [
		{
			label: "About Us",
			desc: "Who we are, what we build, and why it matters.",
			href: "/about-us",
		},
		{
			label: "TITAN Benefits",
			desc: "The impact on daily testing workflows.",
			href: "/titan-benefits",
		},
		{
			label: "Resource Center",
			desc: "Whitepapers, infographics and insights.",
			href: "/resource-center",
		},
		{
			label: "News & Events",
			desc: "Updates, launches, and moments shaping our journey.",
			href: "/news-and-events",
		},
		{
			label: "Write For Us",
			desc: "Share knowledge, stories and expertise.",
			href: "/write-for-us",
		},
		{
			label: "FAQs",
			desc: "Clear answers to the questions teams ask most.",
			href: "/faqs",
		},
	];
</script>

<header class="sticky top-0 z-50 bg-white shadow-md transition-all duration-300">
	<div class="mx-auto flex max-w-[1360px] items-center justify-between px-4 py-3">
		<section class="flex min-w-0 flex-1 items-center gap-3 xl:gap-6 2xl:gap-16">
			<a href="/" class="shrink-0">
				<img src={titanLogo} alt="Titan Logo" class="logo cursor-pointer" />
			</a>

			<nav
				class="hidden flex-1 items-center justify-between text-[13px] font-medium text-[#888888] lg:flex xl:text-sm"
			>
				<a
					href="/"
					class="nav-link"
					class:menu-active={activeMenu === "home" && !hoveredMenu}
				>
					Home
				</a>

				<!-- Features -->
				<div
					class="nav-group relative"
					role="presentation"
					onmouseenter={() => openMenu("solution")}
					onmouseleave={closeMenu}
				>
					<button
						type="button"
						class="nav-link flex items-center gap-1"
						class:menu-active={hoveredMenu === "solution" ||
							(!hoveredMenu && activeMenu === "solution")}
						onclick={() =>
							(hoveredMenu =
								hoveredMenu === "solution" ? null : "solution")}
					>
						Features
						<svg
							class={`h-4 w-4 transition-transform duration-200 ${hoveredMenu === "solution" ? "rotate-180" : ""}`}
							viewBox="0 0 20 20"
							fill="currentColor"
							aria-hidden="true"
						>
							<path
								fill-rule="evenodd"
								d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
								clip-rule="evenodd"
							/>
						</svg>
					</button>

					{#if hoveredMenu === "solution"}
						<div class="mega is-open">
							<section class="mega-box">
								<div class="mx-auto grid max-w-[1200px] grid-cols-3 gap-10 p-6">
									<div>
										<h4 class="mb-2 ml-4 text-base font-normal text-[#989898]">
											Planning
										</h4>
										<div class="space-y-1 rounded-xl bg-[#F9FAFA] p-3 text-black">
											{#each planningLinks as item}
												<a
													href={item.href}
													onclick={closeAll}
													class="solution-item"
													class:menu-activefeature={isActivePath(item.href)}
												>
													<span class="solution-icon" aria-hidden="true">
														<svg
															class="h-5 w-5 text-[#387BFE]"
															viewBox="0 0 24 24"
															fill="none"
															stroke="currentColor"
															stroke-width="1.8"
														>
															<rect x="4" y="4" width="16" height="16" rx="3" />
															<path d="M8 9h8M8 13h8M8 17h5" />
														</svg>
													</span>
													<span>{item.label}</span>
												</a>
											{/each}
										</div>
									</div>

									<div>
										<h4 class="mb-2 ml-4 text-base font-normal text-[#989898]">
											Test Execution
										</h4>
										<div class="space-y-1 rounded-xl bg-[#F9FAFA] p-3 text-black">
											{#each executionLinks as item}
												<a
													href={item.href}
													onclick={closeAll}
													class="solution-item"
													class:menu-activefeature={isActivePath(item.href)}
												>
													<span class="solution-icon" aria-hidden="true">
														<svg
															class="h-5 w-5 text-[#387BFE]"
															viewBox="0 0 24 24"
															fill="none"
															stroke="currentColor"
															stroke-width="1.8"
														>
															<circle cx="12" cy="12" r="8" />
															<path d="m10 9 5 3-5 3V9Z" />
														</svg>
													</span>
													<span>{item.label}</span>
												</a>
											{/each}
										</div>
									</div>

									<div>
										<h4 class="mb-2 ml-4 text-base font-normal text-[#989898]">
											Test Data &amp; Reporting
										</h4>
										<div class="space-y-1 rounded-xl bg-[#F9FAFA] p-3 text-black">
											{#each reportingLinks as item}
												<a
													href={item.href}
													onclick={closeAll}
													class="solution-item"
													class:menu-activefeature={isActivePath(item.href)}
												>
													<span class="solution-icon" aria-hidden="true">
														<svg
															class="h-5 w-5 text-[#387BFE]"
															viewBox="0 0 24 24"
															fill="none"
															stroke="currentColor"
															stroke-width="1.8"
														>
															<path d="M4 19h16M7 15v-4M12 15V7M17 15v-6" />
														</svg>
													</span>
													<span>{item.label}</span>
												</a>
											{/each}
										</div>
									</div>
								</div>

								<div class="mega-footer">
									<div class="mega-footer-inner">
										<a href="/case-study" onclick={closeAll} class="bottom-link"
											>Case Studies</a
										>
										<span class="mega-footer-sep"></span>
										<a href="/blog" onclick={closeAll} class="bottom-link">Blogs</a>
									</div>
								</div>
							</section>
						</div>
					{/if}
				</div>

				<!-- Platform -->
				<div
					class="nav-group relative"
					role="presentation"
					onmouseenter={() => openMenu("industry")}
					onmouseleave={closeMenu}
				>
					<button
						type="button"
						class="nav-link flex items-center gap-1"
						class:menu-active={hoveredMenu === "industry" ||
							(!hoveredMenu && activeMenu === "industry")}
						onclick={() =>
							(hoveredMenu =
								hoveredMenu === "industry" ? null : "industry")}
					>
						Platform
						<svg
							class={`h-4 w-4 transition-transform duration-200 ${hoveredMenu === "industry" ? "rotate-180" : ""}`}
							viewBox="0 0 20 20"
							fill="currentColor"
							aria-hidden="true"
						>
							<path
								fill-rule="evenodd"
								d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
								clip-rule="evenodd"
							/>
						</svg>
					</button>

					{#if hoveredMenu === "industry"}
						<div class="mega is-open">
							<section class="mega-box">
								<div class="mx-auto grid max-w-[1200px] grid-cols-3 gap-8 p-6">
									<div class="space-y-4">
										<h4 class="ml-2 text-base font-normal text-[#989898]">
											Company Type
										</h4>
										{#each companyTypeLinks as item}
											<a
												href={item.href}
												onclick={closeAll}
												class="solution-industry flex items-start gap-4 rounded-xl bg-[#F9FAFA] p-3 transition"
												class:menu-activefunctional={isActivePath(item.href)}
											>
												<span class="solution-icon-functional" aria-hidden="true">
													<svg
														class="h-6 w-6 text-[#387BFE]"
														viewBox="0 0 24 24"
														fill="none"
														stroke="currentColor"
														stroke-width="1.8"
													>
														<path d="M4 20V7l8-3 8 3v13M9 20v-5h6v5" />
													</svg>
												</span>
												<div>
													<h5 class="text-base font-medium text-black">
														{item.label}
													</h5>
													<p class="text-sm leading-4 font-light text-[#A6A6A6]">
														{item.desc}
													</p>
												</div>
											</a>
										{/each}
									</div>

									<div class="space-y-4">
										<h4 class="ml-2 text-base font-normal text-[#989898]">
											Industries
										</h4>
										{#each industryCol1 as item}
											<a
												href={item.href}
												target={item.external ? "_blank" : undefined}
												rel={item.external ? "noopener noreferrer" : undefined}
												onclick={closeAll}
												class="solution-functional flex items-start gap-4 rounded-xl bg-[#F9FAFA] p-3 transition"
												class:menu-activefunctional={!item.external &&
													isActivePath(item.href)}
											>
												<span class="solution-icon-functional" aria-hidden="true">
													<svg
														class="h-6 w-6 text-[#387BFE]"
														viewBox="0 0 24 24"
														fill="none"
														stroke="currentColor"
														stroke-width="1.8"
													>
														<circle cx="12" cy="12" r="9" />
														<path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
													</svg>
												</span>
												<div>
													<h4 class="text-base font-medium text-black">
														{item.label}
													</h4>
													<p class="text-sm leading-4 font-light text-[#A6A6A6]">
														{item.desc}
													</p>
												</div>
											</a>
										{/each}
									</div>

									<div class="space-y-4">
										<h4 class="text-base font-normal text-[#989898] opacity-0">
											Industry
										</h4>
										{#each industryCol2 as item}
											<a
												href={item.href}
												target="_blank"
												rel="noopener noreferrer"
												onclick={closeAll}
												class="solution-functional flex items-start gap-4 rounded-xl bg-[#F9FAFA] p-3 transition"
											>
												<span class="solution-icon-functional" aria-hidden="true">
													<svg
														class="h-6 w-6 text-[#387BFE]"
														viewBox="0 0 24 24"
														fill="none"
														stroke="currentColor"
														stroke-width="1.8"
													>
														<rect x="4" y="4" width="16" height="16" rx="4" />
														<path d="M9 12h6M12 9v6" />
													</svg>
												</span>
												<div>
													<h4 class="text-base font-medium text-black">
														{item.label}
													</h4>
													<p class="text-sm leading-4 font-light text-[#A6A6A6]">
														{item.desc}
													</p>
												</div>
											</a>
										{/each}
									</div>
								</div>

								<div class="mega-footer">
									<div class="mega-footer-inner">
										<a href="/case-study" onclick={closeAll} class="bottom-link"
											>Case Studies</a
										>
										<span class="mega-footer-sep"></span>
										<a href="/blog" onclick={closeAll} class="bottom-link">Blogs</a>
									</div>
								</div>
							</section>
						</div>
					{/if}
				</div>

				<!-- Suites -->
				<div
					class="nav-group relative"
					role="presentation"
					onmouseenter={() => openMenu("suites")}
					onmouseleave={closeMenu}
				>
					<button
						type="button"
						class="nav-link flex items-center gap-1"
						class:menu-active={hoveredMenu === "suites" ||
							(!hoveredMenu && activeMenu === "suites")}
						onclick={() =>
							(hoveredMenu =
								hoveredMenu === "suites" ? null : "suites")}
					>
						Suites
						<svg
							class={`h-4 w-4 transition-transform duration-200 ${hoveredMenu === "suites" ? "rotate-180" : ""}`}
							viewBox="0 0 20 20"
							fill="currentColor"
							aria-hidden="true"
						>
							<path
								fill-rule="evenodd"
								d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
								clip-rule="evenodd"
							/>
						</svg>
					</button>

					{#if hoveredMenu === "suites"}
						<div class="mega is-open">
							<section class="mega-box">
								<div class="mx-auto max-w-[1200px] p-6">
									<div class="suite-row">
										<a
											href="/suite/lims"
											onclick={closeAll}
											class="suite-parent"
											class:menu-activefeature={isActivePath("/suite/lims")}
										>
											<span class="solution-icon" aria-hidden="true">
												<svg
													class="h-5 w-5 text-[#387BFE]"
													viewBox="0 0 24 24"
													fill="none"
													stroke="currentColor"
													stroke-width="1.8"
												>
													<path d="M9 3h6M10 3v5l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3" />
												</svg>
											</span>
											<span class="suite-parent-title">TITAN as a LIMS</span>
										</a>

										<span class="suite-divider"></span>

										<div class="suite-children">
											{#each suiteChildren as item}
												<a
													href={item.href}
													onclick={closeAll}
													class="suite-item"
													class:menu-activefeature={isActivePath(item.href)}
												>
													<span class="solution-icon" aria-hidden="true">
														<svg
															class="h-5 w-5 text-[#387BFE]"
															viewBox="0 0 24 24"
															fill="none"
															stroke="currentColor"
															stroke-width="1.8"
														>
															<rect x="4" y="4" width="16" height="16" rx="3" />
															<path d="M9 12h6" />
														</svg>
													</span>
													{item.label}
												</a>
											{/each}
										</div>
									</div>
								</div>

								<div class="mega-footer">
									<div class="mega-footer-inner">
										<a href="/case-study" onclick={closeAll} class="bottom-link"
											>Case Studies</a
										>
										<span class="mega-footer-sep"></span>
										<a href="/blog" onclick={closeAll} class="bottom-link">Blogs</a>
									</div>
								</div>
							</section>
						</div>
					{/if}
				</div>

				<!-- Functional Test Areas -->
				<div
					class="nav-group relative"
					role="presentation"
					onmouseenter={() => openMenu("functional")}
					onmouseleave={closeMenu}
				>
					<button
						type="button"
						class="nav-link flex items-center gap-1"
						class:menu-active={hoveredMenu === "functional" ||
							(!hoveredMenu && activeMenu === "functional")}
						onclick={() =>
							(hoveredMenu =
								hoveredMenu === "functional" ? null : "functional")}
					>
						Functional Test Areas
						<svg
							class={`h-4 w-4 transition-transform duration-200 ${hoveredMenu === "functional" ? "rotate-180" : ""}`}
							viewBox="0 0 20 20"
							fill="currentColor"
							aria-hidden="true"
						>
							<path
								fill-rule="evenodd"
								d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
								clip-rule="evenodd"
							/>
						</svg>
					</button>

					{#if hoveredMenu === "functional"}
						<div class="mega is-open">
							<section class="mega-box">
								<div class="mx-auto grid max-w-[1200px] grid-cols-3 gap-8 p-5">
									{#each functionalLinks as item}
										<a
											href={item.href}
											onclick={closeAll}
											class="solution-functional flex items-start gap-4 rounded-xl bg-[#F9FAFA] p-3 transition"
											class:menu-activefunctional={isActivePath(item.href)}
										>
											<span class="solution-icon-functional" aria-hidden="true">
												<svg
													class="h-6 w-6 text-[#387BFE]"
													viewBox="0 0 24 24"
													fill="none"
													stroke="currentColor"
													stroke-width="1.8"
												>
													<path d="M12 3v18M3 12h18" />
													<circle cx="12" cy="12" r="7" />
												</svg>
											</span>
											<div>
												<h4 class="text-base font-medium text-black">
													{item.label}
												</h4>
												<p class="text-sm leading-4 font-light text-[#A6A6A6]">
													{item.desc}
												</p>
											</div>
										</a>
									{/each}
								</div>

								<div class="mega-footer">
									<div class="mega-footer-inner">
										<a href="/case-study" onclick={closeAll} class="bottom-link"
											>Case Studies</a
										>
										<span class="mega-footer-sep"></span>
										<a href="/blog" onclick={closeAll} class="bottom-link">Blogs</a>
									</div>
								</div>
							</section>
						</div>
					{/if}
				</div>

				<!-- Company -->
				<div
					class="nav-group relative"
					role="presentation"
					onmouseenter={() => openMenu("company")}
					onmouseleave={closeMenu}
				>
					<button
						type="button"
						class="nav-link flex items-center gap-1"
						class:menu-active={hoveredMenu === "company" ||
							(!hoveredMenu && activeMenu === "company")}
						onclick={() =>
							(hoveredMenu =
								hoveredMenu === "company" ? null : "company")}
					>
						Company
						<svg
							class={`h-4 w-4 transition-transform duration-200 ${hoveredMenu === "company" ? "rotate-180" : ""}`}
							viewBox="0 0 20 20"
							fill="currentColor"
							aria-hidden="true"
						>
							<path
								fill-rule="evenodd"
								d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
								clip-rule="evenodd"
							/>
						</svg>
					</button>

					{#if hoveredMenu === "company"}
						<div class="mega is-open">
							<section class="mega-box">
								<div class="mx-auto flex max-w-[1200px] justify-center p-8">
									<div class="grid w-full grid-cols-3 gap-x-4 gap-y-5 xl:gap-x-6 xl:gap-y-6">
										{#each companyLinks as item}
											<a
												href={item.href}
												onclick={closeAll}
												class="solution-industry flex w-full max-w-[360px] items-start gap-4 rounded-xl bg-[#F9FAFA] p-4 transition"
												class:menu-activefunctional={isActivePath(item.href)}
											>
												<span class="solution-icon-functional" aria-hidden="true">
													<svg
														class="h-6 w-6 text-[#387BFE]"
														viewBox="0 0 24 24"
														fill="none"
														stroke="currentColor"
														stroke-width="1.8"
													>
														<circle cx="12" cy="8" r="4" />
														<path d="M4 20c0-4 3.6-6 8-6s8 2 8 6" />
													</svg>
												</span>
												<div>
													<h5 class="mb-1 text-base font-medium text-black">
														{item.label}
													</h5>
													<p class="text-sm leading-4 font-light text-[#A6A6A6]">
														{item.desc}
													</p>
												</div>
											</a>
										{/each}
									</div>
								</div>

								<div class="mega-footer">
									<div class="mega-footer-inner">
										<a href="/case-study" onclick={closeAll} class="bottom-link"
											>Case Studies</a
										>
										<span class="mega-footer-sep"></span>
										<a href="/blog" onclick={closeAll} class="bottom-link">Blogs</a>
									</div>
								</div>
							</section>
						</div>
					{/if}
				</div>
			</nav>
		</section>

		<section class="flex shrink-0 items-center gap-2.5 lg:ml-3 xl:ml-0 xl:gap-4">
			<select
				aria-label="Language"
				bind:value={selectedLocale}
				class="hidden rounded-full border border-slate-200 px-3 py-1 text-sm text-slate-800 shadow-sm focus:ring-1 focus:ring-blue-500 focus:outline-none sm:inline-block"
			>
				<option value="en">EN</option>
				<option value="ja">JA</option>
			</select>

			<a
				href="/request-demo"
				class="hidden rounded-full bg-[#387BFE] px-5 py-2.5 text-sm font-medium whitespace-nowrap text-white transition-all hover:opacity-90 sm:inline-block lg:px-5 xl:px-8 xl:py-3"
			>
				Request Demo
			</a>

			<button
				type="button"
				class="rounded-md border border-slate-200 p-1.5 px-2 text-slate-800 hover:bg-slate-200 active:bg-slate-50 lg:hidden"
				aria-label="Open navigation menu"
				aria-expanded={mobileOpen}
				onclick={() => (mobileOpen = !mobileOpen)}
			>
				<svg
					class="h-5 w-5"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					aria-hidden="true"
				>
					{#if mobileOpen}
						<path d="M6 6l12 12M18 6L6 18" />
					{:else}
						<path d="M4 7h16M4 12h16M4 17h16" />
					{/if}
				</svg>
			</button>
		</section>
	</div>

	{#if mobileOpen}
		<div class="border-t border-slate-200 bg-white px-5 py-4 lg:hidden">
			<div class="flex flex-col divide-y divide-slate-100 text-sm">
				<a href="/" onclick={closeAll} class="py-3 font-medium text-slate-800"
					>Home</a
				>

				<div>
					<button
						type="button"
						class="flex w-full items-center justify-between py-3 font-medium text-slate-800"
						onclick={() =>
							(openMobileSection =
								openMobileSection === "solution" ? null : "solution")}
					>
						<span>Features</span>
						<span>{openMobileSection === "solution" ? "−" : "+"}</span>
					</button>
					{#if openMobileSection === "solution"}
						<div class="flex flex-col gap-2 pb-3 pl-4 text-xs text-slate-600">
							{#each [...planningLinks, ...executionLinks, ...reportingLinks] as item}
								<a href={item.href} onclick={closeAll} class="py-1 hover:text-[#387BFE]"
									>{item.label}</a
								>
							{/each}
						</div>
					{/if}
				</div>

				<div>
					<button
						type="button"
						class="flex w-full items-center justify-between py-3 font-medium text-slate-800"
						onclick={() =>
							(openMobileSection =
								openMobileSection === "industry" ? null : "industry")}
					>
						<span>Platform</span>
						<span>{openMobileSection === "industry" ? "−" : "+"}</span>
					</button>
					{#if openMobileSection === "industry"}
						<div class="flex flex-col gap-2 pb-3 pl-4 text-xs text-slate-600">
							{#each [...companyTypeLinks, ...industryCol1, ...industryCol2] as item}
								<a href={item.href} onclick={closeAll} class="py-1 hover:text-[#387BFE]"
									>{item.label}</a
								>
							{/each}
						</div>
					{/if}
				</div>

				<div>
					<button
						type="button"
						class="flex w-full items-center justify-between py-3 font-medium text-slate-800"
						onclick={() =>
							(openMobileSection =
								openMobileSection === "suites" ? null : "suites")}
					>
						<span>Suites</span>
						<span>{openMobileSection === "suites" ? "−" : "+"}</span>
					</button>
					{#if openMobileSection === "suites"}
						<div class="flex flex-col gap-2 pb-3 pl-4 text-xs text-slate-600">
							<a href="/suite/lims" onclick={closeAll} class="py-1 hover:text-[#387BFE]"
								>TITAN as a LIMS</a
							>
							{#each suiteChildren as item}
								<a href={item.href} onclick={closeAll} class="py-1 hover:text-[#387BFE]"
									>{item.label}</a
								>
							{/each}
						</div>
					{/if}
				</div>

				<div>
					<button
						type="button"
						class="flex w-full items-center justify-between py-3 font-medium text-slate-800"
						onclick={() =>
							(openMobileSection =
								openMobileSection === "functional" ? null : "functional")}
					>
						<span>Functional Test Areas</span>
						<span>{openMobileSection === "functional" ? "−" : "+"}</span>
					</button>
					{#if openMobileSection === "functional"}
						<div class="flex flex-col gap-2 pb-3 pl-4 text-xs text-slate-600">
							{#each functionalLinks as item}
								<a href={item.href} onclick={closeAll} class="py-1 hover:text-[#387BFE]"
									>{item.label}</a
								>
							{/each}
						</div>
					{/if}
				</div>

				<div>
					<button
						type="button"
						class="flex w-full items-center justify-between py-3 font-medium text-slate-800"
						onclick={() =>
							(openMobileSection =
								openMobileSection === "company" ? null : "company")}
					>
						<span>Company</span>
						<span>{openMobileSection === "company" ? "−" : "+"}</span>
					</button>
					{#if openMobileSection === "company"}
						<div class="flex flex-col gap-2 pb-3 pl-4 text-xs text-slate-600">
							{#each companyLinks as item}
								<a href={item.href} onclick={closeAll} class="py-1 hover:text-[#387BFE]"
									>{item.label}</a
								>
							{/each}
						</div>
					{/if}
				</div>
			</div>

			<a
				href="/request-demo"
				onclick={closeAll}
				class="mt-4 block rounded-full bg-[#387BFE] px-6 py-2.5 text-center text-sm font-medium text-white sm:hidden"
			>
				Request Demo
			</a>
		</div>
	{/if}
</header>

<style>
	.logo {
		width: clamp(100px, 10vw, 180px);
	}
	.nav-link {
		cursor: pointer;
		white-space: nowrap;
		border-radius: 9999px;
		padding: 6px 10px;
		transition:
			background-color 150ms ease,
			color 150ms ease;
	}
	@media (min-width: 1280px) {
		.nav-link {
			padding: 6px 16px;
		}
	}
	.nav-link:not(.menu-active):hover,
	.nav-group:hover > .nav-link,
	.menu-active {
		background-color: #eff6ff;
		color: #3b82f6;
		font-weight: 500;
	}
	.nav-group::after {
		content: "";
		position: absolute;
		left: 0;
		right: 0;
		bottom: -36px;
		height: 36px;
	}
	.mega {
		position: fixed;
		top: 56px;
		left: 0;
		right: 0;
		z-index: 50;
		padding-top: 16px;
	}
	.mega-box {
		width: 100%;
		overflow: hidden;
		border-bottom-left-radius: 1rem;
		border-bottom-right-radius: 1rem;
		background: #fff;
		box-shadow: 0 12px 28px rgba(15, 23, 42, 0.12);
	}
	.mega-footer {
		display: flex;
		width: 100%;
		justify-content: center;
		background: #f5f5f5;
		padding: 16px 0;
	}
	.mega-footer-inner {
		display: flex;
		width: 100%;
		max-width: 1200px;
		align-items: center;
		gap: 40px;
		padding: 0 32px;
	}
	.mega-footer-sep {
		height: 16px;
		width: 1px;
		background: #000;
	}
	.bottom-link {
		color: #000;
		font-weight: 400;
		transition: color 200ms ease;
	}
	.bottom-link:hover {
		color: #3b82f6;
	}
	.solution-item {
		display: flex;
		align-items: center;
		gap: 12px;
		border-radius: 6px;
		padding: 8px;
		font-size: 14px;
		color: #111827;
		transition: color 150ms ease;
	}
	.solution-item:hover,
	.menu-activefeature {
		color: #3b82f6;
		font-weight: 500;
	}
	.solution-item:hover .solution-icon,
	.solution-industry:hover .solution-icon-functional,
	.solution-functional:hover .solution-icon-functional,
	.suite-parent:hover .solution-icon,
	.suite-item:hover .solution-icon,
	.menu-activefeature .solution-icon {
		background-color: #e5e7eb;
	}
	.solution-industry:hover h5,
	.solution-functional:hover h4,
	.menu-activefunctional h4,
	.menu-activefunctional h5 {
		color: #3b82f6;
	}
	.solution-icon {
		display: flex;
		height: 36px;
		width: 36px;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		border-radius: 7px;
		background-color: #f3f3f3;
	}
	.solution-icon-functional {
		display: flex;
		height: 50px;
		width: 50px;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
		border-radius: 7px;
		background-color: #f3f3f3;
	}
	.suite-row {
		display: flex;
		align-items: center;
		gap: 24px;
		border-radius: 12px;
		background: #f9fafa;
		padding: 12px 16px;
	}
	.suite-parent {
		display: flex;
		align-items: center;
		gap: 12px;
		padding-right: 8px;
	}
	.suite-parent-title {
		white-space: nowrap;
		font-size: 16px;
		font-weight: 500;
		color: #000;
	}
	.suite-parent:hover .suite-parent-title {
		color: #3b82f6;
	}
	.suite-divider {
		height: 40px;
		width: 1px;
		flex-shrink: 0;
		background: #e1e1e1;
	}
	.suite-children {
		display: flex;
		flex: 1;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px 32px;
	}
	.suite-item {
		display: flex;
		align-items: center;
		gap: 12px;
		white-space: nowrap;
		font-size: 14px;
		font-weight: 400;
		color: #000;
		transition: color 150ms ease;
	}
	.suite-item:hover {
		color: #3b82f6;
	}
</style>
