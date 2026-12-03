<script lang="ts">
	import { onMount } from 'svelte';
	import ResourceSection from '$lib/components/ResourceSection.svelte';
	import { defaultArticles } from '$lib/resource-samples.js';
	let { data }: { data: any } = $props();
	import araiLogo from '$lib/assets/ARAI_Prod_5337c82b11.svg';
	import lucidLogo from '$lib/assets/lucid_Prod_b88ebee452.svg';
	import hondaLogo from '$lib/assets/honda_Prod_d8d83ccd42.svg';
	import toyotaLogo from '$lib/assets/Toyoto_Prod_f4cf5a5366.svg';
	import utacLogo from '$lib/assets/utac_Prod_1446220bd8.svg';

	const stages = [
		{ label: 'Project & Requirement' },
		{ label: 'Test Planning' },
		{ label: 'Scheduling & Resource Allocation' },
		{ label: 'Test Execution' },
		{ label: 'Test Data Management' },
		{ label: 'Automated Reporting' }
	];

	const stageDescriptions = [
		'Centralize program scope, requirements, ownership, and sign-off in one shared workspace.',
		'Build traceable verification plans that connect requirements to tests and milestones.',
		'Maximize Your Data Control,Met-Data rich\nknowledge repository & Any data file\nformat or size',
		'Coordinate test execution across teams and capture results as the work happens.',
		'Keep test results, issues, samples, and supporting files connected and searchable.',
		'Create consistent, up-to-date program reports from live test and lab data.'
	];

	// â”€â”€ Animated isometric diagram (images live in /static/images) â”€â”€
	const BASE = { src: '/images/base2.png', w: 632, h: 393, bg: '#15233E' };
	const DIM = 0.04;

	type DiagramItem = {
		id: string;
		label: string;
		src: string;
		x: number;
		y: number;
		w: number;
		scale: number;
		lift: number;
	};

	// Pixel-aligned with base2.png (632 x 393). Order = order of `stages`.
	const diagramItems: DiagramItem[] = [
		{
			id: '227',
			label: 'Project & Requirement',
			src: '/images/group-227.png',
			x: 91,
			y: 53,
			w: 158,
			scale: 1.04,
			lift: 4
		},
		{
			id: '226',
			label: 'Test Planning',
			src: '/images/group-226.png',
			x: 9,
			y: 150,
			w: 158,
			scale: 1.04,
			lift: 4
		},
		{
			id: '221',
			label: 'Scheduling & Resource Allocation',
			src: '/images/group-221.png',
			x: 120,
			y: 273,
			w: 158,
			scale: 1.04,
			lift: 4
		},
		{
			id: '222',
			label: 'Test Execution',
			src: '/images/group-222.png',
			x: 343,
			y: 268,
			w: 158,
			scale: 1.04,
			lift: 4
		},
		{
			id: '225',
			label: 'Test Data Management',
			src: '/images/group-225.png',
			x: 456,
			y: 173,
			w: 158,
			scale: 1.04,
			lift: 4
		},
		{
			id: '223',
			label: 'Automated Reporting',
			src: '/images/group-223.png',
			x: 373,
			y: 32,
			w: 158,
			scale: 1.04,
			lift: 4
		}
	];

	const pct = (v: number, total: number) => `${(v / total) * 100}%`;

	let hovered = $state<number | null>(null);
	let activeStage = $state(2);
	let stageAutoPlaying = $state(false);
	const activeDiagramIndex = $derived(stageAutoPlaying ? activeStage : (hovered ?? activeStage));
	const stateOf = (i: number) =>
		i < activeStage ? 'completed' : i === activeStage ? 'active' : 'upcoming';

	let stageSection: HTMLElement | undefined;
	let stageList: HTMLElement | undefined;
	let mobileStageList: HTMLElement | undefined;
	let stageTrack: HTMLElement | undefined;
	let stageContent: HTMLElement | undefined;
	let stageDesktop = false;
	let stagePinTop = 0;
	let stageScrollFrame = 0;
	let stagePlaybackTimer = 0;
	let stageApproach: -1 | 0 | 1 = 0;
	let stageAwaitingExit = false;
	let stageScrollStyle: { overflow: string; scrollbarGutter: string } | undefined;
	const stagePlaybackDelay = 750;

	function selectStage(index: number) {
		if (!stageAutoPlaying) activeStage = index;
	}

	function stopStagePlayback() {
		window.clearTimeout(stagePlaybackTimer);
		stagePlaybackTimer = 0;
		stageAutoPlaying = false;
		hovered = null;
		stageApproach = 0;
		if (stageScrollStyle) {
			const root = document.documentElement;
			root.style.overflow = stageScrollStyle.overflow;
			root.style.scrollbarGutter = stageScrollStyle.scrollbarGutter;
			stageScrollStyle = undefined;
		}
	}

	function startStagePlayback(scrollTop: number) {
		stageAutoPlaying = true;
		stageAwaitingExit = true;
		stageApproach = 0;
		hovered = null;
		activeStage = 0;
		const root = document.documentElement;
		stageScrollStyle = {
			overflow: root.style.overflow,
			scrollbarGutter: root.style.scrollbarGutter
		};
		root.style.scrollbarGutter = 'stable';
		root.style.overflow = 'hidden';
		window.scrollTo({ top: scrollTop, behavior: 'instant' });
		const advance = () => {
			const nextStage = activeStage + 1;
			if (nextStage >= stages.length) {
				stopStagePlayback();
				return;
			}
			activeStage = nextStage;
			stagePlaybackTimer = window.setTimeout(advance, stagePlaybackDelay);
		};
		stagePlaybackTimer = window.setTimeout(advance, stagePlaybackDelay);
	}

	function measureStageScroll() {
		if (!stageTrack || !stageContent) return;
		stageDesktop = window.matchMedia('(min-width: 1024px)').matches;
		if (!stageDesktop && stageAutoPlaying) stopStagePlayback();
		stagePinTop = document.querySelector('header')?.getBoundingClientRect().height ?? 0;
		const availableHeight = Math.max(1, window.innerHeight - stagePinTop);
		const contentZoom = Number.parseFloat(getComputedStyle(stageContent).zoom) || 1;
		const contentHeight = stageContent.offsetHeight * contentZoom;
		const scale = Math.min(1, availableHeight / Math.max(1, contentHeight));
		stageTrack.style.setProperty('--stage-pin-top', `${stagePinTop}px`);
		stageTrack.style.setProperty('--stage-panel-height', `${contentHeight * scale}px`);
		stageTrack.style.setProperty('--stage-content-scale', `${scale}`);
		syncStageToScroll();
	}

	function syncStageToScroll() {
		if (stageScrollFrame) return;
		stageScrollFrame = requestAnimationFrame(() => {
			stageScrollFrame = 0;
			if (!stageSection || !stageList) return;
			if (stageDesktop && stageTrack) {
				const bounds = stageTrack.getBoundingClientRect();
				const distance = stagePinTop - bounds.top;
				const scrollTop = window.scrollY - distance;
				if (stageAutoPlaying) {
					if (Math.abs(distance) > 1) {
						window.scrollTo({ top: scrollTop, behavior: 'instant' });
					}
					return;
				}
				if (stageAwaitingExit) {
					// Finish leaving this section before allowing another entry to replay it.
					if (bounds.bottom <= stagePinTop || bounds.top >= window.innerHeight) {
						stageAwaitingExit = false;
						stageApproach = bounds.bottom <= stagePinTop ? 1 : -1;
					}
					return;
				}
				if ((stageApproach === -1 && distance >= 0) || (stageApproach === 1 && distance <= 0)) {
					startStagePlayback(scrollTop);
				} else if (distance < -2) {
					stageApproach = -1;
				} else if (distance > 2) {
					stageApproach = 1;
				}
				return;
			}
			const sectionBounds = stageSection.getBoundingClientRect();
			if (sectionBounds.bottom <= 0 || sectionBounds.top >= window.innerHeight) return;
			const activeList = mobileStageList ?? stageList;
			const focusLine = window.innerHeight * 0.44;
			const points = Array.from(activeList.querySelectorAll<HTMLElement>('[data-stage-index]'));
			let nearest = activeStage;
			let nearestDistance = Number.POSITIVE_INFINITY;
			for (const point of points) {
				const bounds = point.getBoundingClientRect();
				if (bounds.bottom <= 0 || bounds.top >= window.innerHeight) continue;
				const distance = Math.abs(bounds.top + bounds.height / 2 - focusLine);
				if (distance < nearestDistance) {
					nearestDistance = distance;
					nearest = Number(point.dataset.stageIndex);
				}
			}
			if (nearestDistance < Number.POSITIVE_INFINITY) activeStage = nearest;
		});
	}

	// â”€â”€ Hero rotating highlight â”€â”€
	const heroHighlights = [
		'12+ customer deployments across 3 continents',
		"4 of the world's top automotive OEMs",
		'7 capability groups in one platform'
	];
	let heroHighlightIndex = $state(0);

	// â”€â”€ Capability carousel â”€â”€
	let capabilityIndex = $state(0);
	let viewportWidth = $state(1280);
	const visibleSlots = $derived(viewportWidth < 640 ? 2.22 : viewportWidth < 1024 ? 2 : 3.58);
	const maxCapabilityIndex = $derived.by(() =>
		Math.max(0, Math.ceil(capabilities.length - visibleSlots))
	);
	const clampedCapabilityIndex = $derived(Math.min(capabilityIndex, maxCapabilityIndex));
	const effectiveSlideOffset = $derived.by(() =>
		Math.min(clampedCapabilityIndex, Math.max(0, capabilities.length - visibleSlots))
	);
	const canGoPrev = $derived(clampedCapabilityIndex > 0);
	const canGoNext = $derived(clampedCapabilityIndex < maxCapabilityIndex);

	// â”€â”€ Testimonials â”€â”€
	const testimonials = [
		{
			quote:
				"Calspan's experience working with 12th Wonder / TITAN has been incredibly collaborative, timely, and effective. From the outset, their team took the time to understand our unique needs as a testing lab catering to various customers, ensuring that the data management and report generation database were tailored to our work processes. Their responsiveness and pragmatic approach made the development process smooth, with clear communication and timely adjustments along the way. The database is a robust and efficient system that has streamlined our operations, allowing us to manage test data more effectively and generate reports with ease in a timely fashion. We truly appreciate their expertise and dedication to delivering this solution.",
			name: 'Sara Juico',
			role: 'Customer Program Manager'
		},
		{
			quote:
				'Im Craig Markusic, former Side Impact Technical Leader at Honda R&D. 12th Wonder developed a custom software solution that streamlined our complex development process, enabling better tracking, communication and milestone management. They deeply understood our needs, delivering a flexible and efficient system. Their innovative, personalized approach greatly improved our workflow I highly recommend 12th Wonder to any team needing smarter project execution.',
			name: 'Craig Markusic',
			role: 'Technical Leader'
		}
	];
	let testimonialIndex = $state(0);

	function cycleTestimonial(direction: number) {
		testimonialIndex = (testimonialIndex + direction + testimonials.length) % testimonials.length;
	}

	// â”€â”€ Org-card hover content â”€â”€
	const orgHoverPoints: Record<string, string[]> = {
		OEM: [
			'DVP traceability end-to-end',
			'Cross-program scheduling & utilization',
			'Test article & BOM management'
		],
		'TIER 1': [
			'Customer program segregation',
			'OEM-ready reporting & status views',
			'Audit trail per customer program'
		],
		TIC: [
			'Multi-customer data segregation',
			'Customer booking & request portal',
			'Utilization tracking & cost management'
		],
		'PROVING\nGROUND': [
			'Asset & facility rental management',
			'Multi-customer booking portal',
			'Equipment OEE & maintenance tracking'
		]
	};

	onMount(() => {
		if (data?.preview) return;
		const syncViewportWidth = () => {
			viewportWidth = window.innerWidth;
		};
		syncViewportWidth();
		const highlightTimer = window.setInterval(() => {
			heroHighlightIndex = (heroHighlightIndex + 1) % heroHighlights.length;
		}, 1500);
		window.addEventListener('scroll', syncStageToScroll, { passive: true });
		window.addEventListener('resize', measureStageScroll);
		window.addEventListener('resize', syncViewportWidth);
		const stageResizeObserver = new ResizeObserver(measureStageScroll);
		if (stageContent) stageResizeObserver.observe(stageContent);
		const header = document.querySelector('header');
		if (header) stageResizeObserver.observe(header);
		measureStageScroll();
		return () => {
			window.clearInterval(highlightTimer);
			window.removeEventListener('scroll', syncStageToScroll);
			window.removeEventListener('resize', measureStageScroll);
			window.removeEventListener('resize', syncViewportWidth);
			stageResizeObserver.disconnect();
			if (stageScrollFrame) cancelAnimationFrame(stageScrollFrame);
			stopStagePlayback();
		};
	});

	const capabilities = [
		{
			title: 'Project\nManagement',
			img: '/images/dashboard.png',
			alt: 'Project Management dashboard',
			active: false
		},
		{
			title: 'Verification Plan',
			img: '/images/verification.png',
			alt: 'Verification Plan interface',
			active: false
		},
		{
			title: 'Scheduling',
			img: '/images/scheduling.png',
			alt: 'Scheduling Gantt view',
			active: false
		},
		{
			title: 'Equipment\nManagement',
			img: '/images/image (15).png',
			alt: 'Equipment Management details',
			active: false
		},
		{
			title: 'Issue\nManagement',
			img: '/images/Issue.png',
			alt: 'Issue Management interface',
			active: false
		},
		{
			title: 'Booking\nManagement',
			img: '/images/Booking.png',
			alt: 'Booking Management interface',
			active: false
		}
	];

	const orgCards = [
		{
			badge: 'OEM',
			href: 'https://testlifecycle.com/platform/OEMs',
			badgeBoxClass:
				'h-[52px] w-[96px] sm:h-[80px] sm:w-[148px] lg:h-[64px] lg:w-[116px] xl:h-[80px] xl:w-[148px]',
			badgeTextClass:
				'font-anonymous-pro font-normal text-[28px] leading-none tracking-[0.02em] sm:text-[48px] lg:text-[38px] xl:text-[48px]',
			title: 'OEM & Vehicle\nManufacturer',
			description:
				'For OEMs managing DVP-driven test programs across engineering teams, test cells, and test articles.',
			diagonalArrow: false
		},
		{
			badge: 'TIER 1',
			href: 'https://testlifecycle.com/platform/SCM',
			badgeBoxClass:
				'h-[52px] w-[136px] sm:h-[80px] sm:w-[228px] lg:h-[64px] lg:w-[164px] xl:h-[80px] xl:w-[228px]',
			badgeTextClass:
				'font-anonymous-pro font-normal text-[24px] leading-none tracking-[0.04em] sm:text-[48px] lg:text-[34px] xl:text-[48px]',
			title: 'Tier 1 & Component\nSupplier',
			description:
				'Same core as OEM — plus customer-facing test program visibility and traceability reporting for your OEM customers.',
			diagonalArrow: false
		},
		{
			badge: 'TIC',
			href: 'https://testlifecycle.com/platform/TIC',
			badgeBoxClass:
				'h-[52px] w-[96px] sm:h-[80px] sm:w-[148px] lg:h-[64px] lg:w-[116px] xl:h-[80px] xl:w-[148px]',
			badgeTextClass:
				'font-anonymous-pro font-normal text-[28px] leading-none tracking-[0.02em] sm:text-[48px] lg:text-[38px] xl:text-[48px]',
			title: 'TIC Lab &\nCertification Body',
			description:
				'For TIC labs and certification bodies managing test programs, customer requests, resource utilization, and costs across multiple customers.',
			diagonalArrow: false
		},
		{
			badge: 'PROVING\nGROUND',
			href: 'https://testlifecycle.com/platform/proving-ground',
			badgeBoxClass:
				'h-[56px] w-[104px] sm:h-[86px] sm:w-[166px] lg:h-[68px] lg:w-[132px] xl:h-[86px] xl:w-[166px]',
			badgeTextClass:
				'font-mono-label font-semibold text-[15px] leading-[1.15] tracking-[0.04em] sm:text-[24px] lg:text-[18px] xl:text-[24px]',
			title: 'Proving Ground &\nTest Facility',
			description:
				'For proving grounds managing multi-customer equipment, track bookings, and asset maintenance across large physical estates.',
			diagonalArrow: false
		}
	];


</script>

<svelte:head>
	<title>TITAN | Test & Validation Program Management</title>
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link
		href="https://fonts.googleapis.com/css2?family=Anonymous+Pro:wght@400;700&family=IBM+Plex+Mono:wght@400;500;600&family=Montserrat:wght@600;700&family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&display=swap"
		rel="stylesheet"
	/>
</svelte:head>

{#snippet problemVisual(i: number)}
	{@const captions = [
		[
			'Durability team books Chamber 2 for Tuesday',
			'EMC team books the same slot. Neither can see the other',
			'Chamber 2 is over-booked while Chamber 3 sits empty'
		],
		[
			'A test fails. The result is saved in a spreadsheet',
			'The issue and the sample sit in other tools, with no link back',
			'Someone pastes it all into a report by hand, every week'
		],
		[
			'Testing starts to fall behind the plan',
			'The status report still says green',
			'Leadership finds out near SOP, with no time left to recover'
		]
	][i]}
	<div
		class="problem-visual"
		role="img"
		aria-label={[
			'Climate Chamber double booking',
			'No link between tools',
			'DVP Program X slippage'
		][i]}
	>
		<div class="problem-dots" aria-hidden="true">
			<i class="dot-one"></i><i class="dot-two"></i><i class="dot-three"></i>
		</div>
		{#if i === 0}
			<strong class="visual-title">Climate Chamber 2 Â· Tue 09:00â€“17:00</strong>
			<div class="schedule-outline"></div>
			<div class="schedule-chip chip-one">Durability team Â· Seat test</div>
			<div class="schedule-chip chip-two">EMC team Â· Radiated test</div>
			<div class="clash-pill">Clash</div>
			<div class="schedule-stats">
				<span>Chamber 2</span><i></i><b>140%</b><span>Chamber 3</span><i></i><b>0% idle</b>
			</div>
		{:else if i === 1}
			<div class="no-link">Ã— no link between them</div>
			<div class="source-card source-one">
				<small>Excel Â· Results</small><b>Test 42 Â· FAIL</b>
			</div>
			<div class="source-card source-two"><small>Jira Â· Issues</small><b>Issue #214</b></div>
			<div class="source-card source-three"><small>Drive Â· Samples</small><b>Sample S-07</b></div>
			<div class="report-card">
				<b>Weekly test report</b>
				<div class="report-bars"><i></i><i></i><i></i></div>
				<small>Copied by hand Â· every week</small>
			</div>
		{:else}
			<strong class="visual-title">DVP Â· Program X</strong>
			<div class="timeline-labels"><span>Start</span><span>DV</span><span>SOP</span></div>
			<div class="timeline-row"><span>Plan</span><i><b class="plan-progress"></b></i></div>
			<div class="timeline-row"><span>Actual</span><i><b class="actual-progress"></b></i></div>
			<div class="timeline-status">
				<span>Status</span><b class="status-on">â— On track</b><b class="status-late"
					>â— 6 weeks late Â· SOP at risk</b
				>
			</div>
		{/if}
		<div class="visual-caption" aria-hidden="true">
			<div class="caption-one"><b>1</b><span>{captions[0]}</span></div>
			<div class="caption-two"><b>2</b><span>{captions[1]}</span></div>
			<div class="caption-three"><b>3</b><span>{captions[2]}</span></div>
		</div>
	</div>
{/snippet}

{#snippet logoGroup(hidden: boolean)}
	<div
		class="logo-marquee__group flex shrink-0 items-center justify-around gap-x-12 px-6 sm:gap-x-16 sm:px-8"
		aria-hidden={hidden}
	>
		<span
			class="text-[24px] font-extrabold tracking-[0.04em] text-[#111827] uppercase sm:text-[28px]"
			>YAMAHA</span
		>

		<span
			class="inline-flex flex-col items-center border-2 border-[#111827] px-3 py-1 text-[14px] font-extrabold leading-tight tracking-[0.06em] text-[#111827] uppercase sm:text-[15px]"
		>
			<span>MasterCraft</span>
		</span>

		<span
			class="text-[20px] font-semibold tracking-[0.18em] text-[#1F2937] uppercase sm:text-[22px]"
			>BRUNSWICK</span
		>

		<img
			src={araiLogo}
			alt={hidden ? '' : 'ARAI'}
			class="h-[38px] w-auto shrink-0 object-contain brightness-0 sm:h-[44px]"
		/>
		<img
			src={lucidLogo}
			alt={hidden ? '' : 'Lucid'}
			class="h-[24px] w-auto shrink-0 object-contain brightness-0 sm:h-[28px]"
		/>
		<img
			src={hondaLogo}
			alt={hidden ? '' : 'Honda'}
			class="h-[40px] w-auto shrink-0 object-contain brightness-0 sm:h-[46px]"
		/>

		<span
			class="inline-flex items-center gap-2 text-[20px] font-bold tracking-[0.12em] text-[#111827] uppercase sm:text-[22px]"
		>
			<span
				class="inline-flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-[#111827] text-[14px] font-extrabold"
				>A</span
			>
			ATHER
		</span>

		<img
			src={toyotaLogo}
			alt={hidden ? '' : 'Toyota'}
			class="h-[40px] w-auto shrink-0 object-contain brightness-0 sm:h-[46px]"
		/>
		<img
			src={utacLogo}
			alt={hidden ? '' : 'UTAC'}
			class="h-[30px] w-auto shrink-0 object-contain brightness-0 sm:h-[34px]"
		/>
	</div>
{/snippet}

<div class="titan-page titan-page--try3 bg-white text-[#13213C] overflow-x-clip">
	<!-- 
       SECTION 1 HERO
       -->
	<section
		class="hero-gradient relative overflow-hidden pt-[48px] pb-0 sm:pt-[64px] lg:pt-[clamp(60px,6.11vw,88px)] lg:pb-[clamp(60px,6.11vw,88px)]"
	>
		<div class="hero-fluted pointer-events-none absolute inset-0" aria-hidden="true"></div>

		<div class="relative w-full">
			<div
				class="flex flex-col items-start gap-8 sm:gap-10 lg:flex-row lg:items-center lg:justify-between lg:gap-0"
			>
				<!-- Left Copy (starts after bar 1, ends 1 bar before dashboard image) -->
				<div class="w-full px-6 sm:px-8 lg:w-[66.6667%] lg:pl-[5vw] lg:pr-0">
					<div
						class="hero-anim hero-anim--eyebrow mb-3 flex items-center gap-2.5 lg:mb-[1.25vw] lg:gap-[0.83vw]"
					>
						<span
							class="inline-block h-[13px] w-[13px] shrink-0 bg-[#F55A5E] lg:h-[max(11px,0.97vw)] lg:w-[max(11px,0.97vw)]"
						></span>
						<span
							class="font-mono-label min-w-0 overflow-hidden whitespace-nowrap text-[clamp(10px,2.85vw,14px)] leading-[1.3] tracking-[0.02em] text-[#10173F] lg:text-[max(11.5px,0.95vw)]"
						>
							{#key heroHighlightIndex}
								<span class="hero-highlight-line inline-block whitespace-nowrap">
									{heroHighlights[heroHighlightIndex]}
								</span>
							{/key}
						</span>
					</div>

					<h1
						class="hero-anim hero-anim--title mb-3.5 text-[clamp(14.5px,4.05vw,25px)] font-bold leading-[1.18] tracking-[-0.025em] text-[#14213D] md:text-[clamp(25px,3.2vw,32px)] lg:mb-[1.4vw] lg:whitespace-nowrap lg:leading-[1.14] lg:text-[2.8vw]"
					>
						Stop Running Test &amp; Validation Programs<br class="hidden lg:inline" />
						and<br class="lg:hidden" />
						Lab Operations across 5 Different Tools.
					</h1>

					<p
						class="hero-anim hero-anim--subtitle mb-5 max-w-[90%] text-[clamp(13px,3.3vw,18px)] leading-[1.52] text-[#4B5565] sm:max-w-[560px] md:max-w-[640px] lg:mb-[1.95vw] lg:max-w-none lg:text-[max(13px,1.11vw)] lg:leading-[1.58]"
					>
						<strong class="font-bold text-[#6B7280]">TITAN</strong> connects planning, scheduling,
						execution and data in one platform, so<br class="hidden lg:inline" />
						test &amp; validation teams at engineering organizations run programs with full<br
							class="hidden lg:inline"
						/>
						visibility, from DVP to sign-off.
					</p>

					<div class="hero-anim hero-anim--cta text-left">
						<a
							href="/contact-us"
							class="button-roll inline-flex h-[40px] min-w-[140px] items-center justify-center rounded-[2px] bg-[#0051FF] px-[22px] text-[12.5px] font-bold uppercase tracking-[0.08em] text-white transition-colors hover:bg-[#3C7AFF] sm:h-[44px] sm:min-w-[160px] sm:px-[26px] sm:text-[14px] lg:h-[max(38px,3.33vw)] lg:min-w-[max(138px,12vw)] lg:px-[max(20px,1.95vw)] lg:text-[max(11.5px,0.98vw)]"
						>
							<span class="cta-button__window block"
								><span class="cta-button__label">BOOK A DEMO</span><span
									class="cta-button__label cta-button__label--next"
									aria-hidden="true">BOOK A DEMO</span
								></span
							>
						</a>
					</div>
				</div>

				<!-- Right Dashboard Preview (centered & flush-bottom on mobile; 1-bar gap & right-bleed on lg+) -->
				<div class="mx-auto w-[82%] sm:w-[78%] md:w-[68%] md:max-w-[620px] lg:mx-0 lg:ml-auto lg:w-[31.6vw] lg:max-w-none lg:shrink-0">
					<div
						class="hero-anim hero-anim--card overflow-hidden border border-b-0 border-[#E2E8F0] bg-white shadow-[0_20px_50px_rgba(19,33,60,0.1)] lg:border-b lg:border-r-0"
					>
						<img
							src="/images/heromobile.png"
							alt="TITAN Verification Plan dashboard"
							class="block w-full h-auto object-cover object-left-top lg:hidden"
						/>
						<img
							src="/images/hero.png"
							alt="TITAN Verification Plan dashboard"
							class="hidden w-full h-auto object-cover object-left-top lg:block"
						/>
					</div>
				</div>
			</div>
		</div>
	</section>

	<!-- 
       SECTION 2 Â· CUSTOMER LOGO STRIP
       -->
	<section class="customer-logo-section bg-white py-10 lg:border-b lg:border-[#CBD5E1] lg:py-12">
		<div class="w-full">
			<p class="mb-8 px-5 text-center text-[17px] font-medium text-[#1D5BF0] sm:text-[20px]">
				Trusted by global R&amp;D labs
			</p>

			<div class="logo-marquee overflow-hidden py-2" aria-label="Trusted customer logos">
				<div class="logo-marquee__track flex w-max items-center">
					{@render logoGroup(false)}
					{@render logoGroup(true)}
				</div>
			</div>
		</div>
	</section>

	<!-- 
       SECTION 3 Â· SPREADSHEETS & EMAIL CEILING
        -->
	<section class="bg-white">
		<div
			class="dot-grid-light mx-4 max-w-[1280px] border-x border-t border-[#CBD5E1] sm:mx-6 md:mx-8 lg:mx-auto lg:border-t-0 lg:max-w-[90vw]"
		>
			<!-- Heading -->
			<div class="px-4 pt-[44px] pb-[34px] text-center sm:px-6 md:pt-[56px] md:pb-[40px] lg:pt-[60px] lg:pb-[44px] xl:pt-[76px] xl:pb-[56px]">
				<h2
					class="mx-auto max-w-[740px] text-[clamp(14.5px,4.15vw,26px)] font-bold leading-[1.24] tracking-[-0.03em] text-[#64748B] md:text-[26px] lg:max-w-[780px] lg:text-[30px] xl:text-[34px]"
				>
					Test operations running on
					<strong class="font-semibold text-[#2D3748]">
						spreadsheets<br class="lg:hidden" />
						and email<br class="hidden lg:block" />
						reach a ceiling.
					</strong>
					The symptoms<br class="lg:hidden" />
					are predictable.
				</h2>
			</div>

			<!-- 3-Column Grid (horizontal scroll on mobile & tablet, 3-col grid on lg+) -->
			<div
				class="problem-scroll flex snap-x snap-mandatory divide-x divide-[#CBD5E1] overflow-x-auto lg:grid lg:grid-cols-3 lg:overflow-visible"
			>
				<!-- Col 1 -->
				<div
					class="problem-column flex w-[68%] min-w-[252px] shrink-0 snap-start flex-col justify-between px-4 pb-[40px] pt-2 sm:px-6 md:w-[46%] lg:w-auto lg:min-w-0 lg:shrink lg:px-6 lg:pb-[64px] xl:px-9 xl:pb-[88px]"
				>
					<div>
						<div
							class="problem-icon problem-icon--calendar mb-4 h-[32px] w-[32px] md:mb-5 md:h-[36px] md:w-[36px] lg:mb-7 lg:h-[40px] lg:w-[40px]"
							style="--problem-icon: url('/images/image (7).png');"
						>
							<img
								src="/images/image (7).png"
								alt="Scheduling chaos icon"
								class="h-full w-full object-contain"
							/>
						</div>
						<h3 class="mb-2 text-[16px] font-semibold tracking-[-0.01em] text-[#14213D] md:text-[18px] lg:mb-3 lg:text-[17.5px] xl:text-[19px]">
							Scheduling chaos
						</h3>
						<p class="mb-6 text-[11.5px] leading-[1.45] text-[#76879B] sm:text-[13px] md:text-[14.5px] md:leading-[1.55] lg:mb-8 lg:text-[15px] lg:leading-[1.6] xl:text-[17px]">
							Double-booking, no cross-team visibility, no resource utilization data. Labs sit idle
							or over-committed with no way to see which.
						</p>
					</div>
					<div class="overflow-hidden rounded-[4px] border border-[#E2E8F0] bg-white">
						{@render problemVisual(0)}
					</div>
				</div>

				<!-- Col 2 -->
				<div
					class="problem-column flex w-[68%] min-w-[252px] shrink-0 snap-start flex-col justify-between px-4 pb-[40px] pt-2 sm:px-6 md:w-[46%] lg:w-auto lg:min-w-0 lg:shrink lg:px-6 lg:pb-[64px] xl:px-9 xl:pb-[88px]"
				>
					<div>
						<div
							class="problem-icon problem-icon--database mb-4 h-[32px] w-[32px] md:mb-5 md:h-[36px] md:w-[36px] lg:mb-7 lg:h-[40px] lg:w-[40px]"
							style="--problem-icon: url('/images/image (6).png');"
						>
							<img
								src="/images/image (6).png"
								alt="Fragmented data icon"
								class="h-full w-full object-contain"
							/>
						</div>
						<h3 class="mb-2 text-[16px] font-semibold tracking-[-0.01em] text-[#14213D] md:text-[18px] lg:mb-3 lg:text-[17.5px] xl:text-[19px]">
							Fragmented data
						</h3>
						<p class="mb-6 text-[11.5px] leading-[1.45] text-[#76879B] sm:text-[13px] md:text-[14.5px] md:leading-[1.55] lg:mb-8 lg:text-[15px] lg:leading-[1.6] xl:text-[17px]">
							Test results, issues, and assets live in separate tools with no traceability between
							them. Every report is built by hand from multiple sources.
						</p>
					</div>
					<div class="overflow-hidden rounded-[4px] border border-[#E2E8F0] bg-white">
						{@render problemVisual(1)}
					</div>
				</div>

				<!-- Col 3 -->
				<div
					class="problem-column flex w-[68%] min-w-[252px] shrink-0 snap-start flex-col justify-between px-4 pb-[40px] pt-2 sm:px-6 md:w-[46%] lg:w-auto lg:min-w-0 lg:shrink lg:px-6 lg:pb-[64px] xl:px-9 xl:pb-[88px]"
				>
					<div>
						<div
							class="problem-icon problem-icon--grid mb-4 h-[32px] w-[32px] md:mb-5 md:h-[36px] md:w-[36px] lg:mb-7 lg:h-[40px] lg:w-[40px]"
							style="--problem-icon: url('/images/image (5).png');"
						>
							<img
								src="/images/image (5).png"
								alt="DVP slippage icon"
								class="h-full w-full object-contain"
							/>
						</div>
						<h3 class="mb-2 text-[16px] font-semibold tracking-[-0.01em] text-[#14213D] md:text-[18px] lg:mb-3 lg:text-[17.5px] xl:text-[19px]">
							DVP slippage
						</h3>
						<p class="mb-6 text-[11.5px] leading-[1.45] text-[#76879B] sm:text-[13px] md:text-[14.5px] md:leading-[1.55] lg:mb-8 lg:text-[15px] lg:leading-[1.6] xl:text-[17px]">
							No real-time view of program status against the design verification plan. Leadership
							finds out late, when there's no time to recover.
						</p>
					</div>
					<div class="overflow-hidden rounded-[4px] border border-[#E2E8F0] bg-white">
						{@render problemVisual(2)}
					</div>
				</div>
			</div>
		</div>
	</section>

	<!-- â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
       SECTION 4 Â· STAGES CONNECTED (DARK NAVY)
       â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• -->
	<div bind:this={stageTrack} class="stage-scroll-track">
		<section bind:this={stageSection} class="stage-panel relative text-white">
			<div
				class="mx-4 h-full max-w-[1280px] border-x border-[#45536a] sm:mx-6 md:mx-8 lg:mx-auto lg:max-w-[90vw]"
			>
				<!-- Mobile & Tablet View (< 1024px): All 6 stages with descriptions & stage logos -->
				<div class="px-5 py-9 sm:px-8 sm:py-11 md:px-10 md:py-12 lg:hidden">
					<h2 class="stage-heading">
						<span>Your test program runs in stages.</span>
						<strong>TITAN connects them.</strong>
					</h2>

					<ul bind:this={mobileStageList} class="mobile-stage-list mt-7 space-y-3.5 sm:mt-8 sm:space-y-4">
						{#each stages as stage, i}
							{@const item = diagramItems[i]}
							{@const state = stateOf(i)}
							<!-- svelte-ignore a11y_no_noninteractive_element_to_interactive_role -->
							<li
								data-stage-index={i}
								role="button"
								tabindex="0"
								aria-pressed={activeStage === i}
								class="mobile-stage-item"
								class:mobile-stage-item--active={state === 'active'}
								class:mobile-stage-item--completed={state === 'completed'}
								onclick={() => selectStage(i)}
								onkeydown={(e) => {
									if (e.key === 'Enter' || e.key === ' ') {
										e.preventDefault();
										selectStage(i);
									}
								}}
							>
								<span class="stage-marker mobile-stage-marker" aria-hidden="true"></span>

								<div class="mobile-stage-card">
									<div class="min-w-0 flex-1">
										<h3 class="mobile-stage-title">{stage.label}</h3>
										<p class="mobile-stage-desc">{stageDescriptions[i]}</p>
									</div>

									<div class="mobile-stage-logo-wrap">
										<img
											src={item.src}
											alt={item.label}
											draggable="false"
											class="mobile-stage-logo"
										/>
									</div>
								</div>
							</li>
						{/each}
					</ul>
				</div>

				<!-- Desktop View (>= 1024px): Unchanged pinned isometric stage experience -->
				<div bind:this={stageContent} class="stage-content hidden lg:block">
					<h2 class="stage-heading">
						<span>Your test program runs in stages.</span>
						<strong>TITAN connects them.</strong>
					</h2>

					<div class="stage-layout">
						<!-- Left: 6 Stages Stepper -->
						<div class="stage-list-column">
							<ul bind:this={stageList} class="stage-list">
								<!-- Blue connector follows the active stage. -->
								<div
									class="stage-line"
									style={`height:calc(${activeStage} * var(--stage-step-height))`}
									aria-hidden="true"
								></div>

								{#each stages as stage, i}
									<!-- svelte-ignore a11y_no_noninteractive_element_to_interactive_role -->
									<li
										data-stage-index={i}
										role="button"
										tabindex="0"
										aria-pressed={activeStage === i}
										class="stage-item"
										class:stage-item--active={stateOf(i) === 'active'}
										class:stage-item--completed={stateOf(i) === 'completed'}
										onclick={() => selectStage(i)}
										onkeydown={(e) => {
											if (e.key === 'Enter' || e.key === ' ') {
												e.preventDefault();
												selectStage(i);
											}
										}}
									>
										<span class="stage-marker" aria-hidden="true"></span>
										<span class="stage-label">{stage.label}</span>
									</li>
								{/each}
							</ul>
						</div>

						<!-- Right: Callout Bubble + Isometric Diagram -->
						<div class="stage-visual">
							{#key activeStage}
								<div class="stage-bubble" aria-live="polite" aria-atomic="true">
									<p>
										{stageDescriptions[activeStage]}
									</p>
									<span class="stage-bubble-pointer" aria-hidden="true"></span>
								</div>
							{/key}

							<div
								class="stage-diagram relative"
								style="aspect-ratio: {BASE.w} / {BASE.h}"
								role="region"
								aria-label="TITAN connected stages isometric diagram"
							>
								<img
									src={BASE.src}
									alt="TITAN connected stages isometric diagram"
									draggable="false"
									class="pointer-events-none absolute inset-0 h-full w-full select-none object-contain"
								/>

								{#each diagramItems as item, i}
									{@const on = activeDiagramIndex === i}
									{@const faded = activeDiagramIndex !== null && !on}
									<div
										role="button"
										tabindex="0"
										aria-label={item.label}
										aria-pressed={on}
										class="absolute cursor-pointer outline-none"
										class:z-20={on}
										style="left: {pct(item.x, BASE.w)}; top: {pct(item.y, BASE.h)}; width: {pct(
											item.w,
											BASE.w
										)};"
										onpointerenter={() => (hovered = i)}
										onpointerleave={() => (hovered = null)}
										onfocus={() => (hovered = i)}
										onblur={() => (hovered = null)}
										onclick={() => selectStage(i)}
										onkeydown={(e) => {
											if (e.key === 'Enter' || e.key === ' ') {
												e.preventDefault();
												selectStage(i);
											}
										}}
									>
										<!-- Dim veil on unselected tiles -->
										<div
											class="pointer-events-none absolute inset-0 transition-opacity duration-700 ease-out motion-reduce:transition-none"
											style="background: {BASE.bg}; opacity: {faded
												? DIM
												: 0}; -webkit-mask: url('{item.src}') center / 100% 100% no-repeat; mask: url('{item.src}') center / 100% 100% no-repeat;"
										></div>

										<!-- Active tile: lifts, scales and glows -->
										<img
											src={item.src}
											alt={item.label}
											draggable="false"
											class="relative block h-auto w-full origin-center select-none will-change-transform transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none {on
												? 'opacity-100 drop-shadow-[0_6px_12px_rgba(7,84,255,0.18)] drop-shadow-[0_2px_4px_rgba(0,0,0,0.12)]'
												: 'opacity-0 drop-shadow-none'}"
											style="transform: {on
												? `translateY(-${item.lift}px) scale(${item.scale})`
												: 'translateY(0) scale(1)'};"
										/>
									</div>
								{/each}
							</div>
						</div>
					</div>
				</div>
			</div>
		</section>
	</div>

	<!-- 
       SECTION 5  DIAGONAL HATCH + CAPABILITY CARDS
        -->
	<section class="bg-white">
		<!-- Diagonal Hatch Divider -->
		<div class="hidden w-full border-b border-[#183A67] lg:block">
			<div class="mx-4 max-w-[1280px] border-x border-[#183A67] sm:mx-6 md:mx-8 lg:mx-auto lg:max-w-[90vw]">
				<div class="hatch-strip h-[68px] w-full lg:h-13"></div>
			</div>
		</div>

		<!-- Capability Container -->
		<div class="ml-4 mr-0 max-w-[1280px] bg-white pb-12 sm:mx-6 md:mx-8 lg:mx-auto lg:pb-[72px] lg:max-w-[90vw]">
			<!-- Header Row -->
			<div class="flex flex-col justify-between gap-6 pl-6 pr-10 pt-17 pb-10 sm:px-6 md:flex-row md:items-end lg:items-start">
				<div>
					<h2
						class="mb-3 text-[24px] font-bold leading-[1.1] tracking-[-0.02em] text-[#000000] sm:text-[40px]"
					>
						Everything you need for your test program
					</h2>
					<p class="max-w-[680px] text-[13px] leading-[1.35] pt-2 text-[#6B7280] sm:pt-3 sm:text-[20px] sm:leading-[1.3]">
						7 capability groups, configured for your organization from DVP planning to customer
						portals and commercial operations.
					</p>
				</div>

				<!-- Arrow Controls -->
				<div class="flex shrink-0 items-center gap-3 md:mt-1.5">
					<button
						type="button"
						aria-label="Previous capabilities"
						disabled={!canGoPrev}
						class="cap-arrow-btn flex h-[42px] w-[42px] items-center justify-center {canGoPrev
							? 'cursor-pointer'
							: 'cursor-default'}"
						onclick={() => {
							if (canGoPrev) capabilityIndex = clampedCapabilityIndex - 1;
						}}
					>
						<svg viewBox="0 0 52 52" fill="none" class="block h-full w-full rotate-180">
							<path
								d="M19 34.25L27.75 25.5L19 16.75L20.75 13.25L33 25.5L20.75 37.75L19 34.25Z"
								fill="currentColor"
							/>
						</svg>
					</button>
					<button
						type="button"
						aria-label="Next capabilities"
						disabled={!canGoNext}
						class="cap-arrow-btn flex h-[42px] w-[42px] items-center justify-center {canGoNext
							? 'cursor-pointer'
							: 'cursor-default'}"
						onclick={() => {
							if (canGoNext) capabilityIndex = clampedCapabilityIndex + 1;
						}}
					>
						<svg viewBox="0 0 52 52" fill="none" class="block h-full w-full">
							<path
								d="M19 34.25L27.75 25.5L19 16.75L20.75 13.25L33 25.5L20.75 37.75L19 34.25Z"
								fill="currentColor"
							/>
						</svg>
					</button>
				</div>
			</div>

			<!-- Sliding Capabilities Carousel (all screen sizes) -->
			<div class="overflow-hidden border-y border-l border-[#CBD5E1] sm:border-r">
				<div
					class="flex transition-transform duration-300 ease-out"
					style="transform: translateX(calc(-100% / {visibleSlots} * {effectiveSlideOffset}));"
				>
					{#each capabilities as card, idx}
						<div class="cap-slide-item shrink-0">
							<div
								class="capability-card relative flex h-[260px] flex-col justify-between overflow-hidden bg-white pt-4 sm:h-[480px] sm:pt-8 md:h-[440px] lg:h-[400px] lg:pt-6 xl:h-[480px] xl:pt-8 {card.active
									? 'border border-[#F55A5E]/60'
									: idx < capabilities.length - 1
										? 'border-r border-[#CBD5E1]'
										: ''}"
							>
								<h3
									class="flex h-[2.4em] shrink-0 items-center px-3 text-[16px] font-light leading-[1.2] tracking-[-0.015em] text-[#000000] whitespace-pre-line sm:px-6 sm:text-[32px] md:text-[28px] lg:px-5 lg:text-[24px] xl:px-6 xl:text-[32px]"
								>
									{card.title}
								</h3>

								<div class="relative mt-2 min-h-0 flex-1 overflow-hidden pl-4 pb-[30px] sm:mt-4 sm:pl-14 sm:pb-[48px] lg:pl-10 xl:pl-14">
									<img src={card.img} alt={card.alt} class="block h-full w-auto max-w-none" />
								</div>

								<!-- Bottom-left Blue Action Square -->
								<span
									class="arrow-square absolute bottom-0 left-0 flex h-[30px] w-[30px] items-center justify-center bg-[#0055FF] text-white sm:h-[48px] sm:w-[48px] {card.active
										? 'is-diagonal'
										: ''}"
									aria-hidden="true"
								>
									<img
										src={card.active ? '/images/Vector (1).svg' : '/images/Vector.svg'}
										alt=""
										class="h-[15px] w-[15px] object-contain sm:h-[24px] sm:w-[24px]"
									/>
								</span>
							</div>
						</div>
					{/each}
				</div>
			</div>
		</div>
	</section>

	<!-- 
       SECTION 6 MID-PAGE GRADIENT BANNER
        -->
	<section
		class="status-banner hero-gradient relative overflow-hidden py-[28px] sm:py-[44px] lg:py-[52px]"
	>
		<div class="hero-fluted pointer-events-none absolute inset-0" aria-hidden="true"></div>

		<div class="relative mx-auto max-w-[1006px] px-7 text-center sm:px-8 lg:px-6">
			<p
				class="status-banner__eyebrow font-anonymous-pro mb-2.5 text-[clamp(9px,2.45vw,14px)] font-light tracking-normal text-[#F15E56] sm:mb-4 sm:text-[clamp(11px,1.35vw,17px)]"
			>
				Stop chasing test status across spreadsheets
			</p>

			<h2
				class="status-banner__heading mb-5 text-[clamp(15px,4.1vw,24px)] font-bold leading-[1.25] tracking-[-0.02em] text-[#10173F] sm:mb-8 sm:text-[clamp(22px,3.125vw,40px)] sm:leading-[1.2]"
			>
				<span class="block whitespace-nowrap"
					>TITAN gives every engineer, lab and supplier one live</span
				>
				<span class="block whitespace-nowrap"
					>view of what’s planned, running, delayed and done.</span
				>
			</h2>

			<a
				href="/contact-us"
				class="status-banner__button button-roll inline-flex items-center justify-center rounded-[2px] bg-[#0051FF] px-[26px] py-[12px] text-[14px] font-bold uppercase tracking-[0.08em] text-white transition-colors hover:bg-[#3C7AFF] sm:px-[32px] sm:py-[14px]"
			>
				<span class="cta-button__window block lg:hidden"
					><span class="cta-button__label">BOOK A DEMO</span><span
						class="cta-button__label cta-button__label--next"
						aria-hidden="true">BOOK A DEMO</span
					></span
				>
				<span class="cta-button__window hidden lg:block"
					><span class="cta-button__label">TALK TO US</span><span
						class="cta-button__label cta-button__label--next"
						aria-hidden="true">TALK TO US</span
					></span
				>
			</a>
		</div>
	</section>

	<!--
       SECTION 7  CONFIGURED FOR YOUR ORGANIZATION
        -->
	<section class="bg-white">
		<div
			class="mx-4 max-w-[1280px] pt-[44px] pb-[48px] sm:mx-6 sm:pt-[68px] sm:pb-[72px] md:mx-8 md:border-x md:border-[#63A6FF] lg:mx-auto lg:max-w-[90vw]"
		>
			<div class="mb-8 px-3 text-center sm:mb-12 sm:px-10">
				<h2
					class="mb-3 text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#000000] sm:text-[39px] lg:whitespace-nowrap lg:text-[32px] xl:text-[39px]"
				>
					Configured for how your<br class="sm:hidden" /> organization operates
				</h2>
				<p class="text-[14px] text-[#6B7280] sm:text-[19px]">
					TITAN ships with a purpose-built configuration for each.
				</p>
			</div>

			<div class="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4 lg:gap-5 xl:gap-7">
				{#each orgCards as card}
					<a
						href={card.href}
						target="_blank"
						rel="noopener noreferrer"
						class="org-card relative flex min-h-[410px] flex-col justify-between bg-[#132040] pb-[48px] text-white sm:min-h-[580px] sm:pb-[64px] lg:min-h-[470px] lg:pb-[52px] xl:min-h-[580px] xl:pb-[64px]"
					>
						<div>
							<!-- Top Dot Pattern + White Badge -->
							<div class="p-3 pb-1 sm:p-4 sm:pb-2 lg:p-3 lg:pb-1 xl:p-4 xl:pb-2">
								<div class="dot-grid-card flex h-[120px] items-center justify-center sm:h-[200px] lg:h-[156px] xl:h-[200px]">
									<div
										class="flex items-center justify-center bg-white px-2 text-center shadow-sm {card.badgeBoxClass}"
									>
										<span class="block whitespace-pre-line text-[#0051FF] {card.badgeTextClass}">
											{card.badge}
										</span>
									</div>
								</div>
							</div>

							<!-- Card Text -->
							<div class="px-4 pt-5 sm:px-7 sm:pt-7 lg:px-5 lg:pt-5 xl:px-7 xl:pt-7">
								<h3
									class="mb-4 whitespace-pre-line text-[16px] font-bold leading-[1.25] text-white sm:mb-6 sm:text-[22px] sm:leading-[1.28] lg:mb-4 lg:text-[18px] xl:mb-6 xl:text-[22px]"
								>
									{card.title}
								</h3>

								{#if card.description}
									<div class="relative">
										<p
											class="org-description text-[13px] leading-[1.45] text-[#BAC7E2] sm:text-[15.5px] sm:leading-[1.58] lg:text-[13.5px] lg:leading-[1.5] xl:text-[15.5px] xl:leading-[1.58]"
										>
											{card.description}
										</p>
										{#if orgHoverPoints[card.badge]}
											<ul
												class="org-hover-description space-y-2 text-[13px] leading-[1.4] text-[#BAC7E2] sm:space-y-3 sm:text-[15.5px] sm:leading-[1.5] lg:space-y-2.5 lg:text-[13.5px] xl:space-y-3 xl:text-[15.5px]"
												aria-label={`${card.title.replace('\n', ' ')} capabilities`}
											>
												{#each orgHoverPoints[card.badge] as point}
													<li class="flex items-start gap-2 sm:gap-2.5">
														<img
															src="/images/redarrow.png"
															alt=""
															aria-hidden="true"
															class="mt-[3px] h-[14px] w-[14px] shrink-0 object-contain sm:mt-[4px] sm:h-[16px] sm:w-[16px]"
														/>
														<span>{point}</span>
													</li>
												{/each}
											</ul>
										{/if}
									</div>
								{/if}
							</div>
						</div>

						<!-- Bottom-Left Blue Action Square -->
						<span
							class="arrow-square absolute bottom-0 left-0 flex h-[34px] w-[34px] items-center justify-center bg-[#0055FF] text-white sm:h-[44px] sm:w-[44px] {card.diagonalArrow
								? 'is-diagonal'
								: ''}"
							aria-hidden="true"
						>
							<img
								src={card.diagonalArrow ? '/images/Vector (1).svg' : '/images/Vector.svg'}
								alt=""
								class="h-[16px] w-[16px] object-contain sm:h-[22px] sm:w-[22px]"
							/>
						</span>
					</a>
				{/each}
			</div>
		</div>
	</section>

	<!-- 
       SECTION 8  TESTIMONIAL & METRICS
        -->
	<section class="bg-white">
		<div
			class="mx-4 max-w-[1280px] px-4 pt-1 pb-12 sm:mx-6 sm:px-10 md:mx-8 md:border-x md:border-[#63A6FF] lg:mx-auto lg:pb-16 lg:max-w-[90vw]"
		>
			<h2
				class="mb-6 whitespace-nowrap text-[clamp(16px,4.4vw,26px)] leading-[1.2] tracking-[-0.02em] text-[#000000] sm:mb-10 sm:text-[32px] lg:mb-12 lg:text-[36px]"
			>
				<strong class="font-bold">Leaders trust us.</strong>
				<span class="font-light"> Operators depend on us.</span>
			</h2>

			<!-- Mobile & Tablet Horizontal Scrollable Testimonials -->
			<div
				class="problem-scroll -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:-mx-10 sm:px-10 md:gap-5 lg:hidden"
			>
				{#each testimonials as testimonial}
					<div
						class="flex w-[88%] min-w-[300px] shrink-0 snap-start flex-col justify-between border border-[#E2E8F0] bg-white px-4 py-4 shadow-[0_8px_24px_rgba(19,33,60,0.06)] md:w-[76%] md:px-7 md:py-6"
					>
						<p
							class="mb-3.5 text-[11.5px] font-medium leading-[1.38] tracking-[-0.015em] text-[#10173F] md:mb-5 md:text-[15px] md:leading-[1.5]"
						>
							{testimonial.quote}
						</p>

						<div>
							<div class="mb-3 border-t border-[#F55A5E]/60"></div>
							<div class="flex items-center gap-3">
								<div
									class="flex h-[36px] w-[36px] shrink-0 items-center justify-center bg-[#0055FF] md:h-[44px] md:w-[44px]"
								>
									<img
										src="/images/logoman.png"
										alt={testimonial.name}
										class="h-[20px] w-[20px] object-contain md:h-[22px] md:w-[22px]"
									/>
								</div>
								<div>
									<p class="text-[13px] font-semibold leading-[1.3] text-[#000000] md:text-[15px]">
										{testimonial.name}
									</p>
									<p class="font-mono-label mt-0.5 text-[10.5px] leading-[1.3] text-[#6B7280] md:text-[12px]">
										{testimonial.role}
									</p>
								</div>
							</div>
						</div>
					</div>
				{/each}
			</div>

			<!-- Desktop Testimonial Card + Arrows -->
			<div
				class="mx-auto hidden w-full max-w-[1064px] items-start gap-6 lg:flex lg:flex-row lg:items-start"
			>
				<!-- Stacked Card Wrapper -->
				<div class="testimonial-stack relative grid w-full min-w-0 flex-1 pt-11">
					<!-- All slides share a grid cell so the longest quote sets a stable height. -->
					{#each testimonials as testimonial, index (testimonial.name)}
						<div
							class="testimonial-card col-start-1 row-start-1 min-w-0 bg-white px-6 py-7 sm:px-[44px] sm:py-[46px]"
							class:is-front={index === testimonialIndex}
							aria-hidden={index !== testimonialIndex}
						>
							<div class="testimonial-content flex h-full min-w-0 flex-col">
								<p
									class="mb-6 text-[16px] font-normal leading-[1.5] tracking-[-0.02em] text-[#10173F] sm:min-h-[200px] sm:text-[20px] sm:leading-[1.25]"
								>
									{testimonial.quote}
								</p>

								<div class="mt-auto mb-6 border-t border-[#F55A5E]"></div>

								<div class="flex items-center gap-4">
									<div
										class="flex h-[52px] w-[52px] shrink-0 items-center justify-center bg-[#0055FF]"
									>
										<img
											src="/images/logoman.png"
											alt={testimonial.name}
											class="h-[26px] w-[26px] object-contain"
										/>
									</div>
									<div>
										<p
											class="text-[16px] font-semibold leading-[1.4] text-[#000000] sm:text-[18px]"
										>
											{testimonial.name}
										</p>
										<p
											class="font-mono-label mt-1 text-[12px] leading-[1.4] text-[#6B7280] sm:text-[14px]"
										>
											{testimonial.role}
										</p>
									</div>
								</div>
							</div>
						</div>
					{/each}
				</div>
				<p class="sr-only" aria-live="polite" aria-atomic="true">
					Testimonial {testimonialIndex + 1} of {testimonials.length}: {testimonials[
						testimonialIndex
					].name}
				</p>

				<!-- Up/Down Navigation Buttons -->
				<div class="flex shrink-0 gap-2 lg:flex-col lg:pt-4">
					<button
						type="button"
						aria-label="Previous testimonial"
						class="testimonial-nav flex h-[38px] w-[38px] cursor-pointer items-center justify-center"
						onclick={() => cycleTestimonial(-1)}
					>
						<svg viewBox="0 0 52 52" fill="none" class="block h-full w-full -rotate-90">
							<path
								d="M19 34.25L27.75 25.5L19 16.75L20.75 13.25L33 25.5L20.75 37.75L19 34.25Z"
								fill="currentColor"
							/>
						</svg>
					</button>
					<button
						type="button"
						aria-label="Next testimonial"
						class="testimonial-nav flex h-[38px] w-[38px] cursor-pointer items-center justify-center"
						onclick={() => cycleTestimonial(1)}
					>
						<svg viewBox="0 0 52 52" fill="none" class="block h-full w-full rotate-90">
							<path
								d="M19 34.25L27.75 25.5L19 16.75L20.75 13.25L33 25.5L20.75 37.75L19 34.25Z"
								fill="currentColor"
							/>
						</svg>
					</button>
				</div>
			</div>
		</div>

		<!-- 3-Column Metrics Bar -->
		<div class="border-y border-[#63A6FF] bg-white">
			<div
				class="mx-auto grid max-w-[1280px] grid-cols-3 divide-x divide-[#63A6FF] lg:border-x lg:border-[#63A6FF] lg:max-w-[90vw]"
			>
				<div class="px-1.5 py-6 text-center sm:px-4 sm:py-10 md:px-6 lg:px-8 lg:py-12">
					<p
						class="font-anonymous-pro mb-1.5 text-[36px] font-normal leading-none tracking-[-0.02em] text-[#10173F] sm:mb-3 sm:text-[64px] md:text-[76px] lg:text-[80px] xl:text-[100px]"
					>
						12+
					</p>
					<p
						class="mx-auto max-w-[180px] text-[10px] leading-[1.35] text-[#10173F] sm:text-[14px] md:text-[15px] lg:text-[16px] lg:leading-[1.4]"
					>
						customer deployments across 3 continents
					</p>
				</div>

				<div class="px-1.5 py-6 text-center sm:px-4 sm:py-10 md:px-6 lg:px-8 lg:py-12">
					<p
						class="font-anonymous-pro mb-1.5 text-[36px] font-normal leading-none tracking-[-0.02em] text-[#10173F] sm:mb-3 sm:text-[64px] md:text-[76px] lg:text-[80px] xl:text-[100px]"
					>
						4
					</p>
					<p
						class="mx-auto max-w-[180px] text-[10px] leading-[1.35] text-[#10173F] sm:text-[14px] md:text-[15px] lg:text-[16px] lg:leading-[1.4]"
					>
						of the world's top automotive OEMs
					</p>
				</div>

				<div class="px-1.5 py-6 text-center sm:px-4 sm:py-10 md:px-6 lg:px-8 lg:py-12">
					<p
						class="font-anonymous-pro mb-1.5 text-[36px] font-normal leading-none tracking-[-0.02em] text-[#10173F] sm:mb-3 sm:text-[64px] md:text-[76px] lg:text-[80px] xl:text-[100px]"
					>
						7
					</p>
					<p
						class="mx-auto max-w-[180px] text-[10px] leading-[1.35] text-[#10173F] sm:text-[14px] md:text-[15px] lg:text-[16.5px] lg:leading-[1.4]"
					>
						capability groups in<br class="sm:hidden" /> one platform
					</p>
				</div>
			</div>
		</div>
	</section>

	<!-- 
       SECTION 9  BLOGS / CASE STUDY / INDUSTRY VOICES
        -->
	<ResourceSection articles={data?.articles?.length ? data.articles : defaultArticles} notice={data?.previewNotice || ''} />

	<!-- 
       SECTION 10 Â· BOTTOM CTA ("See TITAN in your environment")
        -->
	<section
		class="robot-cta-bg relative overflow-hidden bg-cover bg-center bg-no-repeat pt-[48px] pb-0 lg:pt-[41px] xl:pt-[59px]"
	>
		<div class="hero-fluted pointer-events-none absolute inset-0 lg:hidden" aria-hidden="true"></div>

		<div class="relative mx-auto max-w-[1280px] px-4 sm:px-10 lg:max-w-[90vw]">
			<h2
				class="relative z-0 whitespace-nowrap text-center text-[clamp(23px,6.35vw,46px)] font-bold leading-[1.04] tracking-[-0.03em] text-[#0B0F19] lg:-translate-y-2.5 lg:text-[clamp(48px,5.55vw,80px)]"
			>
				See TITAN in your environment
			</h2>

			<div
				class="grid grid-cols-1 items-center gap-3 pt-2.5 md:gap-4 md:pt-4 lg:grid-cols-[1fr_auto_1fr] lg:items-start lg:gap-0 lg:pt-0"
			>
				<!-- Left Copy (near mascot, vertically aligned with robot visor & button) -->
				<div
					class="order-1 text-center lg:flex lg:justify-end lg:pt-[54px] lg:pr-[7px] lg:text-left xl:pt-[76px] xl:pr-[10px]"
				>
					<p
						class="mx-auto text-[clamp(12.5px,3.45vw,16.5px)] leading-[1.35] text-[#6B7280] font-medium md:text-[18px] lg:mx-0 lg:text-[15px] lg:leading-[1.2] xl:text-[21px]"
					>
						30-minute live demo tailored<br class="hidden lg:inline" />
						to your organization<br class="lg:hidden" /> type.<br class="hidden lg:inline" />
						No generic walkthroughs.
					</p>
				</div>

				<!-- Center Mascot (helmet tip overlaps "your" in the heading, flush at bottom) -->
				<div
					class="order-3 relative z-10 -mt-3 flex justify-center self-end pt-0 md:-mt-6 md:pt-0 lg:order-2 lg:-mt-[65px] lg:pt-0 xl:-mt-[92px]"
				>
					<img
						src="/images/mascot.png"
						alt="TITAN mascot"
						class="block h-auto w-[280px] sm:w-[310px] lg:w-[264px] xl:w-[370px] object-contain"
					/>
				</div>

				<!-- Right CTA Button (near mascot, horizontally aligned with left copy & robot visor) -->
				<div
					class="order-2 flex justify-center lg:order-3 lg:justify-start lg:pt-[61px] lg:pl-10 xl:pt-[86px] xl:pl-14"
				>
					<a
						href="/contact-us"
						class="button-roll inline-flex h-[38px] min-w-[136px] items-center justify-center rounded-[2px] bg-[#0051FF] px-[20px] text-[11.5px] font-bold uppercase tracking-[0.08em] text-white transition-colors hover:bg-[#3C7AFF] md:h-[44px] md:min-w-[160px] md:px-[26px] md:text-[13px] lg:h-[38px] lg:min-w-[138px] lg:px-[24px] lg:text-[11.5px] xl:h-[46px] xl:min-w-[172px] xl:px-[30px] xl:text-[14px]"
					>
						<span class="cta-button__window block"
							><span class="cta-button__label">BOOK A DEMO</span><span
								class="cta-button__label cta-button__label--next"
								aria-hidden="true">BOOK A DEMO</span
							></span
						>
					</a>
				</div>
			</div>
		</div>
	</section>
</div>

<style>
	.titan-page {
		font-family: 'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif;
	}

	.robot-cta-bg {
		background:
			radial-gradient(
				ellipse 55% 65% at 92% 14%,
				rgba(186, 209, 253, 0.85) 0%,
				rgba(208, 224, 254, 0.45) 48%,
				transparent 80%
			),
			radial-gradient(
				ellipse 52% 68% at 10% 68%,
				rgba(247, 191, 178, 0.78) 0%,
				rgba(250, 212, 203, 0.42) 45%,
				transparent 78%
			),
			#fdfbf7;
	}

	@media (max-width: 1023px) {
		.robot-cta-bg {
			background-image: url('/images/robomobile.png');
			background-size: cover;
			background-position: center;
			background-repeat: no-repeat;
		}
		.robot-cta-bg .hero-fluted {
			display: none;
		}
	}

	@media (min-width: 1024px) {
		.robot-cta-bg {
			background-image: url('/images/robotback.png');
			background-size: cover;
			background-position: center;
		}
	}

	@media (min-width: 2200px), (min-width: 1900px) and (min-resolution: 1.75dppx) {
		:global(body:has(.titan-page--try3)) {
			--titan-wide-scale: calc(100vw / 1440px);
		}

		.titan-page > section:first-child {
			padding-top: 6.11vw;
			padding-bottom: 6.11vw;
		}

		.titan-page > section:not(:first-child),
		:global(body:has(.titan-page--try3) header),
		:global(body:has(.titan-page--try3) footer) {
			zoom: var(--titan-wide-scale);
		}

		.titan-page > section:not(:first-child) [class*='max-w-[90vw]'],
		:global(body:has(.titan-page--try3) footer [class*='max-w-[90vw]']) {
			max-width: 1296px;
		}

		:global(body:has(.titan-page--try3) header .logo) {
			width: 144px;
		}
	}

	.font-mono-label {
		font-family: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
	}

	.font-anonymous-pro {
		font-family: 'Anonymous Pro', ui-monospace, SFMono-Regular, Menlo, monospace;
	}

	.hero-gradient {
		background:
			radial-gradient(ellipse 63% 110% at 102% 0%, #5989f1 0%, #a9c1f5 38%, transparent 80%),
			radial-gradient(ellipse 52% 100% at -3% 106%, #7fa3f4 0%, #c1d0f0 40%, transparent 82%),
			radial-gradient(ellipse 38% 85% at 77% 101%, #f4c4bd 0%, #f6ded6 40%, transparent 85%),
			#f6f3ed;
	}

	.hero-fluted {
		background-image: linear-gradient(
			90deg,
			rgba(255, 255, 255, 0.19),
			rgba(255, 255, 255, 0.025) 67%,
			rgba(255, 255, 255, 0.005) 98%,
			rgba(255, 255, 255, 0.12)
		);
		background-size: calc(100% / 19.2) 100%;
		background-repeat: repeat-x;
	}

	@media (max-width: 768px) {
		.hero-fluted {
			background-size: calc(100% / 11) 100%;
		}
	}

	@media (max-width: 1023px) {
		.status-banner {
			background: url('/images/ctamobile.png') center / cover no-repeat;
		}
		.status-banner .hero-fluted {
			display: none;
		}
	}

	@media (max-width: 767px) {
		.status-banner {
			padding-block: clamp(24px, 6.2vw, 38px) clamp(22px, 5.4vw, 32px);
		}
		.status-banner__eyebrow {
			margin-bottom: 10px;
			font-size: clamp(9.5px, 2.55vw, 15px);
			line-height: 1.45;
			color: #e85c54;
			margin-inline: auto;
			text-align: center;
		}
		.status-banner__heading {
			margin-bottom: 16px;
			font-family: 'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif;
			font-size: clamp(11.5px, 3.35vw, 24px);
			line-height: 1.24;
			letter-spacing: -0.025em;
			color: #10173f;
		}
		.status-banner__button {
			width: clamp(132px, 34vw, 168px);
			min-height: clamp(38px, 9.2vw, 44px);
			padding: 8px 14px;
			border-radius: 2px;
			font-size: clamp(11px, 2.75vw, 13.5px);
			letter-spacing: 0.06em;
		}
	}

	.dot-grid-light {
		background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='27'%3E%3Crect x='7' y='12' width='2.5' height='2.5' fill='%23d8c4a0' fill-opacity='0.45'/%3E%3C/svg%3E");
		background-size: calc(100% / 67) 27px;
		overflow: hidden;
	}
	@media (max-width: 1023px) {
		.dot-grid-light {
			background-size: 18px 27px;
		}
	}
	.stage-panel {
		--stage-step-height: 54.5px;
		isolation: isolate;
		background: #15233e;
		box-shadow:
			inset 0 2px #2096db,
			inset 0 -1px #305477;
	}
	.stage-panel::before,
	.stage-panel::after {
		position: absolute;
		inset: 0;
		z-index: -1;
		background-image: radial-gradient(circle, #1a547e 1.4px, transparent 1.8px);
		background-size: 10.7px 10.7px;
		content: '';
		pointer-events: none;
	}
	.stage-panel::before {
		mask-image: radial-gradient(ellipse 75% 40% at 100% 0%, #000 8%, transparent 87%);
	}
	.stage-panel::after {
		mask-image: radial-gradient(ellipse 75% 45% at 0% 100%, #000 8%, transparent 87%);
	}
	.stage-panel .stage-content {
		position: relative;
		width: 100%;
		max-width: none;
		margin-inline: auto;
		padding: 32px 28px;
		zoom: 1;
	}
	@media (min-width: 640px) {
		.stage-panel .stage-content {
			padding-inline: 36px;
		}
	}
	.stage-heading {
		margin: 0;
		color: #f7f7fa;
		font-size: 28px;
		font-weight: 300;
		line-height: 1.22;
		letter-spacing: -0.04em;
	}
	.stage-heading span,
	.stage-heading strong {
		display: block;
	}
	.stage-heading strong {
		font-weight: 700;
	}
	.stage-layout {
		display: grid;
		gap: 32px;
		margin-top: 32px;
	}
	.stage-list {
		position: relative;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.stage-item {
		position: relative;
		display: flex;
		min-height: var(--stage-step-height);
		align-items: center;
		gap: 10px;
		color: #b6c2d9;
		cursor: pointer;
	}
	.stage-item:focus-visible {
		outline: 2px solid #2096db;
		outline-offset: 3px;
	}
	.stage-marker {
		position: relative;
		z-index: 1;
		width: 22px;
		height: 22px;
		flex: 0 0 22px;
		border: 1px solid #546580;
		background: #15233e;
	}
	.stage-marker::before {
		position: absolute;
		inset: 4px;
		background: #f4efdf;
		content: '';
		transition:
			background-color 300ms ease,
			inset 300ms ease;
	}
	.stage-label {
		font-size: 18px;
		font-weight: 400;
		line-height: 1.45;
		letter-spacing: -0.01em;
	}
	.stage-item--completed {
		color: #f7f7fa;
	}
	.stage-item--completed .stage-marker::before {
		inset: 3px;
		background: #008cff;
	}
	.stage-item--active {
		color: #fff;
	}
	.stage-item--active .stage-label {
		font-weight: 700;
	}
	.stage-item--active .stage-marker {
		border-color: #f4efdf;
	}
	.stage-item--active .stage-marker::before {
		inset: 0;
		background: #fa5b61;
	}
	.stage-visual {
		display: flex;
		width: 100%;
		flex-direction: column;
		align-items: center;
	}
	.stage-bubble {
		position: relative;
		width: min(100%, 340px);
		min-height: 80px;
		margin-bottom: 24px;
		padding: 14px 18px;
		border: 1px solid #90949c;
		background: #f4efdf;
		color: #103c77;
		animation: stage-bubble-in 0.28s ease both;
	}
	.stage-bubble p {
		margin: 0;
		font-size: 14px;
		font-weight: 400;
		line-height: 18px;
		white-space: pre-line;
	}
	.stage-bubble-pointer {
		position: absolute;
		bottom: -20px;
		left: 50%;
		width: 24px;
		height: 20px;
		background: #f4efdf;
		clip-path: polygon(0 0, 100% 0, 50% 100%);
		transform: translateX(-50%);
	}
	.stage-diagram {
		width: 100%;
		max-width: 500px;
	}
	.mobile-stage-list {
		position: relative;
		padding: 0;
		list-style: none;
	}
	.mobile-stage-list::before {
		position: absolute;
		top: 22px;
		bottom: 22px;
		left: 10.5px;
		width: 1px;
		background: #30435f;
		content: '';
	}
	.mobile-stage-item {
		position: relative;
		display: flex;
		align-items: flex-start;
		gap: 12px;
		cursor: pointer;
	}
	.mobile-stage-item:focus-visible {
		outline: 2px solid #2096db;
		outline-offset: 3px;
	}
	.mobile-stage-marker {
		margin-top: 16px;
		transition:
			border-color 280ms ease,
			transform 280ms ease;
	}
	.mobile-stage-card {
		display: flex;
		flex: 1;
		min-width: 0;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 14px;
		border: 1px solid #2c405e;
		border-radius: 4px;
		background: rgba(25, 42, 74, 0.55);
		transition:
			border-color 320ms ease,
			background-color 320ms ease,
			box-shadow 320ms ease,
			transform 320ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.mobile-stage-title {
		margin: 0 0 4px;
		color: #d7e0f0;
		font-size: 16px;
		font-weight: 600;
		line-height: 1.3;
		letter-spacing: -0.01em;
		transition: color 260ms ease;
	}
	.mobile-stage-desc {
		margin: 0;
		color: #9cb0ce;
		font-size: 12.5px;
		line-height: 1.45;
		white-space: pre-line;
		transition: color 260ms ease;
	}
	.mobile-stage-logo-wrap {
		display: flex;
		width: 64px;
		flex-shrink: 0;
		align-items: center;
		justify-content: center;
	}
	.mobile-stage-logo {
		display: block;
		width: 100%;
		height: auto;
		object-fit: contain;
		opacity: 0.72;
		transform: translateY(0) scale(0.95);
		transition:
			transform 420ms cubic-bezier(0.22, 1, 0.36, 1),
			opacity 320ms ease,
			filter 420ms ease;
	}
	.mobile-stage-item--completed .mobile-stage-marker::before {
		inset: 3px;
		background: #008cff;
	}
	.mobile-stage-item--completed .mobile-stage-title {
		color: #f7f7fa;
	}
	.mobile-stage-item--active .mobile-stage-marker {
		border-color: #f4efdf;
		transform: scale(1.06);
	}
	.mobile-stage-item--active .mobile-stage-marker::before {
		inset: 0;
		background: #fa5b61;
	}
	.mobile-stage-item--active .mobile-stage-card {
		border-color: rgba(32, 150, 219, 0.78);
		background: rgba(29, 49, 86, 0.92);
		box-shadow: 0 10px 26px rgba(7, 18, 38, 0.35);
		transform: translateX(2px);
	}
	.mobile-stage-item--active .mobile-stage-title {
		color: #ffffff;
		font-weight: 700;
	}
	.mobile-stage-item--active .mobile-stage-desc {
		color: #dce6f5;
	}
	.mobile-stage-item--active .mobile-stage-logo {
		opacity: 1;
		transform: translateY(-3px) scale(1.07);
		filter: drop-shadow(0 6px 12px rgba(0, 140, 255, 0.25));
	}
	@media (min-width: 640px) {
		.mobile-stage-card {
			gap: 18px;
			padding: 16px 18px;
		}
		.mobile-stage-title {
			font-size: 18px;
		}
		.mobile-stage-desc {
			font-size: 13.5px;
		}
		.mobile-stage-logo-wrap {
			width: 80px;
		}
	}
	@media (min-width: 768px) and (max-width: 1023px) {
		.stage-heading {
			font-size: 34px;
		}
		.mobile-stage-card {
			gap: 24px;
			padding: 18px 22px;
		}
		.mobile-stage-title {
			font-size: 20px;
		}
		.mobile-stage-desc {
			font-size: 14.5px;
		}
		.mobile-stage-logo-wrap {
			width: 92px;
		}
	}
	@media (min-width: 1024px) {
		.stage-panel::before,
		.stage-panel::after {
			background-image: radial-gradient(
				circle,
				#1a547e calc(100vw * 1.4 / 933),
				transparent calc(100vw * 1.8 / 933)
			);
			background-size: calc(100vw * 10.7 / 933) calc(100vw * 10.7 / 933);
		}
		.stage-panel .stage-content {
			width: 100%;
			max-width: none;
			height: 600px;
			padding: 0;
			zoom: calc(100vw / 933px);
		}
		.stage-heading {
			position: absolute;
			top: 41px;
			left: calc(36px / (100vw / 933px * var(--stage-content-scale, 1)));
			font-size: 34px;
			line-height: 41px;
		}
		.stage-layout {
			display: contents;
		}
		.stage-list-column {
			position: absolute;
			top: 170px;
			left: calc(36px / (100vw / 933px * var(--stage-content-scale, 1)));
			width: 440px;
		}
		.stage-label {
			font-size: 22px;
		}
		.stage-visual {
			position: absolute;
			top: 86px;
			right: 12px;
			width: min(500px, calc(100% - 410px));
		}
		.stage-diagram {
			max-width: none;
		}
		.stage-bubble {
			width: 340px;
			margin-left: 10px;
		}
	}

	.problem-scroll {
		scrollbar-width: none;
		-ms-overflow-style: none;
		-webkit-overflow-scrolling: touch;
	}
	.problem-scroll::-webkit-scrollbar {
		display: none;
	}

	.dot-grid-card {
		background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='11' height='11'%3E%3Crect x='4' y='4' width='2.5' height='2.5' fill='%2363A6FF'/%3E%3C/svg%3E");
		background-size: 11px 11px;
	}

	.hatch-strip {
		background-image: repeating-linear-gradient(
			115deg,
			#183a67 0px,
			#183a67 1px,
			transparent 1px,
			transparent 9px
		);
	}
	.button-roll {
		font-family: 'Montserrat', ui-sans-serif, system-ui, sans-serif;
		perspective: 280px;
	}
	.cta-button__window {
		position: relative;
		height: 1.5em;
		overflow: hidden;
		line-height: 1.5;
	}
	.cta-button__label {
		display: block;
		white-space: nowrap;
		backface-visibility: hidden;
		transform-origin: center center;
	}
	.cta-button__label--next {
		position: absolute;
		top: -100%;
		left: 0;
		width: 100%;
	}
	.cta-button__label,
	.cta-button__label--next {
		transition: transform 480ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.cta-button__label--next {
		transform: rotateX(-90deg);
	}
	.button-roll:hover .cta-button__label {
		transform: translateY(100%) rotateX(90deg);
	}
	.button-roll:hover .cta-button__label--next {
		transform: translateY(100%) rotateX(0);
	}
	.hero-highlight-line {
		animation: hero-highlight-ltr 480ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}
	@keyframes hero-highlight-ltr {
		from {
			opacity: 0;
			transform: translateX(-20px);
			clip-path: inset(0 100% 0 0);
		}
		to {
			opacity: 1;
			transform: translateX(0);
			clip-path: inset(0 0 0 0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.hero-highlight-line {
			animation: none;
		}
	}

	/* â”€â”€ Hero entrance animations â”€â”€ */
	.hero-anim {
		animation-duration: 1000ms;
		animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
		animation-fill-mode: backwards;
	}
	.hero-anim--eyebrow {
		animation-name: hero-enter-fade;
		animation-duration: 900ms;
		animation-delay: 0ms;
	}
	.hero-anim--title {
		animation-name: hero-enter-ltr;
		animation-duration: 1000ms;
		animation-delay: 100ms;
	}
	.hero-anim--subtitle {
		animation-name: hero-enter-rtl-sm;
		animation-duration: 1000ms;
		animation-delay: 280ms;
	}
	.hero-anim--cta {
		animation-name: hero-enter-fade;
		animation-duration: 900ms;
		animation-delay: 480ms;
	}
	.hero-anim--card {
		animation-name: hero-enter-up;
		animation-duration: 1000ms;
		animation-delay: 350ms;
	}

	@media (min-width: 1024px) {
		.hero-anim--eyebrow {
			animation-name: hero-enter-up;
			animation-duration: 1000ms;
			animation-delay: 0ms;
		}
		.hero-anim--title {
			animation-name: hero-enter-up;
			animation-duration: 1000ms;
			animation-delay: 150ms;
		}
		.hero-anim--subtitle {
			animation-name: hero-enter-up;
			animation-duration: 1000ms;
			animation-delay: 300ms;
		}
		.hero-anim--cta {
			animation-name: hero-enter-up;
			animation-duration: 1000ms;
			animation-delay: 450ms;
		}
		.hero-anim--card {
			animation-name: hero-enter-rtl;
			animation-duration: 1050ms;
			animation-delay: 200ms;
		}
	}

	@keyframes hero-enter-up {
		from {
			opacity: 0;
			transform: translate3d(0, 32px, 0);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
	@keyframes hero-enter-ltr {
		from {
			opacity: 0;
			transform: translate3d(-36px, 0, 0);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
	@keyframes hero-enter-rtl-sm {
		from {
			opacity: 0;
			transform: translate3d(36px, 0, 0);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
	@keyframes hero-enter-rtl {
		from {
			opacity: 0;
			transform: translate3d(64px, 0, 0);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
	@keyframes hero-enter-fade {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.hero-anim {
			animation: none;
			opacity: 1;
			transform: none;
		}
	}

	.logo-marquee {
		container-type: inline-size;
	}
	.logo-marquee__group {
		min-width: 100cqw;
	}
	.logo-marquee__track {
		animation: customer-logo-scroll 14s linear infinite;
		will-change: transform;
	}
	@keyframes customer-logo-scroll {
		from {
			transform: translateX(0);
		}
		to {
			transform: translateX(-50%);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.logo-marquee__track {
			animation: none;
		}
	}

	.problem-icon {
		position: relative;
	}
	.problem-icon::after {
		position: absolute;
		inset: 0;
		content: '';
		pointer-events: none;
		background: #f55a5e;
		-webkit-mask-image: var(--problem-icon);
		mask-image: var(--problem-icon);
		-webkit-mask-size: 100% 100%;
		mask-size: 100% 100%;
		-webkit-mask-repeat: no-repeat;
		mask-repeat: no-repeat;
		opacity: 0;
		transition: opacity 160ms ease;
	}
	.problem-icon--calendar::after {
		clip-path: inset(61% 5% 5% 61%);
	}
	.problem-icon--database::after {
		clip-path: inset(68% 4% 4% 70%);
	}
	.problem-icon--grid::after {
		clip-path: inset(12% 14% 61% 60%);
	}
	.problem-column:hover .problem-icon::after {
		opacity: 1;
	}

	.problem-visual {
		position: relative;
		width: 100%;
		aspect-ratio: 446 / 230;
		margin-top: 1.25rem;
		overflow: hidden;
		border: 1px solid #8a93a6;
		background: #fff;
		color: #1b2238;
		container-type: inline-size;
	}
	.problem-visual::after {
		position: absolute;
		inset: 0;
		z-index: 0;
		pointer-events: none;
		content: '';
		background-image: radial-gradient(#e9e2d6 1px, transparent 1px);
		background-size: 24px 24px;
		opacity: 0.65;
	}
	.visual-title,
	.no-link,
	.source-card,
	.report-card,
	.timeline-labels,
	.timeline-row,
	.timeline-status,
	.schedule-outline,
	.schedule-chip,
	.clash-pill,
	.schedule-stats,
	.problem-dots,
	.visual-caption {
		position: absolute;
		z-index: 1;
	}
	.visual-title {
		top: 5%;
		left: 3.6%;
		font-size: clamp(8px, 2.7cqw, 12px);
		font-weight: 700;
		white-space: nowrap;
	}
	.problem-dots {
		top: 5%;
		right: 3%;
		display: flex;
		gap: 1.2cqw;
	}
	.problem-dots i {
		width: 4.2cqw;
		height: 3px;
		border-radius: 3px;
		background: #e3e6ec;
	}
	.dot-one {
		animation: dot-one 9s infinite;
	}
	.dot-two {
		animation: dot-two 9s infinite;
	}
	.dot-three {
		animation: dot-three 9s infinite;
	}
	.schedule-outline {
		top: 16.5%;
		left: 3.6%;
		width: 92.8%;
		height: 23%;
		border: 1px dashed #c3c8d3;
		border-radius: 2cqw;
	}
	.schedule-chip {
		display: flex;
		align-items: center;
		overflow: hidden;
		height: 17.5%;
		padding: 0 2.5%;
		border: 1px solid #8fa6cc;
		border-radius: 2cqw;
		background: #e8eef8;
		font-size: clamp(7px, 2.6cqw, 12px);
		font-weight: 600;
		white-space: nowrap;
		transition:
			background-color 0.4s,
			border-color 0.4s;
	}
	.chip-one {
		top: 19.1%;
		left: 5.4%;
		width: 52%;
		animation: enter-left 9s infinite;
	}
	.chip-two {
		top: 21.7%;
		left: 42.6%;
		width: 52%;
		box-shadow: 0 4px 10px #1b22381f;
		animation:
			enter-right 9s infinite,
			conflict 9s infinite;
	}
	.clash-pill {
		top: 12.2%;
		left: 73.9%;
		padding: 0.7% 2.2%;
		border-radius: 20px;
		background: #e8634a;
		color: #fff;
		font-size: clamp(6px, 2.2cqw, 10px);
		animation: pop-in 9s infinite;
	}
	.schedule-stats {
		top: 46%;
		right: 4%;
		left: 4%;
		display: grid;
		grid-template-columns: 22% 1fr 15%;
		align-items: center;
		gap: 4% 2%;
		font-size: clamp(7px, 2.3cqw, 11px);
		color: #5b6478;
		white-space: nowrap;
	}
	.schedule-stats span:nth-of-type(2) {
		grid-column: 1;
	}
	.schedule-stats i {
		height: 2.6cqw;
		min-height: 4px;
		border-radius: 3px;
		background: #f1f2f5;
	}
	.schedule-stats i:first-of-type {
		grid-column: 2;
		grid-row: 1;
		background: #e8634a;
	}
	.schedule-stats i:last-of-type {
		grid-column: 2;
		grid-row: 2;
	}
	.schedule-stats b {
		font-size: clamp(6px, 2cqw, 9px);
		color: #7a8296;
	}
	.schedule-stats b:first-of-type {
		color: #b5432e;
	}
	.no-link {
		top: 5%;
		left: 25%;
		color: #b5432e;
		font-size: clamp(8px, 2.6cqw, 11px);
		font-weight: 700;
		animation: reveal-two 9s infinite;
	}
	.source-card {
		top: 15%;
		display: flex;
		width: 29%;
		height: 24%;
		flex-direction: column;
		justify-content: center;
		gap: 2%;
		padding: 0 3%;
		border: 1px solid #c3c8d3;
		border-radius: 2cqw;
		background: #fff;
		font-size: clamp(8px, 2.6cqw, 12px);
	}
	.source-card small {
		color: #8a93a6;
		font-size: clamp(7px, 2.2cqw, 10px);
	}
	.source-one {
		left: 3.6%;
	}
	.source-two {
		left: 35.7%;
		animation: reveal-two 9s infinite;
	}
	.source-three {
		left: 67.7%;
		animation: reveal-two 9s infinite;
	}
	.source-one b {
		animation: fail-test 9s infinite;
	}
	.source-two::before,
	.source-three::before {
		position: absolute;
		top: 48%;
		left: -10%;
		width: 10%;
		border-top: 1px dashed #e8634a;
		content: '';
	}
	.report-card {
		top: 43.5%;
		left: 21.5%;
		display: flex;
		width: 57%;
		height: 29%;
		flex-direction: column;
		justify-content: space-evenly;
		padding: 2.5%;
		border: 1px solid #1b2238;
		border-radius: 1.5cqw;
		background: #fff;
		opacity: 0;
		animation: reveal-three 9s infinite;
	}
	.report-card b {
		font-size: clamp(8px, 2.7cqw, 12px);
	}
	.report-card small {
		color: #7a8296;
		font-size: clamp(7px, 2.3cqw, 10px);
	}
	.report-bars {
		display: flex;
		gap: 3%;
	}
	.report-bars i {
		height: 2.6cqw;
		min-height: 4px;
		flex: 1;
		border-radius: 2px;
		background: #e8634a;
	}
	.report-bars i:nth-child(2) {
		background: #8fa6cc;
	}
	.report-bars i:nth-child(3) {
		background: #1b2238;
	}
	.timeline-labels {
		top: 16%;
		left: 16%;
		right: 5%;
		display: flex;
		justify-content: space-between;
		color: #8a93a6;
		font-size: clamp(7px, 2.5cqw, 11px);
	}
	.timeline-row {
		top: 27%;
		right: 5%;
		left: 3.6%;
		display: grid;
		grid-template-columns: 12% 1fr;
		align-items: center;
		gap: 3%;
		font-size: clamp(7px, 2.5cqw, 11px);
		color: #5b6478;
	}
	.timeline-row + .timeline-row {
		top: 44%;
	}
	.timeline-row i {
		position: relative;
		height: 4.2cqw;
		min-height: 6px;
		overflow: hidden;
		border-radius: 4px;
		background: #f1f2f5;
	}
	.timeline-row b {
		display: block;
		height: 100%;
		border-radius: inherit;
		transform-origin: left;
	}
	.plan-progress {
		width: 75%;
		background: #8fa6cc;
		animation: grow-plan 9s infinite;
	}
	.actual-progress {
		width: 46%;
		background: #1b2238;
		animation: grow-actual 9s infinite;
	}
	.timeline-status {
		top: 62%;
		right: 5%;
		left: 3.6%;
		display: flex;
		align-items: center;
		gap: 3%;
		font-size: clamp(7px, 2.5cqw, 11px);
		color: #5b6478;
	}
	.timeline-status > span {
		width: 12%;
	}
	.timeline-status b {
		border-radius: 30px;
		padding: 1.4% 2.6%;
		font-size: clamp(6px, 2.05cqw, 10px);
		white-space: nowrap;
	}
	.status-on {
		background: #e3f3ea;
		color: #1e7a4c;
		animation: status-on 9s infinite;
	}
	.status-late {
		background: #e8634a;
		color: #fff;
		opacity: 0;
		animation: status-late 9s infinite;
	}
	.visual-caption {
		right: 0;
		bottom: 0;
		left: 0;
		display: flex;
		height: 24.3%;
		align-items: center;
		padding: 0 3.6%;
		border-top: 1px solid #eef0f4;
		background: #fafafb;
	}
	.visual-caption > div {
		display: flex;
		align-items: center;
		gap: 2.5%;
		font-size: clamp(7px, 2.7cqw, 12px);
		line-height: 1.35;
		opacity: 0;
	}
	.visual-caption b {
		display: grid;
		width: 5cqw;
		height: 5cqw;
		max-width: 22px;
		max-height: 22px;
		flex: none;
		place-items: center;
		border-radius: 50%;
		background: #1b2238;
		color: white;
		font-size: clamp(7px, 2.4cqw, 11px);
	}
	.caption-one {
		animation: caption-one 9s infinite;
	}
	.caption-two {
		animation: caption-two 9s infinite;
	}
	.caption-three {
		animation: caption-three 9s infinite;
	}
	.caption-three b {
		background: #e8634a;
	}
	@keyframes dot-one {
		0%,
		31% {
			background: #1b2238;
		}
		33%,
		100% {
			background: #e3e6ec;
		}
	}
	@keyframes dot-two {
		0%,
		33% {
			background: #e3e6ec;
		}
		35%,
		64% {
			background: #1b2238;
		}
		66%,
		100% {
			background: #e3e6ec;
		}
	}
	@keyframes dot-three {
		0%,
		66% {
			background: #e3e6ec;
		}
		68%,
		98% {
			background: #e8634a;
		}
		100% {
			background: #e3e6ec;
		}
	}
	@keyframes caption-one {
		0%,
		31% {
			opacity: 1;
		}
		33%,
		100% {
			opacity: 0;
		}
	}
	@keyframes caption-two {
		0%,
		33% {
			opacity: 0;
		}
		35%,
		64% {
			opacity: 1;
		}
		66%,
		100% {
			opacity: 0;
		}
	}
	@keyframes caption-three {
		0%,
		66% {
			opacity: 0;
		}
		68%,
		98% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes enter-left {
		0% {
			opacity: 0;
			transform: translateX(-20%);
		}
		10%,
		96% {
			opacity: 1;
			transform: none;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes enter-right {
		0%,
		33% {
			opacity: 0;
			transform: translateX(20%);
		}
		44%,
		96% {
			opacity: 1;
			transform: none;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes conflict {
		0%,
		46% {
			background: #e8eef8;
			border-color: #8fa6cc;
		}
		50%,
		96% {
			background: #fde7e2;
			border-color: #e8634a;
		}
		100% {
			background: #e8eef8;
			border-color: #8fa6cc;
		}
	}
	@keyframes pop-in {
		0%,
		47% {
			opacity: 0;
			transform: scale(0.5);
		}
		52%,
		96% {
			opacity: 1;
			transform: scale(1);
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes reveal-two {
		0%,
		33% {
			opacity: 0;
			transform: translateY(6px);
		}
		39%,
		96% {
			opacity: 1;
			transform: none;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes reveal-three {
		0%,
		66% {
			opacity: 0;
			transform: translateY(6px);
		}
		72%,
		96% {
			opacity: 1;
			transform: none;
		}
		100% {
			opacity: 0;
		}
	}
	@keyframes fail-test {
		0%,
		8% {
			background: #fff;
			color: #1b2238;
		}
		14%,
		96% {
			background: #fde7e2;
			color: #b5432e;
		}
		100% {
			background: #fff;
			color: #1b2238;
		}
	}
	@keyframes grow-plan {
		0%,
		70% {
			transform: scaleX(0);
		}
		76%,
		96% {
			transform: scaleX(1);
		}
		100% {
			transform: scaleX(0);
		}
	}
	@keyframes grow-actual {
		0%,
		76% {
			transform: scaleX(0);
		}
		82%,
		96% {
			transform: scaleX(1);
		}
		100% {
			transform: scaleX(0);
		}
	}
	@keyframes status-on {
		0%,
		66% {
			opacity: 1;
		}
		68%,
		100% {
			opacity: 0;
		}
	}
	@keyframes status-late {
		0%,
		66% {
			opacity: 0;
		}
		68%,
		98% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.problem-visual *,
		.problem-visual *::before {
			animation: none !important;
		}
		.caption-one,
		.caption-two {
			display: none !important;
		}
		.caption-three,
		.report-card,
		.source-two,
		.source-three,
		.clash-pill,
		.status-late {
			opacity: 1 !important;
		}
		.status-on {
			display: none !important;
		}
		.schedule-chip {
			background: #fde7e2;
			border-color: #e8634a;
		}
	}

	.problem-visual {
		margin-top: 0;
		border: 0;
	}
	@media (max-width: 767px) {
		.problem-visual {
			aspect-ratio: 446 / 260;
		}
		.visual-caption {
			height: 25%;
		}
		.visual-caption > div {
			position: absolute;
			inset: 0 3.6%;
			font-size: clamp(8.5px, 3.1cqw, 12px);
			line-height: 1.3;
		}
		.schedule-chip {
			font-size: clamp(6.5px, 2.35cqw, 11px);
			padding: 0 2%;
		}
		.source-card {
			padding: 0 2.2%;
			white-space: nowrap;
			font-size: clamp(6.5px, 2.3cqw, 11px);
		}
		.source-card small {
			font-size: clamp(5.5px, 1.95cqw, 9.5px);
		}
		.report-card {
			width: 64%;
			left: 18%;
			white-space: nowrap;
		}
		.timeline-status {
			position: relative;
		}
		.timeline-status .status-late {
			position: absolute;
			left: 15%;
		}
	}
	@media (min-width: 1024px) {
		.stage-scroll-track {
			height: var(--stage-panel-height, auto);
		}
		.stage-panel {
			height: var(--stage-panel-height, auto);
		}
		.stage-panel .stage-content {
			width: calc(100% / var(--stage-content-scale, 1));
			transform: scale(var(--stage-content-scale, 1));
			transform-origin: top left;
		}
	}
	.stage-line {
		position: absolute;
		top: calc(var(--stage-step-height) / 2);
		left: 10.5px;
		width: 1px;
		background: #008cff;
		transition: height 0.35s ease;
	}
	@keyframes stage-bubble-in {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
	.testimonial-stack {
		isolation: isolate;
	}
	.testimonial-card {
		position: relative;
		z-index: 1;
		transform: translateY(-28px) scale(0.9);
		transform-origin: top center;
		box-shadow: 0 6px 24px rgb(19 33 60 / 6%);
		pointer-events: none;
		transition:
			transform 380ms cubic-bezier(0.22, 1, 0.36, 1),
			box-shadow 380ms ease;
	}
	.testimonial-content {
		opacity: 0;
		transition: opacity 260ms ease;
	}
	.testimonial-card.is-front {
		z-index: 2;
		transform: translateY(0) scale(1);
		box-shadow: 0 12px 36px rgb(19 33 60 / 8%);
		pointer-events: auto;
	}
	.testimonial-card.is-front .testimonial-content {
		opacity: 1;
	}
	.testimonial-nav {
		border: 1px solid #0051ff;
		background: #ffffff;
		color: #0051ff;
		transition:
			background-color 150ms ease,
			border-color 150ms ease,
			color 150ms ease;
	}
	.testimonial-nav:hover {
		border-color: #0051ff;
		background: #0051ff;
		color: #ffffff;
	}
	.testimonial-nav:active {
		border-color: #3c7aff;
		background: #3c7aff;
		color: #ffffff;
	}
	.cap-arrow-btn {
		border: 1px solid #0051ff;
		background: #ffffff;
		color: #0051ff;
		transition:
			background-color 150ms ease,
			border-color 150ms ease,
			color 150ms ease;
	}
	.cap-arrow-btn:not(:disabled):hover {
		border-color: #0051ff;
		background: #0051ff;
		color: #ffffff;
	}
	.cap-arrow-btn:not(:disabled):active {
		border-color: #3c7aff;
		background: #3c7aff;
		color: #ffffff;
	}
	.cap-arrow-btn:disabled {
		border-color: rgba(0, 81, 255, 0.35);
		background: #ffffff;
		color: rgba(0, 81, 255, 0.35);
	}
	.cap-slide-item {
		width: calc(100% / 2.22);
	}
	@media (min-width: 640px) {
		.cap-slide-item {
			width: 50%;
		}
	}
	@media (min-width: 1024px) {
		.cap-slide-item {
			width: calc(100% / 3.58);
		}
	}
	.capability-card::after {
		position: absolute;
		inset: 0;
		z-index: 10;
		pointer-events: none;
		content: '';
		border-top: 1px solid transparent;
		border-bottom: 1px solid transparent;
		border-left: 1px solid transparent;
		transition: border-color 180ms ease;
	}
	.capability-card:hover::after {
		border-top-color: #f15e56;
		border-bottom-color: #f15e56;
		border-left-color: #f15e56;
	}
	.arrow-square img {
		transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	.capability-card:hover .arrow-square:not(.is-diagonal) img,
	.org-card:hover .arrow-square:not(.is-diagonal) img {
		transform: rotate(-45deg);
	}
	.org-description {
		transition:
			transform 280ms cubic-bezier(0.22, 1, 0.36, 1),
			opacity 220ms ease,
			visibility 0s linear 280ms;
	}
	.org-hover-description {
		position: absolute;
		inset: 0;
		margin: 0;
		padding: 0;
		list-style: none;
		visibility: hidden;
		transform: translateY(8px);
		opacity: 0;
		transition:
			transform 280ms cubic-bezier(0.22, 1, 0.36, 1),
			opacity 220ms ease,
			visibility 0s linear 280ms;
	}
	.org-card:hover .org-description,
	.org-card:focus-within .org-description {
		visibility: hidden;
		transform: translateY(-6px);
		opacity: 0;
	}
	.org-card:hover .org-hover-description,
	.org-card:focus-within .org-hover-description {
		visibility: visible;
		transform: translateY(0);
		opacity: 1;
		transition-delay: 0s;
	}
	@media (prefers-reduced-motion: reduce) {
		.stage-bubble {
			animation: none;
		}
		.mobile-stage-card,
		.mobile-stage-logo,
		.mobile-stage-marker,
		.testimonial-card,
		.testimonial-content {
			transition: none;
		}
		:global(*) {
			scroll-behavior: auto !important;
		}
	}
</style>
