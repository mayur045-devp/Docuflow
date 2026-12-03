<script>
	let { articles = [], notice = '' } = $props();
</script>

<section
	id="blog-section-preview"
	aria-label="Website resource section"
	class="bg-white py-[72px] lg:py-[84px]"
>
	{#if notice}<p
			class="preview-notice mx-auto max-w-[1280px] px-4 sm:px-10 lg:max-w-[90vw]"
			role="status"
		>
			{notice}
		</p>{/if}
	<div class="mx-auto max-w-[1280px] px-4 sm:px-10 lg:max-w-[90vw]">
		<div class="grid grid-cols-1 gap-8 lg:grid-cols-3 lg:gap-6 xl:gap-8">
			{#each articles as item}
				<article
					data-preview-card={item.preview ? 'true' : undefined}
					class="mx-auto flex w-full max-w-[340px] flex-col justify-between border-b border-[#CBD5E1] pb-4 md:max-w-[540px] lg:mx-0 lg:max-w-none"
				>
					<div>
						<!-- Top Bar -->
						<div class="flex items-stretch justify-between bg-[#13213C]">
							<span
								class="font-anonymous-pro flex items-center px-4 py-3 text-[20px] font-extralight text-[#F4EDE0] sm:text-[24px] lg:text-[20px] xl:text-[24px]"
							>
								{item.category}
							</span>
							<a
								href={item.arrowHref}
								target={item.external ? '_blank' : undefined}
								rel={item.external ? 'noopener noreferrer' : undefined}
								aria-label={`Read ${item.title}`}
								class="group/arrow flex w-[48px] shrink-0 items-center justify-center bg-[#0051FF]"
							>
								<svg
									width="19"
									height="19"
									viewBox="0 0 19 19"
									fill="none"
									xmlns="http://www.w3.org/2000/svg"
									class="h-[18px] w-[18px] rotate-45 text-white transition-all duration-200 group-hover/arrow:rotate-0 group-hover/arrow:text-[#93C5FD]"
								>
									<path
										d="M17.4142 1L1.41418 17M4.08085 1L17.4142 1V14.3333"
										stroke="currentColor"
										stroke-width="2"
										stroke-linecap="square"
										stroke-linejoin="round"
									/>
								</svg>
							</a>
						</div>

						<!-- Thumbnail -->
						<div class="mb-5 overflow-hidden bg-[#F8FAFC]">
							<img
								data-docuflow-field={item.preview ? item.imageField : undefined}
								src={item.img}
								alt={item.alt}
								class="block aspect-[760/428] w-full object-cover"
							/>
						</div>

						<!-- Title & Excerpt -->
						<h3
							data-docuflow-field={item.preview ? item.titleField : undefined}
							class="mb-3 text-[16px] leading-[1.35] font-bold text-[#14213D] md:text-[18px]"
						>
							{item.title}
						</h3>
						<p
							data-docuflow-field={item.preview ? item.excerptField : undefined}
							class="mb-3 text-[15px] leading-[1.55] text-[#76879B] md:text-[17px]"
						>
							{item.excerpt}
						</p>
					</div>

					<a
						href={item.readMoreHref}
						target={item.external ? '_blank' : undefined}
						rel={item.external ? 'noopener noreferrer' : undefined}
						class="inline-block text-[13px] font-medium text-[#0055FF] underline underline-offset-4 md:text-[14px]"
					>
						Read More
					</a>
				</article>
			{/each}
		</div>
	</div>
</section>

<style>
	.preview-notice {
		color: #3730a3;
		font-size: 0.9rem;
		line-height: 1.5;
		margin-bottom: 1.4rem;
	}
	.font-anonymous-pro {
		font-family: 'Anonymous Pro', ui-monospace, SFMono-Regular, Menlo, monospace;
	}
</style>
